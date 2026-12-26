"""Core planning pipeline combining GenAI, RAG, Agent Tools, and Pure-Python Arithmetic."""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy.orm import Session

from app.config import get_settings
from app.genai.agent import make_plan_tool_runner
from app.genai.classifier import classifier_service
from app.genai.gemini_client import gemini_service
from app.genai.rag import retrieve_context
from app.models import Activity, GenAILog, Plan, PlanItem, User
from app.schemas import PlanGenerateRequest, PlanItemOut, PlanOut, PlanSummaryOut, SUPPORTED_CITIES
from app.services.arithmetic import build_timed_schedule, estimate_activity_cost


def _select_activities_within_constraints(
    db: Session,
    city: str,
    candidate_ids: list[str],
    group_size: int,
    budget_total_inr: int,
    duration_hours: float,
    pace: str,
    rainy_day_mode: bool,
    interests: list[str],
) -> list[Activity]:
    """Select an optimal unique subset that fits budget, time, zone clustering, and rain safety."""
    pool: list[Activity] = []
    seen: set[str] = set()
    for aid in candidate_ids:
        act = db.get(Activity, aid)
        if act is not None and act.city.lower() == city.lower() and act.id not in seen:
            if rainy_day_mode and not act.rainy_day_friendly:
                continue
            if act.group_min <= group_size <= act.group_max:
                pool.append(act)
                seen.add(act.id)

    # Top up with remaining valid city activities ordered by interest match + affordability
    all_city = (
        db.query(Activity)
        .filter(Activity.city.ilike(city))
        .all()
    )
    interest_set = {i.lower() for i in interests}

    def _bonus_score(act: Activity) -> tuple:
        tag_hits = sum(1 for t in (act.tags or []) if t.lower() in interest_set)
        cat_hit = 2 if act.category.lower() in interest_set else 0
        rain_ok = 1 if (not rainy_day_mode or act.rainy_day_friendly) else -10
        return (-rain_ok, -(cat_hit + tag_hits), act.estimated_cost_per_person_inr)

    for act in sorted(all_city, key=_bonus_score):
        if act.id in seen:
            continue
        if rainy_day_mode and not act.rainy_day_friendly:
            continue
        if not (act.group_min <= group_size <= act.group_max):
            continue
        pool.append(act)
        seen.add(act.id)

    target_stops = 3 if pace == "relaxed" else (5 if pace == "packed" else 4)
    if duration_hours <= 2.5:
        target_stops = min(target_stops, 2)
    elif duration_hours <= 4.0:
        target_stops = min(target_stops, 3)

    # Reserve ~15-20% transit awareness naturally via build_timed_schedule!
    selected: list[Activity] = []
    available_min = int(round(duration_hours * 60))

    # Greedy fit: keep adding the highest-ranked activity that stays inside BOTH budget and time
    for candidate in pool:
        if len(selected) >= target_stops:
            break
        trial = selected + [candidate]
        sched = build_timed_schedule(
            activities=trial,
            group_size=group_size,
            budget_total_inr=budget_total_inr,
            duration_hours=duration_hours,
            pace=pace,
            rainy_day_mode=rainy_day_mode,
        )
        if sched.total_group_cost_inr <= budget_total_inr and sched.total_minutes <= available_min:
            selected = trial

    # If budget is ultra-tight, ensure we pick the cheapest valid stops so plan isn't empty
    if not selected and pool:
        cheapest = sorted(pool, key=lambda a: (a.estimated_cost_per_person_inr, a.duration_minutes))
        for candidate in cheapest:
            trial = selected + [candidate]
            sched = build_timed_schedule(
                activities=trial,
                group_size=group_size,
                budget_total_inr=budget_total_inr,
                duration_hours=duration_hours,
                pace=pace,
                rainy_day_mode=rainy_day_mode,
            )
            if sched.total_minutes <= available_min:
                if sched.total_group_cost_inr <= budget_total_inr or not selected:
                    selected = trial
            if len(selected) >= min(3, target_stops):
                break

    # Sort selected activities by preferred time-of-day flow while NEVER breaking budget/time via extra zone hops
    time_order = {"morning": 0, "any": 1, "afternoon": 2, "evening": 3}
    by_time = sorted(selected, key=lambda a: (time_order.get(a.best_time_of_day, 1), a.transit_hub_zone))
    by_zone = sorted(selected, key=lambda a: (a.transit_hub_zone, time_order.get(a.best_time_of_day, 1)))

    def _fits(order: list[Activity]) -> tuple[bool, bool, int, int]:
        sc = build_timed_schedule(
            activities=order,
            group_size=group_size,
            budget_total_inr=budget_total_inr,
            duration_hours=duration_hours,
            pace=pace,
            rainy_day_mode=rainy_day_mode,
        )
        return (
            sc.total_group_cost_inr <= budget_total_inr,
            sc.total_minutes <= available_min,
            sc.total_group_cost_inr,
            sc.total_minutes,
        )

    time_ok_b, time_ok_t, _, _ = _fits(by_time)
    if time_ok_b and time_ok_t:
        return by_time
    zone_ok_b, zone_ok_t, _, _ = _fits(by_zone)
    if zone_ok_b and zone_ok_t:
        return by_zone
    return selected


