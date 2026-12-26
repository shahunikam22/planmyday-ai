"""Fixed-tool function-calling agent with EXACTLY the 8 required tools.

Allowed tools:
1. activity_search
2. budget_calculator
3. schedule_builder
4. schedule_validator
5. find_alternatives
6. get_weather
7. search_places
8. get_user_preferences

Never executes model-generated code and never lets the LLM do arithmetic.
"""

from __future__ import annotations

import time
from typing import Any

from sqlalchemy.orm import Session

from app.config import get_settings
from app.genai.prompt_templates import PROMPT_TEMPLATES
from app.genai.vector_store import vector_store
from app.models import Activity, User
from app.services.arithmetic import build_timed_schedule, compute_budget_breakdown
from app.services.weather_service import get_city_weather

TOOL_NAMES = [
    "activity_search",
    "budget_calculator",
    "schedule_builder",
    "schedule_validator",
    "find_alternatives",
    "get_weather",
    "search_places",
    "get_user_preferences",
]


def _make_traced_tools(db: Session, user: User | None, trace: list[dict[str, Any]]):
    """Build the exact 8 callable Python tool functions with automatic execution tracing."""

    def _record(name: str, args: dict[str, Any], result: Any, start: float) -> Any:
        trace.append(
            {
                "tool": name,
                "args": args,
                "latency_ms": round((time.perf_counter() - start) * 1000.0, 2),
                "result_summary": _summarize_result(result),
                "result_preview": result,
            }
        )
        return result

    def activity_search(
        query: str,
        city: str = "Pune",
        top_k: int = 6,
        rainy_only: bool = False,
        max_cost_per_person: int = 10000,
    ) -> dict:
        """Semantic ANN search across sample activities using FAISS HNSW."""
        t0 = time.perf_counter()
        raw = vector_store.search(
            db=db,
            query=query,
            top_k=max(1, min(12, top_k)),
            city=city,
            doc_type="activity",
            rainy_only=rainy_only,
            max_cost_per_person=max_cost_per_person,
        )
        slim = [
            {
                "id": r["source_id"],
                "name": r["title"],
                "area": r["area"],
                "category": r["category"],
                "cost_per_person_inr": r["estimated_cost_per_person_inr"],
                "duration_minutes": r["duration_minutes"],
                "rainy_day_friendly": r["rainy_day_friendly"],
                "score": r["similarity_score"],
            }
            for r in raw["results"]
        ]
        return _record(
            "activity_search",
            {"query": query, "city": city, "top_k": top_k, "rainy_only": rainy_only, "max_cost_per_person": max_cost_per_person},
            {"method": raw["search_method"], "count": len(slim), "matches": slim},
            t0,
        )

    def budget_calculator(
        activity_ids: list[str],
        group_size: int = 4,
        budget_total_inr: int = 1000,
        pace: str = "balanced",
    ) -> dict:
        """Compute exact group and per-person costs plus transit buffer in pure Python."""
        t0 = time.perf_counter()
        acts = [a for aid in activity_ids if (a := db.get(Activity, aid)) is not None]
        res = compute_budget_breakdown(acts, group_size=group_size, budget_total_inr=budget_total_inr, pace=pace)
        return _record(
            "budget_calculator",
            {"activity_ids": activity_ids, "group_size": group_size, "budget_total_inr": budget_total_inr, "pace": pace},
            res,
            t0,
        )

    def schedule_builder(
        activity_ids: list[str],
        group_size: int = 4,
        budget_total_inr: int = 1000,
        duration_hours: float = 5.0,
        start_time_hhmm: str = "10:00",
        pace: str = "balanced",
        rainy_day_mode: bool = False,
    ) -> dict:
        """Build sequential non-overlapping clock-time slots strictly in Python."""
        t0 = time.perf_counter()
        acts = [a for aid in activity_ids if (a := db.get(Activity, aid)) is not None]
        sched = build_timed_schedule(
            activities=acts,
            group_size=group_size,
            budget_total_inr=budget_total_inr,
            duration_hours=duration_hours,
            start_time_hhmm=start_time_hhmm,
            pace=pace,
            rainy_day_mode=rainy_day_mode,
        )
        res = {
            "start_time": sched.start_time_hhmm,
            "end_time": sched.end_time_hhmm,
            "total_minutes": sched.total_minutes,
            "available_minutes": sched.available_minutes,
            "total_group_cost_inr": sched.total_group_cost_inr,
            "per_person_cost_inr": sched.per_person_cost_inr,
            "remaining_budget_inr": sched.remaining_budget_inr,
            "slots": [
                {
                    "activity_id": s.activity.id,
                    "name": s.activity.name,
                    "start_time": s.start_time,
                    "end_time": s.end_time,
                    "travel_min": s.travel_minutes_from_prev,
                    "group_cost_inr": s.activity_cost_group_inr,
                }
                for s in sched.slots
            ],
        }
        return _record(
            "schedule_builder",
            {
                "activity_ids": activity_ids,
                "group_size": group_size,
                "budget_total_inr": budget_total_inr,
                "duration_hours": duration_hours,
                "start_time_hhmm": start_time_hhmm,
                "pace": pace,
                "rainy_day_mode": rainy_day_mode,
            },
            res,
            t0,
        )

    def schedule_validator(
        activity_ids: list[str],
        group_size: int = 4,
        budget_total_inr: int = 1000,
        duration_hours: float = 5.0,
        start_time_hhmm: str = "10:00",
        pace: str = "balanced",
        rainy_day_mode: bool = False,
    ) -> dict:
        """Validate budget fit, time window fit, duplicate stops, group bounds, and rain safety."""
        t0 = time.perf_counter()
        acts = [a for aid in activity_ids if (a := db.get(Activity, aid)) is not None]
        sched = build_timed_schedule(
            activities=acts,
            group_size=group_size,
            budget_total_inr=budget_total_inr,
            duration_hours=duration_hours,
            start_time_hhmm=start_time_hhmm,
            pace=pace,
            rainy_day_mode=rainy_day_mode,
        )
        return _record(
            "schedule_validator",
            {"activity_ids": activity_ids, "budget_total_inr": budget_total_inr, "duration_hours": duration_hours, "rainy_day_mode": rainy_day_mode},
            sched.validation,
            t0,
        )

    def find_alternatives(
        activity_id: str,
        city: str = "Pune",
        max_cost_per_person: int = 10000,
        rainy_only: bool = False,
        top_k: int = 3,
    ) -> dict:
        """Find similar alternative activities in the same city (optionally cheaper or rainy-day safe)."""
        t0 = time.perf_counter()
        target = db.get(Activity, activity_id)
        query = f"{target.category} {target.name} {target.description}" if target else f"budget outing in {city}"
        raw = vector_store.search(
            db=db,
            query=query,
            top_k=max(4, top_k + 3),
            city=city,
            doc_type="activity",
            rainy_only=rainy_only,
            max_cost_per_person=max_cost_per_person,
        )
        alts = [
            {
                "id": r["source_id"],
                "name": r["title"],
                "category": r["category"],
                "cost_per_person_inr": r["estimated_cost_per_person_inr"],
                "duration_minutes": r["duration_minutes"],
                "rainy_day_friendly": r["rainy_day_friendly"],
                "similarity_score": r["similarity_score"],
            }
            for r in raw["results"]
            if r["source_id"] != activity_id
        ][:top_k]
        return _record(
            "find_alternatives",
            {"activity_id": activity_id, "city": city, "max_cost_per_person": max_cost_per_person, "rainy_only": rainy_only},
            {"alternatives": alts, "count": len(alts)},
            t0,
        )

    def get_weather(city: str = "Pune") -> dict:
        """Fetch live weather from Open-Meteo (or transparent offline fallback)."""
        t0 = time.perf_counter()
        res = get_city_weather(city)
        return _record("get_weather", {"city": city}, res, t0)

    def search_places(
        city: str = "Pune",
        category: str = "",
        indoor_only: bool = False,
        max_cost_per_person: int = 10000,
    ) -> dict:
        """Filter curated sample places directly from SQLAlchemy database."""
        t0 = time.perf_counter()
        q = db.query(Activity).filter(Activity.city.ilike(city))
        if category:
            q = q.filter(Activity.category.ilike(category))
        if indoor_only:
            q = q.filter(Activity.rainy_day_friendly.is_(True))
        if max_cost_per_person >= 0:
            q = q.filter(Activity.estimated_cost_per_person_inr <= max_cost_per_person)
        rows = q.order_by(Activity.estimated_cost_per_person_inr.asc()).limit(10).all()
        places = [
            {
                "id": r.id,
                "name": r.name,
                "area": r.area,
                "category": r.category,
                "cost_per_person_inr": r.estimated_cost_per_person_inr,
                "duration_minutes": r.duration_minutes,
                "rainy_day_friendly": r.rainy_day_friendly,
                "is_sample_data": True,
            }
            for r in rows
        ]
        return _record(
            "search_places",
            {"city": city, "category": category, "indoor_only": indoor_only, "max_cost_per_person": max_cost_per_person},
            {"places": places, "count": len(places), "note": "Curated sample dataset (verify locally)."},
            t0,
        )

    def get_user_preferences() -> dict:
        """Return saved preferences for the authenticated user (or workshop defaults)."""
        t0 = time.perf_counter()
        if user is None:
            res = {
                "authenticated": False,
                "default_city": "Pune",
                "default_budget_inr": 1000,
                "default_group_size": 4,
                "default_duration_hours": 5.0,
                "preferred_pace": "balanced",
                "preferred_interests": ["heritage", "food", "nature"],
            }
        else:
            res = {
                "authenticated": True,
                "full_name": user.full_name,
                "default_city": user.default_city,
                "default_budget_inr": user.default_budget_inr,
                "default_group_size": user.default_group_size,
                "default_duration_hours": user.default_duration_hours,
                "preferred_pace": user.preferred_pace,
                "preferred_interests": user.preferred_interests,
            }
        return _record("get_user_preferences", {}, res, t0)

    return {
        "activity_search": activity_search,
        "budget_calculator": budget_calculator,
        "schedule_builder": schedule_builder,
        "schedule_validator": schedule_validator,
        "find_alternatives": find_alternatives,
        "get_weather": get_weather,
        "search_places": search_places,
        "get_user_preferences": get_user_preferences,
    }


