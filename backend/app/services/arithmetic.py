"""PURE PYTHON budget & schedule arithmetic engine.

Rule: NEVER let the LLM perform budget totals, per-person splits, transit
estimates, start/end clock arithmetic, or schedule validation.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Iterable

from app.models import Activity

# Sample transit heuristics (transparently shown to the user)
SAME_ZONE_TRAVEL_MINUTES = 15
DIFF_ZONE_TRAVEL_MINUTES = 25
SAME_ZONE_VEHICLE_COST_INR = 40
DIFF_ZONE_VEHICLE_COST_INR = 90
VEHICLE_CAPACITY = 3  # Typical auto-rickshaw capacity for sample estimation


def parse_hhmm(hhmm: str) -> int:
    """Convert 'HH:MM' into minutes since midnight."""
    parts = hhmm.strip().split(":")
    if len(parts) != 2:
        return 10 * 60
    h = max(0, min(23, int(parts[0])))
    m = max(0, min(59, int(parts[1])))
    return h * 60 + m


def format_hhmm(total_minutes: int) -> str:
    """Convert minutes since midnight (wrapping at 24h) into 'HH:MM'."""
    wrapped = total_minutes % (24 * 60)
    return f"{wrapped // 60:02d}:{wrapped % 60:02d}"


def estimate_activity_cost(activity: Activity, group_size: int) -> dict[str, int]:
    """Exact integer INR cost for one activity for the given group size."""
    safe_group = max(1, int(group_size))
    group_fee = int(activity.estimated_group_fee_inr or 0)
    pp_base = int(activity.estimated_cost_per_person_inr or 0)
    group_total = pp_base * safe_group + group_fee
    per_person_total = math.ceil(group_total / safe_group)
    return {
        "per_person_inr": per_person_total,
        "group_inr": group_total,
        "base_per_person_inr": pp_base,
        "group_fee_inr": group_fee,
    }


def estimate_transit(prev_activity: Activity | None, curr_activity: Activity, group_size: int, pace: str = "balanced") -> dict[str, int]:
    """Estimate travel buffer minutes and group fare between consecutive activities."""
    if prev_activity is None:
        return {"travel_minutes": 0, "travel_cost_group_inr": 0, "same_zone": True}

    same_zone = prev_activity.transit_hub_zone == curr_activity.transit_hub_zone
    base_minutes = SAME_ZONE_TRAVEL_MINUTES if same_zone else DIFF_ZONE_TRAVEL_MINUTES
    if pace == "relaxed":
        base_minutes += 5
    elif pace == "packed":
        base_minutes = max(10, base_minutes - 5)

    vehicles = max(1, math.ceil(max(1, group_size) / VEHICLE_CAPACITY))
    base_fare = SAME_ZONE_VEHICLE_COST_INR if same_zone else DIFF_ZONE_VEHICLE_COST_INR
    return {
        "travel_minutes": base_minutes,
        "travel_cost_group_inr": base_fare * vehicles,
        "same_zone": same_zone,
    }


@dataclass
class ComputedSlot:
    position: int
    activity: Activity
    start_time: str
    end_time: str
    duration_minutes: int
    travel_minutes_from_prev: int
    travel_cost_group_inr: int
    activity_cost_per_person_inr: int
    activity_cost_group_inr: int


@dataclass
class ComputedSchedule:
    slots: list[ComputedSlot]
    total_activity_cost_group_inr: int
    total_transit_cost_group_inr: int
    total_group_cost_inr: int
    per_person_cost_inr: int
    remaining_budget_inr: int
    total_minutes: int
    available_minutes: int
    start_time_hhmm: str
    end_time_hhmm: str
    validation: dict


def compute_budget_breakdown(
    activities: Iterable[Activity],
    group_size: int,
    budget_total_inr: int,
    pace: str = "balanced",
) -> dict:
    """Tool-friendly pure Python budget calculator."""
    safe_group = max(1, int(group_size))
    activity_list = list(activities)
    activity_cost_total = 0
    transit_cost_total = 0
    items_breakdown = []
    prev: Activity | None = None

    for act in activity_list:
        cost = estimate_activity_cost(act, safe_group)
        transit = estimate_transit(prev, act, safe_group, pace=pace)
        activity_cost_total += cost["group_inr"]
        transit_cost_total += transit["travel_cost_group_inr"]
        items_breakdown.append(
            {
                "activity_id": act.id,
                "name": act.name,
                "activity_cost_per_person_inr": cost["per_person_inr"],
                "activity_cost_group_inr": cost["group_inr"],
                "travel_cost_group_inr": transit["travel_cost_group_inr"],
                "line_total_group_inr": cost["group_inr"] + transit["travel_cost_group_inr"],
            }
        )
        prev = act

    grand_total = activity_cost_total + transit_cost_total
    per_person = math.ceil(grand_total / safe_group)
    remaining = int(budget_total_inr) - grand_total
    return {
        "group_size": safe_group,
        "budget_total_inr": int(budget_total_inr),
        "activity_cost_group_inr": activity_cost_total,
        "transit_buffer_inr": transit_cost_total,
        "total_group_cost_inr": grand_total,
        "per_person_cost_inr": per_person,
        "remaining_budget_inr": remaining,
        "within_budget": remaining >= 0,
        "items": items_breakdown,
        "note": "Computed strictly in Python using sample estimated prices and transit heuristics.",
    }


def build_timed_schedule(
    activities: list[Activity],
    group_size: int,
    budget_total_inr: int,
    duration_hours: float,
    start_time_hhmm: str = "10:00",
    pace: str = "balanced",
    rainy_day_mode: bool = False,
    duration_overrides: dict[str, int] | None = None,
) -> ComputedSchedule:
    """Build exact non-overlapping clock-time slots and totals in Python."""
    safe_group = max(1, int(group_size))
    available_minutes = int(round(max(1.0, float(duration_hours)) * 60))
    cursor = parse_hhmm(start_time_hhmm)
    start_cursor = cursor

    slots: list[ComputedSlot] = []
    total_activity_cost = 0
    total_transit_cost = 0
    prev: Activity | None = None
    overrides = duration_overrides or {}

    for idx, act in enumerate(activities):
        transit = estimate_transit(prev, act, safe_group, pace=pace)
        travel_min = transit["travel_minutes"]
        cursor += travel_min
        dur = int(overrides.get(act.id, act.duration_minutes))
        dur = max(15, min(360, dur))
        slot_start = cursor
        slot_end = slot_start + dur
        cursor = slot_end

        cost = estimate_activity_cost(act, safe_group)
        total_activity_cost += cost["group_inr"]
        total_transit_cost += transit["travel_cost_group_inr"]

        slots.append(
            ComputedSlot(
                position=idx,
                activity=act,
                start_time=format_hhmm(slot_start),
                end_time=format_hhmm(slot_end),
                duration_minutes=dur,
                travel_minutes_from_prev=travel_min,
                travel_cost_group_inr=transit["travel_cost_group_inr"],
                activity_cost_per_person_inr=cost["per_person_inr"],
                activity_cost_group_inr=cost["group_inr"],
            )
        )
        prev = act

    total_minutes = cursor - start_cursor
    grand_total = total_activity_cost + total_transit_cost
    per_person = math.ceil(grand_total / safe_group)
    remaining = int(budget_total_inr) - grand_total
    end_hhmm = format_hhmm(cursor)

    validation = validate_schedule(
        slots=slots,
        total_group_cost_inr=grand_total,
        budget_total_inr=int(budget_total_inr),
        total_minutes=total_minutes,
        available_minutes=available_minutes,
        group_size=safe_group,
        rainy_day_mode=rainy_day_mode,
    )

    return ComputedSchedule(
        slots=slots,
        total_activity_cost_group_inr=total_activity_cost,
        total_transit_cost_group_inr=total_transit_cost,
        total_group_cost_inr=grand_total,
        per_person_cost_inr=per_person,
        remaining_budget_inr=remaining,
        total_minutes=total_minutes,
        available_minutes=available_minutes,
        start_time_hhmm=format_hhmm(start_cursor),
        end_time_hhmm=end_hhmm,
        validation=validation,
    )


def validate_schedule(
    slots: list[ComputedSlot],
    total_group_cost_inr: int,
    budget_total_inr: int,
    total_minutes: int,
    available_minutes: int,
    group_size: int,
    rainy_day_mode: bool = False,
) -> dict:
    """Validate budget, time fit, duplicates, group bounds, and rainy-day safety."""
    checks: list[dict] = []
    warnings: list[str] = []

    within_budget = total_group_cost_inr <= budget_total_inr
    budget_diff = budget_total_inr - total_group_cost_inr
    checks.append(
        {
            "name": "Budget Check",
            "passed": within_budget,
            "detail": (
                f"₹{total_group_cost_inr} fits within ₹{budget_total_inr} (₹{budget_diff} buffer left)."
                if within_budget
                else f"Over budget by ₹{abs(budget_diff)} (₹{total_group_cost_inr} vs ₹{budget_total_inr})."
            ),
        }
    )
    if not within_budget:
        warnings.append(f"Over budget by ₹{abs(budget_diff)}. Try the 'cheaper' chat command.")

    within_time = total_minutes <= available_minutes
    time_diff = available_minutes - total_minutes
    checks.append(
        {
            "name": "Time Window Check",
            "passed": within_time,
            "detail": (
                f"{total_minutes} min fits in {available_minutes} min ({time_diff} min spare)."
                if within_time
                else f"Exceeds available window by {abs(time_diff)} min."
            ),
        }
    )
    if not within_time:
        warnings.append(f"Schedule runs {abs(time_diff)} min over your time limit. Try 'shorter'.")

    seen_ids: set[str] = set()
    duplicates = []
    for s in slots:
        if s.activity.id in seen_ids:
            duplicates.append(s.activity.name)
        seen_ids.add(s.activity.id)
    checks.append(
        {
            "name": "No Duplicate Stops",
            "passed": len(duplicates) == 0,
            "detail": "All stops are unique." if not duplicates else f"Duplicates: {', '.join(duplicates)}",
        }
    )

    group_issues = [
        s.activity.name
        for s in slots
        if not (s.activity.group_min <= group_size <= s.activity.group_max)
    ]
    checks.append(
        {
            "name": "Group Size Fit",
            "passed": len(group_issues) == 0,
            "detail": (
                f"All stops support a group of {group_size}."
                if not group_issues
                else f"Check group size for: {', '.join(group_issues)}"
            ),
        }
    )

    if rainy_day_mode:
        outdoor = [s.activity.name for s in slots if not s.activity.rainy_day_friendly]
        checks.append(
            {
                "name": "Rainy-Day Safety",
                "passed": len(outdoor) == 0,
                "detail": (
                    "Every stop is indoor / rain-friendly."
                    if not outdoor
                    else f"Outdoor stops present: {', '.join(outdoor)}"
                ),
            }
        )
        if outdoor:
            warnings.append("Some stops are outdoor; use 'rainy-day' chat command to swap them.")
    else:
        checks.append(
            {
                "name": "No Time Overlaps",
                "passed": True,
                "detail": "Start/end clock times were computed sequentially in Python with travel buffers.",
            }
        )

    non_empty = len(slots) > 0
    checks.append(
        {
            "name": "Has Activities",
            "passed": non_empty,
            "detail": f"{len(slots)} activity stop(s) scheduled." if non_empty else "No activities scheduled.",
        }
    )

    all_passed = all(c["passed"] for c in checks)
    return {
        "valid": all_passed,
        "checks": checks,
        "warnings": warnings,
        "computed_by": "python_arithmetic_engine",
    }
