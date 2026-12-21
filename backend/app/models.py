from datetime import datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import LargeBinary, JSON, Boolean, CheckConstraint, DateTime, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


def new_id() -> str:
    return str(uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), index=True)
    phone_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    staff_totp: Mapped[str | None] = mapped_column(Text)
    staff_step: Mapped[int | None] = mapped_column(Integer)
    recovery_hashes: Mapped[list | None] = mapped_column(JSON)
    identity_cipher: Mapped[str | None] = mapped_column(Text)
    identity_hash: Mapped[str | None] = mapped_column(String(64), index=True, unique=True)
    pseudonym: Mapped[str | None] = mapped_column(String(36), index=True, unique=True, default=new_id)
    handle: Mapped[str | None] = mapped_column(String(24), index=True, unique=True)
    handle_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    district_id: Mapped[str | None] = mapped_column(String(60))
    language: Mapped[str | None] = mapped_column(String(2), default="bn")
    show_district: Mapped[bool | None] = mapped_column(Boolean, default=False)
    show_role: Mapped[bool | None] = mapped_column(Boolean, default=False)
    verified_replies: Mapped[bool | None] = mapped_column(Boolean, default=True)
    avatar: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    buyer_status: Mapped[str | None] = mapped_column(String(20))
    first_reviewer: Mapped[str | None] = mapped_column(String(36))
    appealed: Mapped[bool | None] = mapped_column(Boolean, default=False)
    delete_after: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    token_version: Mapped[int] = mapped_column(default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"
    __table_args__ = (CheckConstraint(
        "key IN ('VOICE_SERVER_STT','SMS_ENABLED','COMMUNITY_ENABLED','BUYER_APPROVAL_REQUIRED')",
        name="ck_flag_allowlist"),)

    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow,
                                                onupdate=datetime.utcnow)


