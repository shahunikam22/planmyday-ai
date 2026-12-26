"""Official google-genai SDK wrapper with Pydantic-validated structured output & Demo Mode fallback."""

from __future__ import annotations

import json
import re
from typing import TypeVar

from pydantic import BaseModel

from app.config import get_settings
from app.genai.prompt_templates import PROMPT_TEMPLATES
from app.schemas import SUPPORTED_CITIES, StructuredChatCommand, StructuredPlanCopy, StructuredPlanIntent

T = TypeVar("T", bound=BaseModel)


class GeminiService:
    def _make_client(self):
        settings = get_settings()
        if not settings.has_gemini_key:
            return None
        from google import genai

        return genai.Client(api_key=settings.resolved_gemini_api_key)

    def get_status(self) -> dict:
        settings = get_settings()
        has_key = settings.has_gemini_key
        return {
            "mode": "live-gemini" if has_key else "demo-mode",
            "has_api_key": has_key,
            "configured_model": settings.gemini_model,
            "supports_sampling_params": settings.gemini_supports_sampling_params,
            "sdk": "google-genai (unified SDK)",
            "note": (
                f"Live Gemini API enabled using {settings.gemini_model}."
                if has_key
                else "No GEMINI_API_KEY in .env — running in clearly labelled Demo Mode with real Python tools, FAISS ANN, and Pydantic validation."
            ),
        }

    def generate_structured(
        self,
        system_instruction: str,
        user_content: str,
        schema_cls: type[T],
        thinking_level: str = "MINIMAL",
    ) -> tuple[T | None, str, str | None]:
        """Call Gemini with response_schema and validate output through Pydantic v2."""
        settings = get_settings()
        client = self._make_client()
        if client is None:
            return None, "demo", None

        try:
            from google.genai import types

            cfg_kwargs: dict = {
                "system_instruction": system_instruction,
                "response_mime_type": "application/json",
                "response_schema": schema_cls,
            }
            # gemini-3.5-flash-lite uses thinking_config and ignores temp/top_k/top_p
            if "3." in settings.gemini_model or "4." in settings.gemini_model or "helium" in settings.gemini_model:
                cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level=thinking_level)

            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=user_content,
                config=types.GenerateContentConfig(**cfg_kwargs),
            )
            raw_text = response.text or ""
            parsed = schema_cls.model_validate_json(raw_text)
            return parsed, "live-gemini", None
        except Exception as exc:
            return None, "demo-fallback", f"{type(exc).__name__}: {str(exc)[:220]}"

    def generate_text(self, system_instruction: str, user_content: str) -> tuple[str | None, str, str | None]:
        settings = get_settings()
        client = self._make_client()
        if client is None:
            return None, "demo", None
        try:
            from google.genai import types

            cfg_kwargs: dict = {"system_instruction": system_instruction}
            if "3." in settings.gemini_model or "4." in settings.gemini_model or "helium" in settings.gemini_model:
                cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="MINIMAL")
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=user_content,
                config=types.GenerateContentConfig(**cfg_kwargs),
            )
            return (response.text or "").strip(), "live-gemini", None
        except Exception as exc:
            return None, "demo-fallback", f"{type(exc).__name__}: {str(exc)[:220]}"

    def parse_plan_intent(
        self,
        user_prompt: str,
        default_city: str = "Pune",
        default_budget: int = 1000,
        default_group: int = 4,
        default_hours: float = 5.0,
    ) -> tuple[StructuredPlanIntent, str, str, str | None]:
        """Parse natural language into validated StructuredPlanIntent (Gemini or deterministic demo parser)."""
        tpl = PROMPT_TEMPLATES["plan_intent_extraction_v1"]
        rendered_user = tpl["user_template"].format(
            user_prompt=user_prompt,
            default_city=default_city,
            default_budget=default_budget,
            default_group=default_group,
            default_hours=default_hours,
        )
        parsed, mode, err = self.generate_structured(
            system_instruction=tpl["system"],
            user_content=rendered_user,
            schema_cls=StructuredPlanIntent,
        )
        if parsed is not None:
            if parsed.budget_is_per_person:
                parsed.budget_total_inr = parsed.budget_total_inr * parsed.group_size
            if parsed.city not in SUPPORTED_CITIES:
                parsed.city = default_city
            return parsed, mode, rendered_user, err

        demo_intent = _deterministic_parse_intent(
            user_prompt=user_prompt,
            default_city=default_city,
            default_budget=default_budget,
            default_group=default_group,
            default_hours=default_hours,
        )
        return demo_intent, mode, rendered_user, err

    def generate_plan_copy(
        self,
        user_prompt: str,
        city: str,
        group_size: int,
        computed_cost: int,
        duration_hours: float,
        rainy_day_mode: bool,
        activities_payload: list[dict],
        rag_context: str,
    ) -> tuple[StructuredPlanCopy, str, str | None]:
        tpl = PROMPT_TEMPLATES["plan_copy_generation_v1"]
        rendered = tpl["user_template"].format(
            user_prompt=user_prompt or f"{duration_hours}h outing in {city}",
            city=city,
            group_size=group_size,
            computed_cost=computed_cost,
            duration_hours=duration_hours,
            rainy_day_mode=rainy_day_mode,
            activities_json=json.dumps(activities_payload, indent=2),
            rag_context=rag_context[:1800],
        )
        parsed, mode, err = self.generate_structured(
            system_instruction=tpl["system"],
            user_content=rendered,
            schema_cls=StructuredPlanCopy,
        )
        if parsed is not None:
            return parsed, mode, err

        # Grounded deterministic copy (zero fabricated venues or math)
        weather_tag = "Rain-Safe " if rainy_day_mode else ""
        title = f"{weather_tag}{city} Day Experience ({int(duration_hours) if duration_hours.is_integer() else duration_hours}h · Group of {group_size})"
        names = [a["name"] for a in activities_payload[:3]]
        summary = (
            f"Curated sample itinerary in {city} for {group_size} people featuring "
            f"{', '.join(names)}{' and more' if len(activities_payload) > 3 else ''}. "
            f"All prices and clock times are computed strictly in Python from sample estimates."
        )
        reasons = {}
        for a in activities_payload:
            reason_parts = [f"Matches your {a['category']} interest"]
            if a.get("rainy_day_friendly") and rainy_day_mode:
                reason_parts.append("stays dry indoors")
            if a.get("estimated_cost_per_person_inr", 0) == 0:
                reason_parts.append("keeps group cost low (free sample entry)")
            else:
                reason_parts.append(f"sample estimate ₹{a['estimated_cost_per_person_inr']}/person")
            reasons[a["id"]] = f"{' and '.join(reason_parts)} in {a['area']}."

        return StructuredPlanCopy(plan_title=title[:100], summary=summary[:400], activity_reasons=reasons), mode, err

    def parse_chat_command(
        self,
        user_message: str,
        city: str,
        group_size: int,
        budget_total_inr: int,
        duration_hours: float,
        current_activities: list[str],
    ) -> tuple[StructuredChatCommand, str]:
        tpl = PROMPT_TEMPLATES["chat_command_router_v1"]
        rendered = tpl["user_template"].format(
            city=city,
            group_size=group_size,
            budget_total_inr=budget_total_inr,
            duration_hours=duration_hours,
            current_activities=", ".join(current_activities),
            user_message=user_message,
        )
        parsed, mode, _ = self.generate_structured(
            system_instruction=tpl["system"],
            user_content=rendered,
            schema_cls=StructuredChatCommand,
        )
        if parsed is not None:
            return parsed, mode
        return _deterministic_parse_chat(user_message), mode


