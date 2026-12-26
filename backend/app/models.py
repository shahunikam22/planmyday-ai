"""PostgreSQL-compatible SQLAlchemy 2.x ORM models for PlanMyDay AI."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Default user preferences (used by agent tool `get_user_preferences`)
    default_city: Mapped[str] = mapped_column(String(80), default="Pune", nullable=False)
    default_budget_inr: Mapped[int] = mapped_column(Integer, default=1000, nullable=False)
    default_group_size: Mapped[int] = mapped_column(Integer, default=4, nullable=False)
    default_duration_hours: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    preferred_pace: Mapped[str] = mapped_column(String(32), default="balanced", nullable=False)
    preferred_interests: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    theme: Mapped[str] = mapped_column(String(16), default="light", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    plans: Mapped[list[Plan]] = relationship("Plan", back_populates="user", cascade="all, delete-orphan")


class RevokedToken(Base):
    """Stores logged-out JWT IDs (jti) so logout invalidates tokens server-side."""

    __tablename__ = "revoked_tokens"

    jti: Mapped[str] = mapped_column(String(64), primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class Activity(Base):
    """Curated sample activity catalog — explicitly marked as sample data with estimated prices."""

    __tablename__ = "activities"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    slug: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    city: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    area: Mapped[str] = mapped_column(String(120), nullable=False)
    category: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    highlights: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    tags: Mapped[list] = mapped_column(JSON, default=list, nullable=False)

    # All monetary & timing fields are sample estimates for Python arithmetic
    estimated_cost_per_person_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    estimated_group_fee_inr: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    best_time_of_day: Mapped[str] = mapped_column(String(40), default="any", nullable=False)
    suggested_window_note: Mapped[str] = mapped_column(
        String(120), default="Sample window — verify hours before visiting", nullable=False
    )

    is_indoor: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    rainy_day_friendly: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    energy_level: Mapped[str] = mapped_column(String(24), default="moderate", nullable=False)
    group_min: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    group_max: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    transit_hub_zone: Mapped[str] = mapped_column(String(40), default="central", nullable=False)

    # Transparency metadata — never fabricate live venues/prices/ratings/hours
    is_sample_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    price_source_label: Mapped[str] = mapped_column(
        String(80), default="Sample estimate (verify locally)", nullable=False
    )
    image_path: Mapped[str] = mapped_column(String(200), default="/images/city-pune.jpg", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class KnowledgeDoc(Base):
    """Curated planning guides & city tips indexed alongside activities for cited RAG."""

    __tablename__ = "knowledge_docs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    city: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    topic: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source_label: Mapped[str] = mapped_column(
        String(160), default="PlanMyDay Workshop Curated Guide (Sample)", nullable=False
    )
    is_sample_data: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Plan(Base):
    __tablename__ = "plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    user_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    original_prompt: Mapped[str] = mapped_column(Text, default="", nullable=False)

    city: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    budget_total_inr: Mapped[int] = mapped_column(Integer, nullable=False)
    group_size: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_hours: Mapped[float] = mapped_column(Float, nullable=False)
    start_time_hhmm: Mapped[str] = mapped_column(String(5), default="10:00", nullable=False)
    interests: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    pace: Mapped[str] = mapped_column(String(32), default="balanced", nullable=False)
    rainy_day_mode: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Pure-Python computed totals (never computed by LLM)
    computed_group_cost_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    computed_per_person_cost_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    computed_transit_buffer_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    computed_remaining_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    computed_total_minutes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    validation_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    weather_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    # GenAI transparency metadata
    generation_mode: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)
    model_used: Mapped[str] = mapped_column(String(120), default="demo-deterministic", nullable=False)
    intent_classification_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    rag_sources_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    agent_trace_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    structured_intent_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    prompt_template_used: Mapped[str] = mapped_column(Text, default="", nullable=False)

    is_saved: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    share_token: Mapped[str | None] = mapped_column(String(48), unique=True, nullable=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    user: Mapped[User | None] = relationship("User", back_populates="plans")
    items: Mapped[list[PlanItem]] = relationship(
        "PlanItem",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="PlanItem.position",
    )
    messages: Mapped[list[ChatMessage]] = relationship(
        "ChatMessage",
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="ChatMessage.created_at",
    )


class PlanItem(Base):
    __tablename__ = "plan_items"
    __table_args__ = (UniqueConstraint("plan_id", "position", name="uq_plan_item_position"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    plan_id: Mapped[str] = mapped_column(String(36), ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    activity_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("activities.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)

    # Pure-Python schedule arithmetic fields
    start_time: Mapped[str] = mapped_column(String(5), nullable=False)
    end_time: Mapped[str] = mapped_column(String(5), nullable=False)
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    travel_minutes_from_prev: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    travel_cost_group_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    activity_cost_per_person_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    activity_cost_group_inr: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    reason: Mapped[str] = mapped_column(Text, default="", nullable=False)
    alternatives_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    custom_note: Mapped[str] = mapped_column(Text, default="", nullable=False)

    plan: Mapped[Plan] = relationship("Plan", back_populates="items")
    activity: Mapped[Activity] = relationship("Activity")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    plan_id: Mapped[str] = mapped_column(String(36), ForeignKey("plans.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)  # "user" | "assistant"
    command_detected: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_trace_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    rag_sources_json: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    generation_mode: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    plan: Mapped[Plan] = relationship("Plan", back_populates="messages")


class GenAILog(Base):
    """Stores recent GenAI Lab & agent executions so students can inspect real runs."""

    __tablename__ = "genai_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    feature: Mapped[str] = mapped_column(String(60), index=True, nullable=False)
    mode: Mapped[str] = mapped_column(String(32), default="demo", nullable=False)
    model_name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    input_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    output_summary_json: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
