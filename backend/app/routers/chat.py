"""Chat modification endpoints for an itinerary."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ChatMessage, Plan, User
from app.schemas import ChatMessageOut, ChatSendRequest, ChatSendResponse
from app.security import get_optional_user
from app.services.chat_service import handle_chat_message
from app.services.planner_service import serialize_plan

router = APIRouter(prefix="/api/chat", tags=["chat"])


def _check_plan(db: Session, plan_id: str, user: User | None) -> Plan:
    plan = db.get(Plan, plan_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="Plan not found.")
    if plan.user_id is not None and (user is None or plan.user_id != user.id):
        raise HTTPException(status_code=403, detail="You do not have access to this plan.")
    return plan


def _msg_out(m: ChatMessage) -> ChatMessageOut:
    return ChatMessageOut(
        id=m.id,
        plan_id=m.plan_id,
        role=m.role,
        command_detected=m.command_detected,
        content=m.content,
        tool_trace=m.tool_trace_json or [],
        rag_sources=m.rag_sources_json or [],
        generation_mode=m.generation_mode,
        created_at=m.created_at,
    )


@router.get("/{plan_id}/messages", response_model=list[ChatMessageOut])
def get_messages(
    plan_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _check_plan(db, plan_id, current_user)
    return [_msg_out(m) for m in plan.messages]


@router.post("/{plan_id}/message", response_model=ChatSendResponse)
def send_message(
    plan_id: str,
    payload: ChatSendRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    plan = _check_plan(db, plan_id, current_user)
    user_msg, assistant_msg, cmd = handle_chat_message(
        db=db,
        plan=plan,
        user_text=payload.message,
        command_hint=payload.command_hint,
        user=current_user,
    )
    return ChatSendResponse(
        user_message=_msg_out(user_msg),
        assistant_message=_msg_out(assistant_msg),
        updated_plan=serialize_plan(plan),
        command_executed=cmd,
    )
