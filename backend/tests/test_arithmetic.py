"""Tests for the pure-Python budget & schedule arithmetic engine."""

from app.models import Activity
from app.services.arithmetic import (
    build_timed_schedule,
    compute_budget_breakdown,
    estimate_activity_cost,
    format_hhmm,
    parse_hhmm,
)


def _act(
    id_: str,
    cost_pp: int,
    dur: int,
    zone: str = "old_city",
    rainy: bool = True,
    group_min: int = 1,
    group_max: int = 12,
    group_fee: int = 0,
) -> Activity:
    return Activity(
        id=id_,
        slug=id_,
        name=id_,
        city="Pune",
        area="Area",
        category="heritage",
        description="desc",
        highlights=[],
        tags=[],
        estimated_cost_per_person_inr=cost_pp,
        estimated_group_fee_inr=group_fee,
        duration_minutes=dur,
        best_time_of_day="any",
        is_indoor=rainy,
        rainy_day_friendly=rainy,
        energy_level="relaxed",
        group_min=group_min,
        group_max=group_max,
        transit_hub_zone=zone,
    )


def test_hhmm_roundtrip():
    assert parse_hhmm("09:30") == 570
    assert format_hhmm(570) == "09:30"
    assert format_hhmm(24 * 60 + 45) == "00:45"


def test_estimate_cost_with_group_fee():
    a = _act("a1", cost_pp=100, dur=60, group_fee=80)
    res = estimate_activity_cost(a, group_size=4)
    assert res["group_inr"] == 480
    assert res["per_person_inr"] == 120


def test_schedule_arithmetic_and_zone_buffers():
    a1 = _act("a1", cost_pp=25, dur=60, zone="old_city", rainy=True)
    a2 = _act("a2", cost_pp=90, dur=45, zone="old_city", rainy=True)
    a3 = _act("a3", cost_pp=0, dur=60, zone="deccan", rainy=False)

    sched = build_timed_schedule(
        activities=[a1, a2, a3],
        group_size=4,
        budget_total_inr=1000,
        duration_hours=5.0,
        start_time_hhmm="10:00",
        pace="balanced",
        rainy_day_mode=False,
    )
    # Slot 0: 10:00-11:00 (0 travel)
    assert sched.slots[0].start_time == "10:00"
    assert sched.slots[0].end_time == "11:00"
    # Slot 1: same zone -> 15 min buffer -> 11:15-12:00
    assert sched.slots[1].travel_minutes_from_prev == 15
    assert sched.slots[1].start_time == "11:15"
    assert sched.slots[1].end_time == "12:00"
    # Slot 2: diff zone -> 25 min buffer -> 12:25-13:25
    assert sched.slots[2].travel_minutes_from_prev == 25
    assert sched.slots[2].start_time == "12:25"
    assert sched.slots[2].end_time == "13:25"
    # Cost: (25+90+0)*4 = 460; transit for 4 people = 2 vehicles * (40 + 90) = 260
    assert sched.total_activity_cost_group_inr == 460
    assert sched.total_transit_cost_group_inr == 260
    assert sched.total_group_cost_inr == 720
    assert sched.per_person_cost_inr == 180
    assert sched.remaining_budget_inr == 280
    assert sched.total_minutes == 205
    assert sched.validation["valid"] is True


def test_rainy_day_validation_flags_outdoor():
    outdoor = _act("out", cost_pp=0, dur=60, rainy=False)
    sched = build_timed_schedule(
        activities=[outdoor],
        group_size=4,
        budget_total_inr=500,
        duration_hours=3.0,
        rainy_day_mode=True,
    )
    assert sched.validation["valid"] is False
    assert any(not c["passed"] and c["name"] == "Rainy-Day Safety" for c in sched.validation["checks"])


def test_budget_breakdown_tool():
    a1 = _act("a1", cost_pp=200, dur=60, zone="east")
    a2 = _act("a2", cost_pp=150, dur=60, zone="east")
    bd = compute_budget_breakdown([a1, a2], group_size=4, budget_total_inr=1000)
    assert bd["within_budget"] is False
    assert bd["total_group_cost_inr"] == (350 * 4) + (40 * 2)
    assert bd["remaining_budget_inr"] == 1000 - bd["total_group_cost_inr"]