class IdempotencyRecord(Base):
    __tablename__ = "idempotency_records"

    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"), primary_key=True)
    key: Mapped[str] = mapped_column(String(36), primary_key=True)
    digest: Mapped[str] = mapped_column(String(64))
    status: Mapped[int | None] = mapped_column(Integer)
    response: Mapped[dict | None] = mapped_column(JSON)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Outbox(Base):
    __tablename__ = "outbox"
    __table_args__ = (
        Index("ix_outbox_due", "status", "next_attempt_at"),
        CheckConstraint("status IN ('pending','processing','retry_wait','sent','dead')", name="ck_outbox_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    topic: Mapped[str] = mapped_column(String(80))
    dedupe_key: Mapped[str] = mapped_column(String(160), unique=True)
    payload: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(16), default="pending")
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductionCost(Base):
    __tablename__ = "production_costs"
    __table_args__ = (
        CheckConstraint("cost_per_kg > 0", name="ck_production_cost_positive"),
        CheckConstraint("margin_rate >= 0 AND margin_rate <= 1", name="ck_margin_rate_range"),
        CheckConstraint("range_rate >= 0 AND range_rate <= 1", name="ck_range_rate_range"),
        UniqueConstraint("crop", "district", "upazila", name="uq_production_cost_location_crop"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    crop: Mapped[str] = mapped_column(String(80), index=True)
    district: Mapped[str] = mapped_column(String(80), index=True)
    upazila: Mapped[str] = mapped_column(String(80), index=True)
    cost_per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    margin_rate: Mapped[Decimal] = mapped_column(Numeric(6, 4))
    range_rate: Mapped[Decimal] = mapped_column(Numeric(6, 4))
    source_label: Mapped[str] = mapped_column(String(160))
    simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class MarketObservation(Base):
    __tablename__ = "market_observations"
    __table_args__ = (CheckConstraint("price_per_kg > 0", name="ck_market_price_positive"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    crop: Mapped[str] = mapped_column(String(80), index=True)
    district: Mapped[str] = mapped_column(String(80), index=True)
    upazila: Mapped[str] = mapped_column(String(80), index=True)
    market: Mapped[str] = mapped_column(String(120))
    price_per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    source_label: Mapped[str] = mapped_column(String(160))
    simulated: Mapped[bool] = mapped_column(Boolean, default=False)
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, index=True)


class SaleTransaction(Base):
    __tablename__ = "sales_transactions"
    __table_args__ = (
        CheckConstraint("quantity_kg > 0", name="ck_transaction_quantity_positive"),
        CheckConstraint("price_per_kg > 0", name="ck_transaction_price_positive"),
        Index("ix_transaction_farmer_created", "farmer_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    farmer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    crop: Mapped[str] = mapped_column(String(80))
    quantity_kg: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    price_per_kg: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    district: Mapped[str] = mapped_column(String(80))
    upazila: Mapped[str] = mapped_column(String(80))
    sale_date: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class InventoryLot(Base):
    __tablename__ = "inventory_lots"
    __table_args__ = (
        CheckConstraint("original_quantity_kg > 0", name="ck_lot_original_positive"),
        CheckConstraint("remaining_quantity_kg >= 0", name="ck_lot_remaining_nonnegative"),
        CheckConstraint("remaining_quantity_kg <= original_quantity_kg", name="ck_lot_remaining_max"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("sales_transactions.id"), unique=True)
    buyer_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    crop: Mapped[str] = mapped_column(String(80))
    original_quantity_kg: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    remaining_quantity_kg: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    purpose: Mapped[str | None] = mapped_column(String(40), nullable=True)
    storage_location: Mapped[str | None] = mapped_column(String(160), nullable=True)
    expected_release_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class StockMovement(Base):
    __tablename__ = "stock_movements"
    __table_args__ = (
        CheckConstraint("quantity_kg > 0", name="ck_movement_quantity_positive"),
        Index("ix_movement_lot_created", "lot_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    lot_id: Mapped[str] = mapped_column(ForeignKey("inventory_lots.id"), index=True)
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    movement_type: Mapped[str] = mapped_column(String(20))
    quantity_kg: Mapped[Decimal] = mapped_column(Numeric(12, 3))
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_entity_time", "entity_type", "entity_id", "occurred_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    entity_type: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[str] = mapped_column(String(36))
    actor_pseudonym: Mapped[str | None] = mapped_column(String(36))
    actor_role: Mapped[str | None] = mapped_column(String(20))
    actor_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    event_type: Mapped[str] = mapped_column(String(80))
    occurred_at: Mapped[str] = mapped_column(String(40))
    payload_json: Mapped[str] = mapped_column(Text)
    previous_hash: Mapped[str] = mapped_column(String(64), default="")
    event_hash: Mapped[str] = mapped_column(String(64), unique=True)


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    title: Mapped[str] = mapped_column(String(160))
    message: Mapped[str] = mapped_column(Text)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
    webhook_attempts: Mapped[int] = mapped_column(default=0)
    webhook_last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    webhook_delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    webhook_last_error: Mapped[str | None] = mapped_column(String(240), nullable=True)


class ModerationCase(Base):
    __tablename__ = "moderation_cases"
    __table_args__ = (Index("ix_case_status_created", "status", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    transaction_id: Mapped[str] = mapped_column(ForeignKey("sales_transactions.id"), unique=True, index=True)
    opened_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(160))
    summary: Mapped[str] = mapped_column(Text)
    source: Mapped[str] = mapped_column(String(20), default="dispute")
    status: Mapped[str] = mapped_column(String(24), default="open", index=True)
    decision: Mapped[str | None] = mapped_column(String(32), nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class CaseEvidence(Base):
    __tablename__ = "case_evidence"
    __table_args__ = (Index("ix_case_evidence_case_created", "case_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(ForeignKey("moderation_cases.id"), index=True)
    submitted_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    evidence_type: Mapped[str] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class CaseEvidenceFile(Base):
    __tablename__ = "case_evidence_files"
    __table_args__ = (Index("ix_case_evidence_file_evidence", "evidence_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    evidence_id: Mapped[str] = mapped_column(ForeignKey("case_evidence.id", ondelete="CASCADE"), unique=True)
    object_key: Mapped[str] = mapped_column(String(512), unique=True)
    original_filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class CaseAppeal(Base):
    __tablename__ = "case_appeals"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    case_id: Mapped[str] = mapped_column(ForeignKey("moderation_cases.id"), unique=True, index=True)
    appellant_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(24), default="pending", index=True)
    decision_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class LoginAttempt(Base):
    __tablename__ = "login_attempts"
    __table_args__ = (Index("ix_login_attempt_bucket_time", "bucket_hash", "attempted_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    bucket_hash: Mapped[str] = mapped_column(String(64))
    attempted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow, index=True)


class PasswordResetChallenge(Base):
    __tablename__ = "password_reset_challenges"
    __table_args__ = (Index("ix_password_reset_phone_created", "phone_hash", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    phone_hash: Mapped[str] = mapped_column(String(64), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class PhoneVerificationChallenge(Base):
    __tablename__ = "phone_verification_challenges"
    __table_args__ = (Index("ix_phone_verify_user_created", "user_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    phone_hash: Mapped[str] = mapped_column(String(64), index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class RefreshSession(Base):
    __tablename__ = "refresh_sessions"
    __table_args__ = (Index("ix_refresh_session_user_expiry", "user_id", "expires_at"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    device: Mapped[str | None] = mapped_column(String(32))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    family_id: Mapped[str] = mapped_column(String(36), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    family_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)


class KnowledgeDocument(Base):
    __tablename__ = "knowledge_documents"
    __table_args__ = (Index("ix_knowledge_public_verified", "is_public", "is_verified"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    title: Mapped[str] = mapped_column(String(240))
    language: Mapped[str] = mapped_column(String(8), default="bn")
    content: Mapped[str] = mapped_column(Text)
    content_sha256: Mapped[str] = mapped_column(String(64))
    source_label: Mapped[str] = mapped_column(String(240))
    source_uri: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    verified_by: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=datetime.utcnow)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class CommunityEntry(Base):
    __tablename__ = "community_entries"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    author: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    post: Mapped[str | None] = mapped_column(ForeignKey("community_entries.id"),index=True)
    parent: Mapped[str | None] = mapped_column(String(36))
    title: Mapped[str] = mapped_column(String(140), default="")
    body: Mapped[str] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(24),default="")
    district: Mapped[str | None] = mapped_column(String(60))
    chip: Mapped[dict | None] = mapped_column(JSON)
    state: Mapped[str] = mapped_column(String(24),index=True)
    reason: Mapped[str] = mapped_column(String(80),default="")
    appealed: Mapped[bool] = mapped_column(Boolean,default=False)
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True),default=datetime.utcnow,index=True)


class CommunityPhoto(Base):
    __tablename__ = "community_photos"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    owner: Mapped[str] = mapped_column(ForeignKey("users.id"), index=True)
    post: Mapped[str | None] = mapped_column(ForeignKey("community_entries.id"),index=True)
    content: Mapped[bytes] = mapped_column(LargeBinary,deferred=True)
    thumb: Mapped[bytes] = mapped_column(LargeBinary,deferred=True)
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True),default=datetime.utcnow)


class CommunityAction(Base):
    __tablename__ = "community_actions"
    entry: Mapped[str] = mapped_column(ForeignKey("community_entries.id"),primary_key=True)
    actor: Mapped[str] = mapped_column(ForeignKey("users.id"),primary_key=True)
    kind: Mapped[str] = mapped_column(String(20),primary_key=True)
    reason: Mapped[str] = mapped_column(String(40),default="")
    active: Mapped[bool] = mapped_column(Boolean,default=True)
    created: Mapped[datetime] = mapped_column(DateTime(timezone=True),default=datetime.utcnow)