def _build_alternatives_map(
    db: Session,
    tools_map: dict,
    selected: list[Activity],
    city: str,
    group_size: int,
    rainy_day_mode: bool,
) -> dict[str, list[dict[str, Any]]]:
    selected_ids = {a.id for a in selected}
    alts_map: dict[str, list[dict[str, Any]]] = {}
    for act in selected:
        raw = tools_map["find_alternatives"](
            activity_id=act.id,
            city=city,
            rainy_only=rainy_day_mode,
            top_k=4,
        )
        cleaned = []
        for alt in raw["alternatives"]:
            if alt["id"] in selected_ids:
                continue
            alt_obj = db.get(Activity, alt["id"])
            if alt_obj is None:
                continue
            cost = estimate_activity_cost(alt_obj, group_size)
            cleaned.append(
                {
                    "id": alt_obj.id,
                    "name": alt_obj.name,
                    "area": alt_obj.area,
                    "category": alt_obj.category,
                    "estimated_cost_per_person_inr": cost["per_person_inr"],
                    "estimated_group_cost_inr": cost["group_inr"],
                    "duration_minutes": alt_obj.duration_minutes,
                    "rainy_day_friendly": alt_obj.rainy_day_friendly,
                    "similarity_score": alt["similarity_score"],
                }
            )
            if len(cleaned) >= 3:
                break
        alts_map[act.id] = cleaned
    return alts_map


def persist_schedule_items(
    db: Session,
    plan: Plan,
    activities: list[Activity],
    reasons_map: dict[str, str] | None = None,
    alts_map: dict[str, list[dict]] | None = None,
    notes_map: dict[str, str] | None = None,
    duration_overrides: dict[str, int] | None = None,
) -> None:
    """Recompute all times/costs strictly in Python and write PlanItem rows."""
    sched = build_timed_schedule(
        activities=activities,
        group_size=plan.group_size,
        budget_total_inr=plan.budget_total_inr,
        duration_hours=plan.duration_hours,
        start_time_hhmm=plan.start_time_hhmm,
        pace=plan.pace,
        rainy_day_mode=plan.rainy_day_mode,
        duration_overrides=duration_overrides,
    )

    plan.computed_group_cost_inr = sched.total_group_cost_inr
    plan.computed_per_person_cost_inr = sched.per_person_cost_inr
    plan.computed_transit_buffer_inr = sched.total_transit_cost_group_inr
    plan.computed_remaining_inr = sched.remaining_budget_inr
    plan.computed_total_minutes = sched.total_minutes
    plan.validation_json = sched.validation

    # Replace items atomically (flush delete first to avoid unique position collisions)
    db.query(PlanItem).filter(PlanItem.plan_id == plan.id).delete()
    db.flush()

    reasons = reasons_map or {}
    alts = alts_map or {}
    notes = notes_map or {}

    for slot in sched.slots:
        act = slot.activity
        default_reason = (
            f"Sample {act.category} pick in {act.area}"
            + (" (indoor / rain-safe)" if act.rainy_day_friendly else "")
            + (f" · est. ₹{act.estimated_cost_per_person_inr}/person" if act.estimated_cost_per_person_inr else " · free entry")
            + "."
        )
        db.add(
            PlanItem(
                plan_id=plan.id,
                activity_id=act.id,
                position=slot.position,
                start_time=slot.start_time,
                end_time=slot.end_time,
                duration_minutes=slot.duration_minutes,
                travel_minutes_from_prev=slot.travel_minutes_from_prev,
                travel_cost_group_inr=slot.travel_cost_group_inr,
                activity_cost_per_person_inr=slot.activity_cost_per_person_inr,
                activity_cost_group_inr=slot.activity_cost_group_inr,
                reason=reasons.get(act.id, default_reason),
                alternatives_json=alts.get(act.id, []),
                custom_note=notes.get(act.id, ""),
            )
        )


