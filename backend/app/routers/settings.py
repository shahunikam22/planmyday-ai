"""User preferences, dashboard stats, and system settings endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Activity, GenAILog, Plan, User
from app.schemas import SUPPORTED_CITIES, UserPreferencesUpdate, UserResponse
from app.security import get_current_user, get_optional_user

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.put("/preferences", response_model=UserResponse)
def update_preferences(
    payload: UserPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.full_name is not None:
        current_user.full_name = payload.full_name.strip()
    if payload.default_city is not None and payload.default_city in SUPPORTED_CITIES:
        current_user.default_city = payload.default_city
    if payload.default_budget_inr is not None:
        current_user.default_budget_inr = payload.default_budget_inr
    if payload.default_group_size is not None:
        current_user.default_group_size = payload.default_group_size
    if payload.default_duration_hours is not None:
        current_user.default_duration_hours = payload.default_duration_hours
    if payload.preferred_pace is not None:
        current_user.preferred_pace = payload.preferred_pace
    if payload.preferred_interests is not None:
        current_user.preferred_interests = payload.preferred_interests
    if payload.theme is not None:
        current_user.theme = payload.theme
    db.commit()
    db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.get("/dashboard-stats")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan_q = db.query(Plan)
    if current_user is not None:
        plan_q = plan_q.filter((Plan.user_id == current_user.id) | (Plan.user_id.is_(None)))
    else:
        plan_q = plan_q.filter(Plan.user_id.is_(None))
    plans = plan_q.all()
    saved_count = sum(1 for p in plans if p.is_saved)
    shared_count = sum(1 for p in plans if p.share_token)
    total_budget = sum(p.computed_group_cost_inr for p in plans)
    return {
        "total_plans": len(plans),
        "saved_plans": saved_count,
        "shared_plans": shared_count,
        "total_sample_activities": db.query(Activity).count(),
        "total_budget_planned_inr": total_budget,
        "genai_runs_logged": db.query(GenAILog).count(),
    }