def _summarize_result(result: Any) -> str:
    if not isinstance(result, dict):
        return str(result)[:140]
    if "valid" in result:
        return f"valid={result['valid']} ({len(result.get('checks', []))} checks)"
    if "total_group_cost_inr" in result and "slots" in result:
        return f"{len(result['slots'])} stops · {result['start_time']}–{result['end_time']} · ₹{result['total_group_cost_inr']}"
    if "total_group_cost_inr" in result:
        return f"group=₹{result['total_group_cost_inr']} · per_person=₹{result['per_person_cost_inr']} · rem=₹{result['remaining_budget_inr']}"
    if "matches" in result:
        return f"{result['count']} semantic matches via {result.get('method', 'FAISS')}"
    if "places" in result:
        return f"{result['count']} sample places matched"
    if "alternatives" in result:
        return f"{result['count']} alternative(s) found"
    if "condition" in result:
        return f"{result.get('city')}: {result.get('condition')} ({result.get('source')})"
    if "default_city" in result:
        return f"city={result['default_city']}, budget=₹{result['default_budget_inr']}, group={result['default_group_size']}"
    return str(result)[:140]


def get_tool_manifest() -> list[dict[str, str]]:
    return [
        {"name": "activity_search", "desc": "Semantic FAISS ANN search across sample activities."},
        {"name": "budget_calculator", "desc": "Pure-Python group, per-person, and transit budget arithmetic."},
        {"name": "schedule_builder", "desc": "Pure-Python sequential clock-time slot builder."},
        {"name": "schedule_validator", "desc": "Validates budget fit, time fit, duplicates, group bounds, and rain safety."},
        {"name": "find_alternatives", "desc": "Finds cheaper, indoor, or similar backup activities."},
        {"name": "get_weather", "desc": "Checks Open-Meteo live weather (or honest offline fallback)."},
        {"name": "search_places", "desc": "Filters curated sample places in SQLAlchemy by city/category/cost."},
        {"name": "get_user_preferences", "desc": "Reads saved user defaults from the database."},
    ]