def _deterministic_parse_intent(
    user_prompt: str,
    default_city: str = "Pune",
    default_budget: int = 1000,
    default_group: int = 4,
    default_hours: float = 5.0,
) -> StructuredPlanIntent:
    text = user_prompt or ""
    low = text.lower()

    # City
    city = default_city if default_city in SUPPORTED_CITIES else "Pune"
    city_aliases = {
        "pune": "Pune",
        "mumbai": "Mumbai",
        "bombay": "Mumbai",
        "bengaluru": "Bengaluru",
        "bangalore": "Bengaluru",
        "delhi": "Delhi",
        "jaipur": "Jaipur",
        "hyderabad": "Hyderabad",
        "goa": "Goa",
        "panaji": "Goa",
        "panjim": "Goa",
    }
    for alias, canonical in city_aliases.items():
        if re.search(rf"\b{alias}\b", low):
            city = canonical
            break

    # Budget (handles ₹1,000, Rs 1000, 1500 rupees, 1k, etc.)
    budget = default_budget
    is_per_person = bool(re.search(r"\b(per person|each|per head|apiece)\b", low))
    m_k = re.search(r"(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b", low)
    m_curr = re.search(r"(?:₹|rs\.?|inr)\s*([\d,]+)", low)
    m_rupee = re.search(r"([\d,]+)\s*(?:rupees|rs|inr|bucks)\b", low)
    if m_k:
        budget = int(float(m_k.group(1)) * 1000)
    elif m_curr:
        budget = int(m_curr.group(1).replace(",", ""))
    elif m_rupee:
        budget = int(m_rupee.group(1).replace(",", ""))

    # Group size (handles "three friends", "3 friends" -> 4 total, "group of 5", "solo", "couple")
    word_nums = {
        "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
    }
    group = default_group
    if "solo" in low or "alone" in low or "myself" in low:
        group = 1
    elif "couple" in low or "date" in low or "partner" in low:
        group = 2
    else:
        m_friends = re.search(r"\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:friends?|buddies|mates|colleagues)\b", low)
        m_group = re.search(r"\b(?:group of|for)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:people|persons|friends?)?\b", low)
        if m_friends:
            raw = m_friends.group(1)
            n = int(raw) if raw.isdigit() else word_nums[raw]
            # "three friends" + the user = 4
            group = n + 1
        elif m_group:
            raw = m_group.group(1)
            group = int(raw) if raw.isdigit() else word_nums[raw]

    if is_per_person:
        budget = budget * group

    # Duration hours
    hours = default_hours
    m_hrs = re.search(r"\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:hours?|hrs?)\b", low)
    if m_hrs:
        raw = m_hrs.group(1)
        hours = float(raw) if not raw.isalpha() else float(word_nums[raw])
    elif "full day" in low:
        hours = 8.0
    elif "half day" in low:
        hours = 4.0

    # Start time
    start_time = "10:00"
    if "morning" in low or "sunrise" in low:
        start_time = "08:00"
    elif "afternoon" in low:
        start_time = "13:00"
    elif "evening" in low or "sunset" in low:
        start_time = "16:00"
    m_clock = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", low)
    if m_clock:
        hh = int(m_clock.group(1))
        mm = int(m_clock.group(2) or 0)
        ampm = m_clock.group(3)
        if ampm == "pm" and hh < 12:
            hh += 12
        if ampm == "am" and hh == 12:
            hh = 0
        start_time = f"{hh:02d}:{mm:02d}"

    # Interests
    interest_keywords = {
        "food": ["food", "eat", "snack", "misal", "biryani", "chaat", "street food"],
        "cafes": ["cafe", "café", "coffee", "chai", "tea", "bakery", "book"],
        "heritage": ["heritage", "history", "fort", "temple", "cave", "palace", "old city"],
        "nature": ["nature", "park", "garden", "lake", "sunset", "beach", "view", "green"],
        "art": ["art", "museum", "gallery", "craft", "culture"],
        "shopping": ["shop", "shopping", "bazaar", "market"],
        "adventure": ["exciting", "adventure", "hike", "trek", "hill", "climb", "thrill"],
        "wellness": ["calm", "relax", "chill", "peaceful", "quiet"],
        "entertainment": ["exciting", "fun", "game", "arcade", "bowling", "hangout"],
        "science": ["science", "planetarium", "space", "tech"],
    }
    interests = [cat for cat, kws in interest_keywords.items() if any(kw in low for kw in kws)]
    if not interests:
        interests = ["heritage", "food", "nature"]

    pace = "balanced"
    if any(w in low for w in ("relaxed", "slow", "chill", "easy")):
        pace = "relaxed"
    elif any(w in low for w in ("packed", "fast", "everything", "maximum")):
        pace = "packed"

    rainy = any(w in low for w in ("rain", "rainy", "monsoon", "indoor", "wet"))

    return StructuredPlanIntent(
        city=city,
        budget_total_inr=max(100, min(100000, budget)),
        budget_is_per_person=is_per_person,
        group_size=max(1, min(20, group)),
        duration_hours=max(1.0, min(14.0, hours)),
        start_time_hhmm=start_time,
        interests=interests[:4],
        pace=pace,
        rainy_day_mode=rainy,
        vibe_summary=f"{pace.capitalize()} {'rain-safe ' if rainy else ''}{city} outing for {group} focusing on {', '.join(interests[:3])}.",
    )