def serialize_plan(plan: Plan) -> PlanOut:
    items_out = [
        PlanItemOut(
            id=it.id,
            activity_id=it.activity_id,
            position=it.position,
            start_time=it.start_time,
            end_time=it.end_time,
            duration_minutes=it.duration_minutes,
            travel_minutes_from_prev=it.travel_minutes_from_prev,
            travel_cost_group_inr=it.travel_cost_group_inr,
            activity_cost_per_person_inr=it.activity_cost_per_person_inr,
            activity_cost_group_inr=it.activity_cost_group_inr,
            reason=it.reason,
            alternatives=it.alternatives_json or [],
            custom_note=it.custom_note or "",
            activity=it.activity,
        )
        for it in sorted(plan.items, key=lambda x: x.position)
    ]
    return PlanOut(
        id=plan.id,
        user_id=plan.user_id,
        title=plan.title,
        summary=plan.summary,
        original_prompt=plan.original_prompt,
        city=plan.city,
        budget_total_inr=plan.budget_total_inr,
        group_size=plan.group_size,
        duration_hours=plan.duration_hours,
        start_time_hhmm=plan.start_time_hhmm,
        interests=plan.interests or [],
        pace=plan.pace,
        rainy_day_mode=plan.rainy_day_mode,
        computed_group_cost_inr=plan.computed_group_cost_inr,
        computed_per_person_cost_inr=plan.computed_per_person_cost_inr,
        computed_transit_buffer_inr=plan.computed_transit_buffer_inr,
        computed_remaining_inr=plan.computed_remaining_inr,
        computed_total_minutes=plan.computed_total_minutes,
        validation=plan.validation_json or {},
        weather=plan.weather_json or {},
        generation_mode=plan.generation_mode,
        model_used=plan.model_used,
        intent_classification=plan.intent_classification_json or {},
        rag_sources=plan.rag_sources_json or [],
        agent_trace=plan.agent_trace_json or [],
        structured_intent=plan.structured_intent_json or {},
        prompt_template_used=plan.prompt_template_used or "",
        is_saved=plan.is_saved,
        share_token=plan.share_token,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
        items=items_out,
    )