def run_agent(db: Session, user: User | None, prompt: str, city_hint: str | None = None) -> dict:
    """Execute the fixed 8-tool agent using live Gemini function calling or Demo orchestrator."""
    settings = get_settings()
    trace: list[dict[str, Any]] = []
    tools_map = _make_traced_tools(db, user, trace)
    city = city_hint or (user.default_city if user else "Pune")

    if settings.has_gemini_key:
        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=settings.resolved_gemini_api_key)
            tpl = PROMPT_TEMPLATES["agent_planner_system_v1"]
            cfg_kwargs: dict[str, Any] = {
                "system_instruction": tpl["system"],
                "tools": list(tools_map.values()),
            }
            if "3." in settings.gemini_model or "4." in settings.gemini_model or "helium" in settings.gemini_model:
                cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="MEDIUM")

            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=tpl["user_template"].format(prompt=prompt, city=city),
                config=types.GenerateContentConfig(**cfg_kwargs),
            )
            return {
                "mode": "live-gemini-agent",
                "model_used": settings.gemini_model,
                "prompt": prompt,
                "final_answer": (response.text or "").strip() or "Tool calls completed.",
                "tool_trace": trace,
                "allowed_tools": TOOL_NAMES,
            }
        except Exception as exc:
            trace.clear()
            err_note = f"Gemini agent call failed ({type(exc).__name__}); fell back to Demo Tool Orchestrator."
    else:
        err_note = None

    # Demo Mode: ACTUALLY run the real Python tools in sequence (no fake logs!)
    prefs = tools_map["get_user_preferences"]()
    target_city = city_hint or prefs["default_city"]
    weather = tools_map["get_weather"](target_city)
    rainy = bool(weather.get("rainy_advisory")) or ("rain" in prompt.lower() or "indoor" in prompt.lower())
    matches = tools_map["activity_search"](
        query=prompt,
        city=target_city,
        top_k=5,
        rainy_only=rainy,
        max_cost_per_person=max(100, prefs["default_budget_inr"] // max(1, prefs["default_group_size"])),
    )
    selected_ids = [m["id"] for m in matches["matches"][:3]]
    if len(selected_ids) < 2:
        places = tools_map["search_places"](city=target_city, indoor_only=rainy, max_cost_per_person=500)
        for p in places["places"]:
            if p["id"] not in selected_ids:
                selected_ids.append(p["id"])
            if len(selected_ids) >= 3:
                break

    budget_res = tools_map["budget_calculator"](
        activity_ids=selected_ids,
        group_size=prefs["default_group_size"],
        budget_total_inr=prefs["default_budget_inr"],
    )
    sched_res = tools_map["schedule_builder"](
        activity_ids=selected_ids,
        group_size=prefs["default_group_size"],
        budget_total_inr=prefs["default_budget_inr"],
        duration_hours=prefs["default_duration_hours"],
        rainy_day_mode=rainy,
    )
    val_res = tools_map["schedule_validator"](
        activity_ids=selected_ids,
        group_size=prefs["default_group_size"],
        budget_total_inr=prefs["default_budget_inr"],
        duration_hours=prefs["default_duration_hours"],
        rainy_day_mode=rainy,
    )
    if selected_ids:
        tools_map["find_alternatives"](
            activity_id=selected_ids[0],
            city=target_city,
            rainy_only=rainy,
        )

    summary_lines = [
        f"Demo Tool Orchestrator executed {len(trace)} real Python tools for {target_city}:",
        f"• Total group cost: ₹{budget_res['total_group_cost_inr']} (₹{budget_res['per_person_cost_inr']}/person) vs ₹{budget_res['budget_total_inr']} budget.",
        f"• Schedule window: {sched_res['start_time']}–{sched_res['end_time']} ({sched_res['total_minutes']} min).",
        f"• Validation passed: {val_res['valid']}.",
    ]
    if err_note:
        summary_lines.append(f"• Note: {err_note}")

    return {
        "mode": "demo-tool-orchestrator",
        "model_used": "demo-deterministic (real Python tools)",
        "prompt": prompt,
        "final_answer": "\n".join(summary_lines),
        "tool_trace": trace,
        "allowed_tools": TOOL_NAMES,
    }


def make_plan_tool_runner(db: Session, user: User | None):
    """Reusable traced tool factory for planner_service & chat_service."""
    trace: list[dict[str, Any]] = []
    return _make_traced_tools(db, user, trace), trace