def _deterministic_parse_chat(msg: str) -> StructuredChatCommand:
    low = msg.lower().strip()
    if any(w in low for w in ("rainy", "rain", "indoor", "monsoon", "umbrella")):
        return StructuredChatCommand(command="rainy-day", preference_query="indoor rainy-day friendly")
    if any(w in low for w in ("cheaper", "cheap", "budget", "save money", "lower cost", "less expensive")):
        m = re.search(r"(?:₹|rs\.?|under|below)\s*([\d,]+)", low)
        target = int(m.group(1).replace(",", "")) if m else None
        return StructuredChatCommand(command="cheaper", budget_target_inr=target, preference_query="budget free low cost")
    if any(w in low for w in ("shorter", "short", "less time", "cut", "remove last", "faster", "trim")):
        return StructuredChatCommand(command="shorter", duration_delta_minutes=-60)
    if any(w in low for w in ("explain", "why", "reason", "how did you", "math", "breakdown")):
        return StructuredChatCommand(command="explain", preference_query=msg)
    if any(w in low for w in ("replace", "swap", "change")):
        return StructuredChatCommand(command="replace", preference_query=msg)
    if any(w in low for w in ("alternative", "other option", "something else", "different", "backup")):
        return StructuredChatCommand(command="alternative", preference_query=msg)
    if any(w in low for w in ("add", "include", "also visit", "more", "append")):
        return StructuredChatCommand(command="add", preference_query=msg)
    return StructuredChatCommand(command="general", preference_query=msg)


gemini_service = GeminiService()
