"""Conversational plan modifier supporting all 7 commands using real Python tools.

Supported commands:
cheaper | add | replace | rainy-day | shorter | alternative | explain
"""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.genai.agent import make_plan_tool_runner
from app.genai.gemini_client import gemini_service
from app.genai.rag import retrieve_context
from app.models import Activity, ChatMessage, Plan, User
from app.services.arithmetic import estimate_activity_cost
from app.services.planner_service import _build_alternatives_map, persist_schedule_items


def _ordered_activities(plan: Plan) -> list[Activity]:
    return [it.activity for it in sorted(plan.items, key=lambda x: x.position)]


def _existing_reasons_notes(plan: Plan) -> tuple[dict[str, str], dict[str, str]]:
    reasons = {it.activity_id: it.reason for it in plan.items}
    notes = {it.activity_id: it.custom_note for it in plan.items}
    return reasons, notes


def handle_chat_message(
    db: Session,
    plan: Plan,
    user_text: str,
    command_hint: str | None = None,
    user: User | None = None,
) -> tuple[ChatMessage, ChatMessage, str]:
    tools_map, trace = make_plan_tool_runner(db, user)
    current_acts = _ordered_activities(plan)
    reasons_map, notes_map = _existing_reasons_notes(plan)

    parsed_cmd, mode = gemini_service.parse_chat_command(
        user_message=user_text,
        city=plan.city,
        group_size=plan.group_size,
        budget_total_inr=plan.budget_total_inr,
        duration_hours=plan.duration_hours,
        current_activities=[a.name for a in current_acts],
    )
    allowed = {"cheaper", "add", "replace", "rainy-day", "shorter", "alternative", "explain"}
    cmd = command_hint.strip().lower() if (command_hint and command_hint.strip().lower() in allowed) else parsed_cmd.command

    user_msg = ChatMessage(
        plan_id=plan.id,
        role="user",
        command_detected=cmd,
        content=user_text,
        generation_mode=mode,
    )
    db.add(user_msg)
    db.flush()

    old_cost = plan.computed_group_cost_inr
    old_minutes = plan.computed_total_minutes
    reply = ""
    new_acts = list(current_acts)
    rag_sources: list[dict] = []

    if cmd == "cheaper":
        if parsed_cmd.budget_target_inr and parsed_cmd.budget_target_inr >= 100:
            plan.budget_total_inr = parsed_cmd.budget_target_inr
        if new_acts:
            # Swap the priciest non-free activity for a cheaper alternative in the same city
            priciest = max(new_acts, key=lambda a: a.estimated_cost_per_person_inr)
            existing_ids = {a.id for a in new_acts}
            alt_out = tools_map["find_alternatives"](
                activity_id=priciest.id,
                city=plan.city,
                max_cost_per_person=max(0, priciest.estimated_cost_per_person_inr - 10),
                rainy_only=plan.rainy_day_mode,
                top_k=5,
            )
            chosen = None
            for alt in alt_out["alternatives"]:
                if alt["id"] not in existing_ids:
                    chosen = db.get(Activity, alt["id"])
                    if chosen is not None:
                        break
            if chosen is None:
                places = tools_map["search_places"](
                    city=plan.city,
                    indoor_only=plan.rainy_day_mode,
                    max_cost_per_person=max(0, priciest.estimated_cost_per_person_inr - 1),
                )
                for p in places["places"]:
                    if p["id"] not in existing_ids:
                        chosen = db.get(Activity, p["id"])
                        if chosen is not None:
                            break
            if chosen is not None:
                idx = new_acts.index(priciest)
                new_acts[idx] = chosen
                reasons_map[chosen.id] = (
                    f"Swapped in to cut costs (est. ₹{chosen.estimated_cost_per_person_inr}/person vs "
                    f"₹{priciest.estimated_cost_per_person_inr}/person for {priciest.name})."
                )
                reply = (
                    f"Swapped **{priciest.name}** (₹{priciest.estimated_cost_per_person_inr}/person) "
                    f"for **{chosen.name}** (₹{chosen.estimated_cost_per_person_inr}/person)."
                )
            elif len(new_acts) > 1 and priciest.estimated_cost_per_person_inr > 0:
                new_acts.remove(priciest)
                reply = f"No cheaper swap was unused in {plan.city}, so I removed **{priciest.name}** to reduce group spend."
            else:
                reply = "Your itinerary is already using the lowest-cost sample options available for this city."

    elif cmd == "rainy-day":
        plan.rainy_day_mode = True
        swapped_notes = []
        existing_ids = {a.id for a in new_acts}
        indoor_pool = tools_map["search_places"](city=plan.city, indoor_only=True, max_cost_per_person=10000)["places"]
        rag_out = retrieve_context(db, f"{plan.city} rainy day indoor alternatives", city=plan.city, top_k=3)
        rag_sources = rag_out["sources"]

        for i, act in enumerate(list(new_acts)):
            if act.rainy_day_friendly:
                continue
            alt_out = tools_map["find_alternatives"](activity_id=act.id, city=plan.city, rainy_only=True, top_k=5)
            replacement = None
            for alt in alt_out["alternatives"]:
                if alt["id"] not in existing_ids:
                    replacement = db.get(Activity, alt["id"])
                    if replacement is not None:
                        break
            if replacement is None:
                for p in indoor_pool:
                    if p["id"] not in existing_ids:
                        replacement = db.get(Activity, p["id"])
                        if replacement is not None:
                            break
            if replacement is not None:
                existing_ids.discard(act.id)
                existing_ids.add(replacement.id)
                new_acts[i] = replacement
                reasons_map[replacement.id] = f"Rainy-day indoor swap replacing {act.name}."
                swapped_notes.append(f"{act.name} → {replacement.name}")
            else:
                swapped_notes.append(f"Removed outdoor stop {act.name} (no unused indoor swap left)")
                new_acts[i] = None  # type: ignore[assignment]
        new_acts = [a for a in new_acts if a is not None]
        if swapped_notes:
            reply = "Switched to **Rainy-Day Mode** (all indoor/covered stops):\n• " + "\n• ".join(swapped_notes)
        else:
            reply = "Rainy-Day Mode is ON — every stop in your plan was already indoor/rain-friendly!"

    elif cmd == "shorter":
        if len(new_acts) > 1:
            removed = new_acts.pop()
            plan.duration_hours = max(1.5, round(plan.duration_hours - 1.0, 1))
            reply = f"Trimmed **{removed.name}** ({removed.duration_minutes} min) and shortened target window to {plan.duration_hours}h."
        else:
            reply = "Your plan already has only 1 stop — remove nothing further or pick a shorter activity from Explore."

    elif cmd == "add":
        existing_ids = {a.id for a in new_acts}
        query = parsed_cmd.preference_query or user_text
        matches = tools_map["activity_search"](
            query=query,
            city=plan.city,
            top_k=8,
            rainy_only=plan.rainy_day_mode,
        )["matches"]
        added = None
        for m in matches:
            if m["id"] not in existing_ids:
                added = db.get(Activity, m["id"])
                if added is not None:
                    break
        if added is not None:
            new_acts.append(added)
            reasons_map[added.id] = f"Added per chat request: '{user_text[:80]}'."
            reply = f"Added **{added.name}** ({added.area}, {added.duration_minutes} min, est. ₹{added.estimated_cost_per_person_inr}/person)."
        else:
            reply = f"Every matching sample activity in {plan.city} is already in your itinerary."

    elif cmd in ("replace", "alternative"):
        existing_ids = {a.id for a in new_acts}
        if not new_acts:
            reply = "Add an activity first before replacing one."
        else:
            # Find which stop user mentioned, otherwise swap the last stop
            target_idx = len(new_acts) - 1
            low_msg = user_text.lower()
            for idx, act in enumerate(new_acts):
                key_words = [w for w in act.name.lower().split() if len(w) > 3]
                if any(kw in low_msg for kw in key_words) or (
                    parsed_cmd.target_activity_name and parsed_cmd.target_activity_name.lower() in act.name.lower()
                ):
                    target_idx = idx
                    break
            target = new_acts[target_idx]
            alt_out = tools_map["find_alternatives"](
                activity_id=target.id,
                city=plan.city,
                rainy_only=plan.rainy_day_mode,
                top_k=6,
            )
            replacement = None
            for alt in alt_out["alternatives"]:
                if alt["id"] not in existing_ids:
                    replacement = db.get(Activity, alt["id"])
                    if replacement is not None:
                        break
            if replacement is not None:
                new_acts[target_idx] = replacement
                reasons_map[replacement.id] = f"Alternative to {target.name} in {plan.city} ({replacement.category})."
                reply = (
                    f"Replaced **{target.name}** with **{replacement.name}** "
                    f"({replacement.area}, est. ₹{replacement.estimated_cost_per_person_inr}/person, {replacement.duration_minutes} min)."
                )
            else:
                reply = f"No unused alternative was found for **{target.name}** under the current constraints."

    elif cmd == "explain":
        rag_out = retrieve_context(db, f"{plan.city} budget transit arithmetic planning", city=plan.city, top_k=3)
        rag_sources = rag_out["sources"]
        lines = [
            f"Here is the exact **pure-Python breakdown** for **{plan.title}**:",
            f"• Group size: {plan.group_size} people | Budget: ₹{plan.budget_total_inr}",
            f"• Activity sample costs + transit buffer (₹{plan.computed_transit_buffer_inr}) = **₹{plan.computed_group_cost_inr}** total (**₹{plan.computed_per_person_cost_inr}/person**).",
            f"• Total duration including transit buffers: **{plan.computed_total_minutes} min** ({plan.duration_hours}h window).",
            "• Sources used: " + ", ".join(f"[{s['source_id']}]" for s in rag_sources),
        ]
        if plan.items:
            lines.append("• Stop-by-stop reasons:")
            for it in sorted(plan.items, key=lambda x: x.position):
                lines.append(f"  - {it.start_time}–{it.end_time} {it.activity.name}: {it.reason}")
        reply = "\n".join(lines)

    else:
        rag_out = retrieve_context(db, f"{plan.city} {user_text}", city=plan.city, top_k=3)
        rag_sources = rag_out["sources"]
        reply = (
            "I can update your plan with these commands: **cheaper**, **add**, **replace**, "
            "**rainy-day**, **shorter**, **alternative**, or **explain**. "
            "Try clicking one of the quick chips above!"
        )
        if rag_sources:
            reply += "\n\nRelated sample tips:\n" + "\n".join(
                f"• {s['title']}: {s['snippet']} [{s['source_id']}]" for s in rag_sources[:2]
            )

    # Always recompute arithmetic + validation strictly in Python after any edit!
    selected_ids = [a.id for a in new_acts]
    tools_map["budget_calculator"](selected_ids, group_size=plan.group_size, budget_total_inr=plan.budget_total_inr, pace=plan.pace)
    tools_map["schedule_builder"](
        selected_ids,
        group_size=plan.group_size,
        budget_total_inr=plan.budget_total_inr,
        duration_hours=plan.duration_hours,
        start_time_hhmm=plan.start_time_hhmm,
        pace=plan.pace,
        rainy_day_mode=plan.rainy_day_mode,
    )
    tools_map["schedule_validator"](
        selected_ids,
        group_size=plan.group_size,
        budget_total_inr=plan.budget_total_inr,
        duration_hours=plan.duration_hours,
        start_time_hhmm=plan.start_time_hhmm,
        pace=plan.pace,
        rainy_day_mode=plan.rainy_day_mode,
    )

    if cmd != "explain" and cmd != "general":
        alts_map = _build_alternatives_map(db, tools_map, new_acts, plan.city, plan.group_size, plan.rainy_day_mode)
        persist_schedule_items(db, plan, new_acts, reasons_map=reasons_map, alts_map=alts_map, notes_map=notes_map)
        cost_delta = plan.computed_group_cost_inr - old_cost
        time_delta = plan.computed_total_minutes - old_minutes
        delta_txt = (
            f"\n\nUpdated Python totals: **₹{plan.computed_group_cost_inr}** group "
            f"(₹{plan.computed_per_person_cost_inr}/person, {'+' if cost_delta > 0 else ''}₹{cost_delta}) · "
            f"**{plan.computed_total_minutes} min** ({'+' if time_delta > 0 else ''}{time_delta} min) · "
            f"Valid: {'Yes' if plan.validation_json.get('valid') else 'Check warnings'}."
        )
        reply += delta_txt

    assistant_msg = ChatMessage(
        plan_id=plan.id,
        role="assistant",
        command_detected=cmd,
        content=reply,
        tool_trace_json=trace,
        rag_sources_json=rag_sources,
        generation_mode=mode,
    )
    db.add(assistant_msg)
    db.commit()
    db.refresh(plan)
    db.refresh(user_msg)
    db.refresh(assistant_msg)
    return user_msg, assistant_msg, cmd