def serialize_plan_summary(plan: Plan) -> PlanSummaryOut:
    return PlanSummaryOut(
        id=plan.id,
        title=plan.title,
        city=plan.city,
        budget_total_inr=plan.budget_total_inr,
        group_size=plan.group_size,
        duration_hours=plan.duration_hours,
        computed_group_cost_inr=plan.computed_group_cost_inr,
        computed_per_person_cost_inr=plan.computed_per_person_cost_inr,
        item_count=len(plan.items),
        generation_mode=plan.generation_mode,
        is_saved=plan.is_saved,
        rainy_day_mode=plan.rainy_day_mode,
        share_token=plan.share_token,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def generate_plan(db: Session, req: PlanGenerateRequest, user: User | None = None) -> Plan:
    """Full end-to-end plan generation pipeline executing real GenAI + Python tools."""
    t0 = time.perf_counter()
    settings = get_settings()
    tools_map, trace = make_plan_tool_runner(db, user)

    # 1. Tool: get_user_preferences
    prefs = tools_map["get_user_preferences"]()

    # 2. Prompt template + Structured JSON Intent Extraction (Pydantic validated)
    prompt_text = (req.prompt or "").strip()
    if not prompt_text:
        interests_str = ", ".join(req.interests or prefs["preferred_interests"] or ["heritage", "food"])
        prompt_text = (
            f"Plan a {req.duration_hours or prefs['default_duration_hours']}h outing in "
            f"{req.city or prefs['default_city']} for {req.group_size or prefs['default_group_size']} people "
            f"with budget ₹{req.budget_total_inr or prefs['default_budget_inr']} focusing on {interests_str}."
        )

    intent, intent_mode, rendered_prompt, _ = gemini_service.parse_plan_intent(
        user_prompt=prompt_text,
        default_city=prefs["default_city"],
        default_budget=prefs["default_budget_inr"],
        default_group=prefs["default_group_size"],
        default_hours=prefs["default_duration_hours"],
    )

    # Explicit form fields always override parsed prompt fields
    city = req.city if (req.city and req.city in SUPPORTED_CITIES) else intent.city
    budget_total = int(req.budget_total_inr or intent.budget_total_inr)
    group_size = int(req.group_size or intent.group_size)
    duration_hours = float(req.duration_hours or intent.duration_hours)
    start_time = req.start_time_hhmm or intent.start_time_hhmm
    pace = req.pace or intent.pace
    rainy_day_mode = bool(req.rainy_day_mode) if req.rainy_day_mode is not None else intent.rainy_day_mode

    # 3. Hugging Face zero-shot classification (or transparent fallback)
    classification = classifier_service.classify(prompt_text)
    merged_interests = list(dict.fromkeys((req.interests or []) + (intent.interests or []) + classification["top_labels"][:2]))[:5]

    # 4. Tool: get_weather
    weather = tools_map["get_weather"](city)
    if req.rainy_day_mode is None and weather.get("rainy_advisory"):
        rainy_day_mode = True

    # 5. RAG retrieval via FAISS HNSW ANN
    rag_query = f"{city} {'rainy indoor' if rainy_day_mode else ''} {' '.join(merged_interests)} budget ₹{budget_total} {prompt_text}"
    rag_out = retrieve_context(db=db, query=rag_query, city=city, top_k=5, rainy_only=False)

    # 6. Tool: activity_search + search_places
    max_pp_hint = max(120, int(budget_total / max(1, group_size)))
    sem_matches = tools_map["activity_search"](
        query=rag_query,
        city=city,
        top_k=8,
        rainy_only=rainy_day_mode,
        max_cost_per_person=max_pp_hint,
    )
    place_matches = tools_map["search_places"](
        city=city,
        indoor_only=rainy_day_mode,
        max_cost_per_person=max_pp_hint,
    )
    candidate_ids = [m["id"] for m in sem_matches["matches"]] + [p["id"] for p in place_matches["places"]]

    # 7. Pure Python constraint-aware selection + arithmetic tools
    selected_acts = _select_activities_within_constraints(
        db=db,
        city=city,
        candidate_ids=candidate_ids,
        group_size=group_size,
        budget_total_inr=budget_total,
        duration_hours=duration_hours,
        pace=pace,
        rainy_day_mode=rainy_day_mode,
        interests=merged_interests,
    )
    selected_ids = [a.id for a in selected_acts]

    budget_res = tools_map["budget_calculator"](
        activity_ids=selected_ids,
        group_size=group_size,
        budget_total_inr=budget_total,
        pace=pace,
    )
    tools_map["schedule_builder"](
        activity_ids=selected_ids,
        group_size=group_size,
        budget_total_inr=budget_total,
        duration_hours=duration_hours,
        start_time_hhmm=start_time,
        pace=pace,
        rainy_day_mode=rainy_day_mode,
    )
    tools_map["schedule_validator"](
        activity_ids=selected_ids,
        group_size=group_size,
        budget_total_inr=budget_total,
        duration_hours=duration_hours,
        start_time_hhmm=start_time,
        pace=pace,
        rainy_day_mode=rainy_day_mode,
    )

    # 8. Tool: find_alternatives for each selected stop
    alts_map = _build_alternatives_map(db, tools_map, selected_acts, city, group_size, rainy_day_mode)

    # 9. Grounded narrative copy & reasons (Gemini or deterministic fallback)
    acts_payload = [
        {
            "id": a.id,
            "name": a.name,
            "area": a.area,
            "category": a.category,
            "estimated_cost_per_person_inr": a.estimated_cost_per_person_inr,
            "duration_minutes": a.duration_minutes,
            "rainy_day_friendly": a.rainy_day_friendly,
        }
        for a in selected_acts
    ]
    copy_out, copy_mode, _ = gemini_service.generate_plan_copy(
        user_prompt=prompt_text,
        city=city,
        group_size=group_size,
        computed_cost=budget_res["total_group_cost_inr"],
        duration_hours=duration_hours,
        rainy_day_mode=rainy_day_mode,
        activities_payload=acts_payload,
        rag_context=rag_out["context_text"],
    )

    final_mode = "live-gemini" if (intent_mode == "live-gemini" or copy_mode == "live-gemini") else "demo"
    model_used = settings.gemini_model if final_mode == "live-gemini" else "demo-deterministic + FAISS HNSW"

    plan = Plan(
        user_id=user.id if user else None,
        title=copy_out.plan_title,
        summary=copy_out.summary,
        original_prompt=prompt_text,
        city=city,
        budget_total_inr=budget_total,
        group_size=group_size,
        duration_hours=duration_hours,
        start_time_hhmm=start_time,
        interests=merged_interests,
        pace=pace,
        rainy_day_mode=rainy_day_mode,
        weather_json=weather,
        generation_mode=final_mode,
        model_used=model_used,
        intent_classification_json=classification,
        rag_sources_json=rag_out["sources"],
        agent_trace_json=trace,
        structured_intent_json=intent.model_dump(),
        prompt_template_used=rendered_prompt,
        is_saved=bool(user),
    )
    db.add(plan)
    db.flush()

    persist_schedule_items(
        db=db,
        plan=plan,
        activities=selected_acts,
        reasons_map=copy_out.activity_reasons,
        alts_map=alts_map,
    )

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    db.add(
        GenAILog(
            feature="plan_generation",
            mode=final_mode,
            model_name=model_used,
            input_summary=prompt_text[:240],
            output_summary_json={
                "plan_id": plan.id,
                "city": city,
                "stops": len(selected_acts),
                "computed_group_cost_inr": plan.computed_group_cost_inr,
                "tools_called": [t["tool"] for t in trace],
            },
            latency_ms=latency_ms,
        )
    )
    db.commit()
    db.refresh(plan)
    return plan
