"""Plan generation, CRUD, save, edit, delete, and share endpoints."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Activity, Plan, User
from app.schemas import PlanGenerateRequest, PlanOut, PlanSummaryOut, PlanUpdateRequest
from app.security import get_optional_user
from app.services.planner_service import (
    generate_plan,
    persist_schedule_items,
    serialize_plan,
    serialize_plan_summary,
)

router = APIRouter(prefix="/api/plans", tags=["plans"])


def _get_plan_or_404(db: Session, plan_id: str, user: User | None) -> Plan:
    plan = db.get(Plan, plan_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found.")
    # Allow accessing own plans or anonymous workshop session plans (user_id is None)
    if plan.user_id is not None and (user is None or plan.user_id != user.id):
        raise HTTPException(status_code=403, detail="You do not have access to this plan.")
    return plan


@router.post("/generate", response_model=PlanOut, status_code=status.HTTP_201_CREATED)
def create_generated_plan(
    payload: PlanGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = generate_plan(db=db, req=payload, user=current_user)
    return serialize_plan(plan)


@router.get("", response_model=list[PlanSummaryOut])
def list_plans(
    saved_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    query = db.query(Plan)
    if current_user is not None:
        query = query.filter((Plan.user_id == current_user.id) | (Plan.user_id.is_(None)))
    else:
        query = query.filter(Plan.user_id.is_(None))
    if saved_only:
        query = query.filter(Plan.is_saved.is_(True))
    plans = query.order_by(Plan.updated_at.desc()).limit(50).all()
    return [serialize_plan_summary(p) for p in plans]


@router.get("/shared/{share_token}", response_model=PlanOut)
def get_shared_plan(share_token: str, db: Session = Depends(get_db)):
    plan = db.query(Plan).filter(Plan.share_token == share_token).first()
    if plan is None:
        raise HTTPException(status_code=404, detail="Shared plan link not found or revoked.")
    return serialize_plan(plan)


@router.get("/{plan_id}", response_model=PlanOut)
def get_plan(
    plan_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _get_plan_or_404(db, plan_id, current_user)
    return serialize_plan(plan)


@router.put("/{plan_id}", response_model=PlanOut)
def update_plan(
    plan_id: str,
    payload: PlanUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _get_plan_or_404(db, plan_id, current_user)
    recompute = False

    if payload.title is not None:
        plan.title = payload.title.strip()
    if payload.summary is not None:
        plan.summary = payload.summary.strip()
    if payload.start_time_hhmm is not None:
        plan.start_time_hhmm = payload.start_time_hhmm
        recompute = True
    if payload.budget_total_inr is not None:
        plan.budget_total_inr = payload.budget_total_inr
        recompute = True
    if payload.group_size is not None:
        plan.group_size = payload.group_size
        recompute = True
    if payload.duration_hours is not None:
        plan.duration_hours = payload.duration_hours
        recompute = True
    if payload.rainy_day_mode is not None:
        plan.rainy_day_mode = payload.rainy_day_mode
        recompute = True
    if payload.is_saved is not None:
        plan.is_saved = payload.is_saved
        if current_user is not None and plan.user_id is None:
            plan.user_id = current_user.id

    existing_reasons = {it.activity_id: it.reason for it in plan.items}
    existing_alts = {it.activity_id: it.alternatives_json or [] for it in plan.items}
    existing_notes = {it.activity_id: it.custom_note or "" for it in plan.items}
    duration_overrides: dict[str, int] = {}

    if payload.items is not None:
        acts: list[Activity] = []
        for op in payload.items:
            act = db.get(Activity, op.activity_id)
            if act is None:
                raise HTTPException(status_code=400, detail=f"Unknown activity_id: {op.activity_id}")
            acts.append(act)
            existing_notes[act.id] = op.custom_note or ""
            if op.duration_minutes is not None:
                duration_overrides[act.id] = op.duration_minutes
        recompute = True
    else:
        acts = [it.activity for it in sorted(plan.items, key=lambda x: x.position)]

    if recompute:
        persist_schedule_items(
            db=db,
            plan=plan,
            activities=acts,
            reasons_map=existing_reasons,
            alts_map=existing_alts,
            notes_map=existing_notes,
            duration_overrides=duration_overrides,
        )

    db.commit()
    db.refresh(plan)
    return serialize_plan(plan)


@router.post("/{plan_id}/save", response_model=PlanOut)
def toggle_save_plan(
    plan_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _get_plan_or_404(db, plan_id, current_user)
    plan.is_saved = not plan.is_saved
    if current_user is not None and plan.user_id is None:
        plan.user_id = current_user.id
    db.commit()
    db.refresh(plan)
    return serialize_plan(plan)


@router.post("/{plan_id}/share")
def create_share_link(
    plan_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _get_plan_or_404(db, plan_id, current_user)
    if not plan.share_token:
        plan.share_token = secrets.token_urlsafe(12)
        db.commit()
        db.refresh(plan)
    return {
        "plan_id": plan.id,
        "share_token": plan.share_token,
        "share_path": f"/share/{plan.share_token}",
    }


@router.delete("/{plan_id}")
def delete_plan(
    plan_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _get_plan_or_404(db, plan_id, current_user)
    db.delete(plan)
    db.commit()
    return {"deleted": True, "plan_id": plan_id}
