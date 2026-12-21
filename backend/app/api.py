from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import csv
import hashlib
import hmac
import io
import json
import re
import secrets

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, Request, UploadFile, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.config import settings
from app.demo_config import DEMO_ACCOUNTS, is_demo_account
from app.models import (
    CaseAppeal,
    CaseEvidence,
    CaseEvidenceFile,
    BulkImportPreview,
    InventoryLot,
    KnowledgeDocument,
    LoginAttempt,
    MarketObservation,
    ModerationCase,
    Notification,
    PasswordResetChallenge,
    PhoneVerificationChallenge,
    RefreshSession,
    RuntimeConfigRevision,
    ProductionCost,
    SaleTransaction,
    StockMovement,
    User,
    new_id,
)
from app.schemas import (
    AdminConfigUpdate,
    AppealCreate,
    AppealDecision,
    AuthResponse,
    BulkConfirmRequest,
    BuyerOption,
    CaseCreate,
    CaseDecision,
    ConfirmationRequest,
    DisputeRequest,
    DeclarationCreate,
    EvidenceCreate,
    KnowledgeDocumentCreate,
    LoginRequest,
    MarketObservationCreate,
    MarketObservationResponse,
    OnionTrendResponse,
    MovementCreate,
    PriceInputResponse,
    PriceInputUpsert,
    PriceRangeResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    PhoneVerificationConfirm,
    PhoneVerificationRequest,
    RegistrationPendingResponse,
    RefreshRequest,
    RegisterRequest,
    SaleCreate,
    SaleResponse,
    UserResponse,
)
from app.radar.config import SETTINGS as RADAR_SETTINGS
from app.radar.engine import ALERT_ENTITY, lot_alert, neutral_note, queue_flags, stored_alerts
from app.radar.prices import MARKET_PREFIX, fair_price, local_date, market_day, onion_trend
from app.radar.synthetic import FIXTURE_LOGIN_PREFIX
from app.security import create_access_token, current_user, hash_password, require_roles, verify_password
from app.services.audit import record_event, simulate_chain_tamper, verify_audit_log, verify_entity_chain
from app.services.evidence_storage import (
    EvidenceStorageUnavailable,
    create_evidence_download_url,
    delete_evidence_object,
    store_evidence_object,
)
from app.services.llm import generate_grounded_answer
from app.services.rag import retrieve_public_evidence
from app.services.sms import (
    SmsDeliveryUnavailable,
    deliver_password_reset_code,
    deliver_phone_verification_code,
)
from app.services.workflows import expire_pending_transactions


router = APIRouter()

PRICE_OUTLIER_LOW_RATIO = Decimal("0.5")
PRICE_OUTLIER_HIGH_RATIO = Decimal("2")
FARMER_VELOCITY_LIMIT = 5
REPEATED_TERMS_LIMIT = 3
PUBLIC_FARMER_QUANTITY_CAP_KG = Decimal("1000")


def _latest_config_value(db: Session, key: str, default):
    revision = db.scalar(
        select(RuntimeConfigRevision)
        .where(RuntimeConfigRevision.config_key == key)
        .order_by(RuntimeConfigRevision.version.desc())
        .limit(1)
    )
    return json.loads(revision.value_json) if revision else default


def _idempotency_hash(value: str) -> str:
    return hmac.new(settings.secret_key.encode(), value.encode(), hashlib.sha256).hexdigest()
MAX_CASE_EVIDENCE_BYTES = 4 * 1024 * 1024
REFRESH_TOKEN_TTL_DAYS = 30
REFRESH_FAMILY_TTL_DAYS = 90
_EVIDENCE_FILE_SIGNATURES = {
    "application/pdf": b"%PDF-",
    "image/jpeg": b"\xff\xd8\xff",
    "image/png": b"\x89PNG\r\n\x1a\n",
}


def _notify(db: Session, user_id: str, title: str, message: str, transaction_id: str | None = None) -> None:
    db.add(Notification(user_id=user_id, title=title, message=message, transaction_id=transaction_id))


def _verification_required(role: str) -> bool:
    return settings.app_env == "production" and not (
        settings.phone_as_login_id and role in {"farmer", "buyer"}
    )


def _login_bucket_hash(scope: str, value: str) -> str:
    return hmac.new(
        settings.secret_key.encode("utf-8"),
        f"login:{scope}:{value}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def _login_buckets(phone: str, client_ip: str) -> tuple[str, str]:
    normalized_phone = phone.strip().casefold()
    ip_hash = _login_bucket_hash("ip", client_ip)
    pair_hash = _login_bucket_hash("ip-phone", f"{client_ip}\0{normalized_phone}")
    return ip_hash, pair_hash


def _login_is_throttled(db: Session, buckets: tuple[str, str], now: datetime) -> bool:
    window_start = now - timedelta(minutes=15)
    counts = db.execute(
        select(LoginAttempt.bucket_hash, func.count(LoginAttempt.id))
        .where(LoginAttempt.bucket_hash.in_(buckets), LoginAttempt.attempted_at >= window_start)
        .group_by(LoginAttempt.bucket_hash)
    ).all()
    attempts = dict(counts)
    return attempts.get(buckets[0], 0) >= 120 or attempts.get(buckets[1], 0) >= 10


def _record_login_failure(db: Session, buckets: tuple[str, str], now: datetime) -> None:
    db.execute(delete(LoginAttempt).where(LoginAttempt.attempted_at < now - timedelta(days=1)))
    db.add_all(LoginAttempt(bucket_hash=bucket, attempted_at=now) for bucket in buckets)
    db.commit()


def _enforce_otp_request_limit(
    db: Session, *, phone: str, client_ip: str, scope: str, now: datetime,
) -> str:
    phone_hash = _login_bucket_hash(f"{scope}-phone", phone.strip().casefold())
    ip_hash = _login_bucket_hash(f"{scope}-ip", client_ip)
    buckets = (phone_hash, ip_hash)
    attempts = dict(db.execute(
        select(LoginAttempt.bucket_hash, func.count(LoginAttempt.id))
        .where(LoginAttempt.bucket_hash.in_(buckets),
               LoginAttempt.attempted_at >= now - timedelta(hours=1))
        .group_by(LoginAttempt.bucket_hash)
    ).all())
    if attempts.get(phone_hash, 0) >= 3 or attempts.get(ip_hash, 0) >= 20:
        raise HTTPException(status_code=429, detail="Verification requests are temporarily limited",
                            headers={"Retry-After": "3600"})
    db.add_all(LoginAttempt(bucket_hash=bucket, attempted_at=now) for bucket in buckets)
    db.commit()
    return phone_hash


def _issue_auth_response(
    db: Session, user: User, *, family_id: str | None = None,
    family_expires_at: datetime | None = None,
) -> AuthResponse:
    refresh_token = secrets.token_urlsafe(48)
    now = datetime.now(timezone.utc)
    family_id = family_id or new_id()
    family_expires_at = family_expires_at or now + timedelta(days=REFRESH_FAMILY_TTL_DAYS)
    if family_expires_at.tzinfo is None:
        family_expires_at = family_expires_at.replace(tzinfo=timezone.utc)
    db.add(RefreshSession(
        user_id=user.id,
        family_id=family_id,
        token_hash=hashlib.sha256(refresh_token.encode("utf-8")).hexdigest(),
        expires_at=min(now + timedelta(days=REFRESH_TOKEN_TTL_DAYS), family_expires_at),
        family_expires_at=family_expires_at,
    ))
    return AuthResponse(
        access_token=create_access_token(user),
        refresh_token=refresh_token,
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserResponse.model_validate(user),
    )


def _expire_pending(db: Session, user: User) -> None:
    if expire_pending_transactions(db, user=user):
        db.commit()


@router.get("/health")
def health():
    return {"status": "alive"}


@router.get("/ready")
def readiness(db: Session = Depends(get_db)):
    """Readiness probe: report ready only when the configured database responds."""
    try:
        db.execute(select(1))
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Database is unavailable") from None
    return {"status": "ready"}


@router.post(
    "/auth/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    responses={status.HTTP_202_ACCEPTED: {
        "model": RegistrationPendingResponse,
        "description": "Phone verification is required before login.",
    }},
)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    phone = payload.phone.strip()
    if db.scalar(select(User).where(User.phone == phone)):
        raise HTTPException(status_code=409, detail="A user with this phone number already exists")
    production_registration = _verification_required(payload.role)
    if settings.phone_as_login_id and not re.fullmatch(r"\+8801[3-9][0-9]{8}", phone):
        raise HTTPException(422, "Use a Bangladesh mobile number")
    if settings.phone_as_login_id and (len(payload.password.strip()) < 10
                                      or len(set(payload.password)) < 5
                                      or payload.password.isdecimal()):
        raise HTTPException(422, "Choose a stronger password with at least 10 characters")
    if production_registration:
        now = datetime.now(timezone.utc)
        client_ip = request.client.host if request.client else "unknown"
        phone_hash = _enforce_otp_request_limit(
            db, phone=phone, client_ip=client_ip, scope="verify-phone", now=now,
        )
    user = User(name=payload.name.strip(), phone=phone, password_hash=hash_password(payload.password),
                role=payload.role, phone_verified=settings.app_env != "production")
    db.add(user)
    db.flush()
    verification_challenge = None
    verification_code = None
    if production_registration:
        verification_code = f"{secrets.randbelow(1_000_000):06d}"
        verification_challenge = PhoneVerificationChallenge(
            id=new_id(),
            phone_hash=phone_hash,
            user_id=user.id,
            code_hash="",
            expires_at=now + timedelta(minutes=10),
        )
        verification_challenge.code_hash = _phone_verification_code_hash(
            verification_challenge.id, verification_code,
        )
        try:
            deliver_phone_verification_code(
                phone=phone, code=verification_code, request_id=verification_challenge.id,
            )
        except SmsDeliveryUnavailable:
            db.rollback()
            raise HTTPException(status_code=503, detail="Phone verification delivery is unavailable") from None
        db.add(verification_challenge)
    record_event(
        db,
        entity_type="user",
        entity_id=user.id,
        actor_id=user.id,
        event_type="registered",
        payload={"role": user.role, "phone_verified": user.phone_verified},
    )
    if production_registration:
        db.commit()
        pending = RegistrationPendingResponse(phone=phone)
        return JSONResponse(status_code=status.HTTP_202_ACCEPTED, content=pending.model_dump())
    auth_response = _issue_auth_response(db, user)
    db.commit()
    return auth_response


@router.post("/auth/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    client_ip = request.client.host if request.client else "unknown"
    buckets = _login_buckets(payload.phone, client_ip)
    if _login_is_throttled(db, buckets, now):
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts. Try again after the 15-minute window.",
            headers={"Retry-After": "900"},
        )
    user = db.scalar(select(User).where(User.phone == payload.phone.strip()))
    if is_demo_account(user) and not settings.demo_enabled:
        user = None
    password_valid = verify_password(payload.password, user.password_hash if user is not None else None)
    if user is None or not password_valid:
        _record_login_failure(db, buckets, now)
        raise HTTPException(status_code=401, detail="Phone number or password is incorrect")
    if _verification_required(user.role) and not user.phone_verified:
        raise HTTPException(status_code=403, detail="Phone verification is required before sign-in")
    auth_response = _issue_auth_response(db, user)
    db.commit()
    return auth_response


def _phone_verification_code_hash(challenge_id: str, code: str) -> str:
    return hmac.new(settings.secret_key.encode("utf-8"),
                    f"phone-verification:{challenge_id}:{code}".encode("utf-8"), hashlib.sha256).hexdigest()


@router.post("/auth/phone-verification/request", status_code=status.HTTP_202_ACCEPTED)
def request_phone_verification(payload: PhoneVerificationRequest, request: Request,
                               db: Session = Depends(get_db)):
    """Resend verification to an unverified phone without account enumeration."""
    now = datetime.now(timezone.utc)
    phone = payload.phone.strip()
    phone_hash = _enforce_otp_request_limit(
        db, phone=phone, client_ip=request.client.host if request.client else "unknown",
        scope="verify-phone", now=now,
    )
    user = db.scalar(select(User).where(User.phone == phone).with_for_update())
    if settings.app_env == "production" and user is not None and not user.phone_verified:
        code = f"{secrets.randbelow(1_000_000):06d}"
        challenge_id = new_id()
        try:
            deliver_phone_verification_code(phone=phone, code=code, request_id=challenge_id)
        except SmsDeliveryUnavailable:
            return {"message": "If verification is needed, a code will be sent."}
        db.execute(update(PhoneVerificationChallenge).where(
            PhoneVerificationChallenge.user_id == user.id,
            PhoneVerificationChallenge.consumed_at.is_(None),
        ).values(consumed_at=now).execution_options(synchronize_session=False))
        db.add(PhoneVerificationChallenge(
            id=challenge_id,
            phone_hash=phone_hash,
            user_id=user.id,
            code_hash=_phone_verification_code_hash(challenge_id, code),
            expires_at=now + timedelta(minutes=10),
        ))
        db.commit()
    return {"message": "If verification is needed, a code will be sent."}


@router.post("/auth/phone-verification/confirm")
def confirm_phone_verification(payload: PhoneVerificationConfirm, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    phone_hash = _login_bucket_hash("verify-phone-phone", payload.phone.strip().casefold())
    challenge = db.scalar(
        select(PhoneVerificationChallenge)
        .where(PhoneVerificationChallenge.phone_hash == phone_hash,
               PhoneVerificationChallenge.consumed_at.is_(None),
               PhoneVerificationChallenge.expires_at > now,
               PhoneVerificationChallenge.attempts < 5)
        .order_by(PhoneVerificationChallenge.created_at.desc())
        .with_for_update()
    )
    invalid = HTTPException(status_code=400, detail="Verification code is invalid or expired")
    if challenge is None:
        raise invalid
    candidate = _phone_verification_code_hash(challenge.id, payload.code)
    if not hmac.compare_digest(candidate, challenge.code_hash):
        challenge.attempts += 1
        if challenge.attempts >= 5:
            challenge.consumed_at = now
        db.commit()
        raise invalid
    consumed = db.execute(update(PhoneVerificationChallenge).where(
        PhoneVerificationChallenge.id == challenge.id,
        PhoneVerificationChallenge.consumed_at.is_(None),
        PhoneVerificationChallenge.expires_at > now,
        PhoneVerificationChallenge.attempts < 5,
    ).values(consumed_at=now).execution_options(synchronize_session=False))
    if consumed.rowcount != 1:
        db.rollback()
        raise invalid
    user = db.get(User, challenge.user_id)
    if user is None or user.phone != payload.phone.strip():
        db.rollback()
        raise invalid
    user.phone_verified = True
    record_event(db, entity_type="user", entity_id=user.id, actor_id=user.id,
                 event_type="phone_verified", payload={"phone_verified": True})
    db.commit()
    return {"phone_verified": True}


def _password_reset_code_hash(challenge_id: str, code: str) -> str:
    return hmac.new(settings.secret_key.encode("utf-8"),
                    f"password-reset:{challenge_id}:{code}".encode("utf-8"), hashlib.sha256).hexdigest()


@router.post("/auth/password-reset/request", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(payload: PasswordResetRequest, request: Request,
                           db: Session = Depends(get_db)):
    """Send a recovery OTP without disclosing whether a phone is registered."""
    now = datetime.now(timezone.utc)
    phone = payload.phone.strip()
    phone_hash = _login_bucket_hash("reset-phone", phone.casefold())
    ip = request.client.host if request.client else "unknown"
    ip_hash = _login_bucket_hash("reset-ip", ip)
    window = now - timedelta(hours=1)
    buckets = (phone_hash, ip_hash)
    counts = db.execute(
        select(LoginAttempt.bucket_hash, func.count(LoginAttempt.id))
        .where(LoginAttempt.bucket_hash.in_(buckets), LoginAttempt.attempted_at >= window)
        .group_by(LoginAttempt.bucket_hash)
    ).all()
    attempts = dict(counts)
    if attempts.get(phone_hash, 0) >= 3 or attempts.get(ip_hash, 0) >= 20:
        raise HTTPException(status_code=429, detail="Recovery requests are temporarily limited",
                            headers={"Retry-After": "3600"})
    db.add_all(LoginAttempt(bucket_hash=bucket, attempted_at=now) for bucket in buckets)
    db.commit()
    user = db.scalar(select(User).where(User.phone == phone).with_for_update())
    if user is not None and user.phone_verified:
        code = f"{secrets.randbelow(1_000_000):06d}"
        challenge_id = new_id()
        try:
            deliver_password_reset_code(phone=phone, code=code, request_id=challenge_id)
        except SmsDeliveryUnavailable:
            # Keep the same response for configured delivery failures and unknown accounts.
            return {"message": "If the account exists, recovery instructions will be sent."}
        db.execute(update(PasswordResetChallenge).where(
            PasswordResetChallenge.user_id == user.id,
            PasswordResetChallenge.consumed_at.is_(None),
        ).values(consumed_at=now).execution_options(synchronize_session=False))
        db.add(PasswordResetChallenge(
            id=challenge_id,
            phone_hash=phone_hash,
            user_id=user.id,
            code_hash=_password_reset_code_hash(challenge_id, code),
            expires_at=now + timedelta(minutes=10),
        ))
        db.commit()
    return {"message": "If the account exists, recovery instructions will be sent."}


@router.post("/auth/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    phone_hash = _login_bucket_hash("reset-phone", payload.phone.strip().casefold())
    challenge = db.scalar(
        select(PasswordResetChallenge)
        .where(PasswordResetChallenge.phone_hash == phone_hash,
               PasswordResetChallenge.consumed_at.is_(None),
               PasswordResetChallenge.expires_at > now,
               PasswordResetChallenge.attempts < 5)
        .order_by(PasswordResetChallenge.created_at.desc())
        .with_for_update()
    )
    invalid = HTTPException(status_code=400, detail="Recovery code is invalid or expired")
    if challenge is None:
        raise invalid
    candidate_hash = _password_reset_code_hash(challenge.id, payload.code)
    if not hmac.compare_digest(candidate_hash, challenge.code_hash):
        challenge.attempts += 1
        if challenge.attempts >= 5:
            challenge.consumed_at = now
        db.commit()
        raise invalid
    updated = db.execute(update(PasswordResetChallenge).where(
        PasswordResetChallenge.id == challenge.id,
        PasswordResetChallenge.consumed_at.is_(None),
        PasswordResetChallenge.expires_at > now,
        PasswordResetChallenge.attempts < 5,
    ).values(consumed_at=now).execution_options(synchronize_session=False))
    if updated.rowcount != 1:
        db.rollback()
        raise invalid
    user = db.get(User, challenge.user_id)
    if user is None:
        db.rollback()
        raise invalid
    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    db.execute(update(RefreshSession).where(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    ).values(revoked_at=now).execution_options(synchronize_session=False))
    record_event(db, entity_type="user", entity_id=user.id, actor_id=user.id,
                 event_type="password_reset", payload={"token_version": user.token_version})
    db.commit()
    return {"message": "Password updated. Sign in with the new password."}


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Revoke all access tokens issued before this logout."""
    user.token_version += 1
    db.execute(update(RefreshSession).where(
        RefreshSession.user_id == user.id,
        RefreshSession.revoked_at.is_(None),
    ).values(revoked_at=datetime.now(timezone.utc)).execution_options(synchronize_session=False))
    record_event(
        db,
        entity_type="user",
        entity_id=user.id,
        actor_id=user.id,
        event_type="sessions_revoked",
        payload={"token_version": user.token_version},
    )
    db.commit()


@router.post("/auth/refresh", response_model=AuthResponse)
def refresh_authentication(payload: RefreshRequest, db: Session = Depends(get_db)):
    token_hash = hashlib.sha256(payload.refresh_token.encode("utf-8")).hexdigest()
    session = db.scalar(select(RefreshSession).where(
        RefreshSession.token_hash == token_hash,
    ).with_for_update())
    unauthorized = HTTPException(status_code=401, detail="Refresh token is invalid or expired")
    if session is None:
        raise unauthorized
    now = datetime.now(timezone.utc)
    expiry = session.expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if session.revoked_at is not None:
        user = db.get(User, session.user_id)
        if user is not None:
            db.execute(update(RefreshSession).where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
            ).values(revoked_at=now).execution_options(synchronize_session=False))
            user.token_version += 1
            record_event(db, entity_type="user", entity_id=user.id, actor_id=user.id,
                         event_type="refresh_token_reuse_detected",
                         payload={"token_version": user.token_version})
        db.commit()
        raise unauthorized
    if expiry <= now:
        session.revoked_at = now
        db.commit()
        raise unauthorized
    family_expiry = session.family_expires_at
    if family_expiry.tzinfo is None:
        family_expiry = family_expiry.replace(tzinfo=timezone.utc)
    if family_expiry <= now:
        db.execute(update(RefreshSession).where(
            RefreshSession.family_id == session.family_id,
            RefreshSession.revoked_at.is_(None),
        ).values(revoked_at=now).execution_options(synchronize_session=False))
        db.commit()
        raise unauthorized
    user = db.scalar(select(User).where(User.id == session.user_id).with_for_update())
    if (user is None or (_verification_required(user.role) and not user.phone_verified)
            or (is_demo_account(user) and not settings.demo_enabled)):
        session.revoked_at = now
        db.commit()
        raise unauthorized
    consumed = db.execute(update(RefreshSession).where(
        RefreshSession.id == session.id,
        RefreshSession.revoked_at.is_(None),
        RefreshSession.expires_at > now,
    ).values(revoked_at=now).execution_options(synchronize_session=False))
    if consumed.rowcount != 1:
        db.rollback()
        raise unauthorized
    auth_response = _issue_auth_response(
        db, user, family_id=session.family_id, family_expires_at=session.family_expires_at,
    )
    db.commit()
    return auth_response


@router.get("/users/me", response_model=UserResponse)
def me(user: User = Depends(current_user)):
    return user


@router.get("/buyers", response_model=list[BuyerOption])
def buyers(db: Session = Depends(get_db), _user: User = Depends(current_user)):
    query = select(User).where(
        User.role == "buyer", User.phone.not_like(f"{FIXTURE_LOGIN_PREFIX}%"),
    )
    if not settings.demo_enabled:
        query = query.where(or_(User.phone != DEMO_ACCOUNTS["buyer"], User.name != "Buyer Demo"))
    return db.scalars(query.order_by(User.name)).all()


@router.get("/prices/fair-range", response_model=PriceRangeResponse)
def fair_range(
    district: str | None = Query(default=None, min_length=2, max_length=80),
    upazila: str = Query(min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    db: Session = Depends(get_db),
):
    return fair_price(db, crop, district, upazila, market_day())


@router.get("/prices/onion-trend", response_model=OnionTrendResponse)
def public_onion_trend(db: Session = Depends(get_db)):
    return onion_trend(db, market_day())


@router.get("/admin/config")
def get_admin_config(
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("admin")),
):
    rows = db.scalars(
        select(RuntimeConfigRevision).order_by(
            RuntimeConfigRevision.config_key, RuntimeConfigRevision.version.desc()
        )
    ).all()
    latest: dict[str, RuntimeConfigRevision] = {}
    for row in rows:
        latest.setdefault(row.config_key, row)
    cost_inputs = db.scalars(
        select(ProductionCost).order_by(
            ProductionCost.crop, ProductionCost.district, ProductionCost.upazila
        )
    ).all()
    return {
        "thresholds": [
            {
                "key": row.config_key,
                "value": json.loads(row.value_json),
                "version": row.version,
                "source_label": row.source_label,
                "placeholder": row.placeholder,
                "updated_at": row.created_at,
            }
            for row in latest.values()
        ],
        "cost_inputs": cost_inputs,
    }


@router.put("/admin/config")
def update_admin_config(
    payload: AdminConfigUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    bounds = {
        "price_outlier_low_ratio": (Decimal("0.1"), Decimal("1"), False),
        "price_outlier_high_ratio": (Decimal("1"), Decimal("10"), False),
        "farmer_velocity_limit": (Decimal("1"), Decimal("500"), True),
        "repeated_terms_limit": (Decimal("1"), Decimal("100"), True),
        **{key: (Decimal(rule.minimum), Decimal(rule.maximum), rule.whole)
           for key, rule in RADAR_SETTINGS.items()},
    }
    minimum, maximum, integer_only = bounds[payload.key]
    try:
        value = Decimal(str(payload.value))
    except Exception:
        raise HTTPException(status_code=422, detail="Configuration value must be numeric") from None
    if not value.is_finite() or not minimum <= value <= maximum:
        raise HTTPException(status_code=422, detail="Configuration value is outside the allowed range")
    if integer_only and value != value.to_integral_value():
        raise HTTPException(status_code=422, detail="This configuration value must be a whole number")
    if payload.key == "normal_storage_days" and not payload.placeholder:
        raise HTTPException(status_code=422, detail="Normal storage days must remain a placeholder until a DAE/BARI source is confirmed")
    if payload.key != "normal_storage_days" and payload.placeholder:
        raise HTTPException(status_code=422, detail="Only normal_storage_days may be marked as a placeholder")

    previous = db.scalar(
        select(RuntimeConfigRevision)
        .where(RuntimeConfigRevision.config_key == payload.key)
        .order_by(RuntimeConfigRevision.version.desc())
        .limit(1)
        .with_for_update()
    )
    revision = RuntimeConfigRevision(
        id=new_id(),
        config_key=payload.key,
        version=(previous.version + 1) if previous else 1,
        value_json=json.dumps(int(value) if integer_only else str(value)),
        source_label=payload.source_label,
        placeholder=payload.placeholder,
        updated_by=user.id,
        created_at=datetime.now(timezone.utc),
    )
    db.add(revision)
    db.flush()
    record_event(
        db,
        entity_type="runtime_config_revision",
        entity_id=revision.id,
        actor_id=user.id,
        event_type="admin_config_updated",
        payload={
            "key": revision.config_key,
            "value": json.loads(revision.value_json),
            "version": revision.version,
            "source_label": revision.source_label,
            "placeholder": revision.placeholder,
        },
    )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Configuration changed concurrently; reload and retry") from None
    return {
        "key": revision.config_key,
        "value": json.loads(revision.value_json),
        "version": revision.version,
        "source_label": revision.source_label,
        "placeholder": revision.placeholder,
        "updated_at": revision.created_at,
    }


@router.put("/admin/prices/cost-input", response_model=PriceInputResponse)
def upsert_price_input(
    payload: PriceInputUpsert,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    key = (payload.crop, payload.district, payload.upazila)
    config = db.scalar(select(ProductionCost).where(
        ProductionCost.crop == key[0],
        ProductionCost.district == key[1],
        ProductionCost.upazila == key[2],
    ).with_for_update())
    created = config is None
    if config is None:
        config = ProductionCost(crop=key[0], district=key[1], upazila=key[2])
        config.version = 1
        db.add(config)
    else:
        config.version += 1
    config.cost_per_kg = payload.cost_per_kg
    config.margin_rate = payload.margin_rate
    config.range_rate = payload.range_rate
    config.source_label = payload.source_label
    config.simulated = payload.simulated
    config.updated_at = datetime.now(timezone.utc)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="Price inputs for this crop and location were concurrently created") from None
    record_event(
        db,
        entity_type="production_cost",
        entity_id=config.id,
        actor_id=user.id,
        event_type="price_inputs_created" if created else "price_inputs_updated",
        payload={
            "crop": config.crop,
            "district": config.district,
            "upazila": config.upazila,
            "cost_per_kg": str(config.cost_per_kg),
            "margin_rate": str(config.margin_rate),
            "range_rate": str(config.range_rate),
            "source_label": config.source_label,
            "simulated": config.simulated,
            "version": config.version,
        },
    )
    db.commit()
    return config


@router.post(
    "/admin/prices/observations",
    response_model=MarketObservationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_market_observation(
    payload: MarketObservationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    if payload.market.startswith(MARKET_PREFIX):
        raise HTTPException(422, "This market prefix is reserved for imported price series")
    observation = MarketObservation(
        crop=payload.crop,
        district=payload.district,
        upazila=payload.upazila,
        market=payload.market,
        price_per_kg=payload.price_per_kg,
        source_label=payload.source_label,
        simulated=payload.simulated,
        observed_at=datetime.now(timezone.utc),
    )
    db.add(observation)
    db.flush()
    record_event(
        db,
        entity_type="market_observation",
        entity_id=observation.id,
        actor_id=user.id,
        event_type="market_observation_recorded",
        payload={
            "crop": observation.crop,
            "district": observation.district,
            "upazila": observation.upazila,
            "market": observation.market,
            "price_per_kg": str(observation.price_per_kg),
            "source_label": observation.source_label,
            "simulated": observation.simulated,
        },
    )
    db.commit()
    return observation


@router.post("/transactions", response_model=SaleResponse, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: SaleCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", min_length=8, max_length=128),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("farmer")),
):
    buyer = db.get(User, payload.buyer_id)
    if buyer is None or buyer.role != "buyer":
        raise HTTPException(status_code=404, detail="Buyer account not found")
    key_hash = _idempotency_hash(idempotency_key) if idempotency_key else None
    if key_hash:
        previous = db.scalar(select(SaleTransaction).where(
            SaleTransaction.farmer_id == user.id,
            SaleTransaction.idempotency_key_hash == key_hash,
        ))
        if previous is not None:
            same_request = (
                previous.buyer_id == buyer.id
                and previous.crop == payload.crop.strip()
                and previous.quantity_kg == payload.quantity_kg
                and previous.price_per_kg == payload.price_per_kg
                and previous.cost_per_kg == payload.cost_per_kg
                and previous.district == payload.district.strip()
                and previous.upazila == payload.upazila.strip()
                and previous.sale_date.date() == payload.sale_date
                and previous.notes == payload.notes
            )
            if same_request:
                return previous
            raise HTTPException(status_code=409, detail="Idempotency key was already used for a different sale")
    transaction = SaleTransaction(
        farmer_id=user.id,
        buyer_id=buyer.id,
        cost_per_kg=payload.cost_per_kg,
        crop=payload.crop.strip(),
        quantity_kg=payload.quantity_kg,
        price_per_kg=payload.price_per_kg,
        district=payload.district.strip(),
        upazila=payload.upazila.strip(),
        sale_date=datetime.combine(payload.sale_date, time.min, tzinfo=timezone.utc),
        notes=payload.notes,
        status="pending",
        source="simulated" if is_demo_account(user) or is_demo_account(buyer) else "app",
    )
    transaction.idempotency_key_hash = key_hash
    db.add(transaction)
    db.flush()
    record_event(
        db,
        entity_type="transaction",
        entity_id=transaction.id,
        actor_id=user.id,
        event_type="submitted",
        payload={
            "buyer_id": buyer.id,
            "crop": transaction.crop,
            "quantity_kg": str(transaction.quantity_kg),
            "price_per_kg": str(transaction.price_per_kg),
            "sale_date": payload.sale_date.isoformat(),
            "source": transaction.source,
        },
    )
    _notify(db, buyer.id, "Sale confirmation requested", f"Farmer {user.name} submitted sale {transaction.id} for your review.", transaction.id)
    db.commit()
    return transaction


@router.post("/lots/bulk/preview", status_code=status.HTTP_201_CREATED)
async def preview_bulk_lots(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("farmer")),
):
    """Validate a CSV without creating transactions; good rows remain pending on confirmation."""
    raw = await file.read(2_000_001)
    if len(raw) > 2_000_000:
        raise HTTPException(status_code=413, detail="CSV exceeds the 2 MB upload limit")
    try:
        text = raw.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
    except (UnicodeDecodeError, csv.Error):
        raise HTTPException(status_code=422, detail="CSV must be valid UTF-8") from None
    if not reader.fieldnames:
        raise HTTPException(status_code=422, detail="CSV header row is required")
    headers = {name.strip().lower(): name for name in reader.fieldnames if name}
    required = {"buyer_phone", "crop", "quantity_kg", "price_per_kg", "district", "upazila", "sale_date"}
    missing = sorted(required - headers.keys())
    if missing:
        raise HTTPException(status_code=422, detail=f"CSV is missing required columns: {', '.join(missing)}")

    rows: list[dict] = []
    seen: set[tuple] = set()
    for row_number, raw_row in enumerate(reader, start=2):
        if not any((value or "").strip() for value in raw_row.values() if isinstance(value, str)):
            continue
        if len(rows) >= 500:
            raise HTTPException(status_code=413, detail="CSV may contain at most 500 non-empty rows")
        values = {key: (raw_row.get(original) or "").strip() for key, original in headers.items()}
        errors: list[str] = []
        buyer_phone = values.get("buyer_phone", "")
        buyer = db.scalar(select(User).where(User.phone == buyer_phone, User.role == "buyer")) if buyer_phone else None
        if buyer is None:
            errors.append("buyer_phone: buyer account not found")
            parsed = None
        else:
            try:
                parsed = SaleCreate.model_validate({
                    "buyer_id": buyer.id,
                    "crop": values.get("crop", ""),
                    "quantity_kg": values.get("quantity_kg", ""),
                    "price_per_kg": values.get("price_per_kg", ""),
                    "district": values.get("district", ""),
                    "upazila": values.get("upazila", ""),
                    "sale_date": values.get("sale_date", ""),
                    "notes": values.get("notes") or None,
                })
            except ValidationError as exc:
                parsed = None
                errors.extend(
                    f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
                    for error in exc.errors()
                )
        validated = None
        if parsed is not None:
            key = (
                buyer.id, parsed.crop.casefold(), parsed.quantity_kg, parsed.price_per_kg,
                parsed.district.casefold(), parsed.upazila.casefold(), parsed.sale_date,
            )
            if key in seen:
                errors.append("duplicate: matching row already appears in this CSV")
            else:
                seen.add(key)
                validated = {
                    "buyer_id": buyer.id,
                    "crop": parsed.crop.strip(),
                    "quantity_kg": str(parsed.quantity_kg),
                    "price_per_kg": str(parsed.price_per_kg),
                    "district": parsed.district.strip(),
                    "upazila": parsed.upazila.strip(),
                    "sale_date": parsed.sale_date.isoformat(),
                    "notes": parsed.notes,
                    "buyer_name": buyer.name,
                }
        rows.append({"row_number": row_number, "valid": not errors, "errors": errors, "values": validated})

    if not rows:
        raise HTTPException(status_code=422, detail="CSV contains no non-empty data rows")
    batch = BulkImportPreview(
        id=new_id(),
        farmer_id=user.id,
        rows_json=json.dumps(rows, sort_keys=True, separators=(",", ":")),
        row_count=len(rows),
        valid_count=sum(1 for row in rows if row["valid"]),
        status="pending",
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        created_at=datetime.now(timezone.utc),
    )
    db.add(batch)
    db.commit()
    return {
        "batch_id": batch.id,
        "expires_at": batch.expires_at,
        "row_count": batch.row_count,
        "valid_count": batch.valid_count,
        "invalid_count": batch.row_count - batch.valid_count,
        "rows": rows,
    }


@router.post("/lots/bulk/confirm")
def confirm_bulk_lots(
    payload: BulkConfirmRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("farmer")),
):
    batch = db.scalar(
        select(BulkImportPreview).where(BulkImportPreview.id == payload.batch_id).with_for_update()
    )
    if batch is None or batch.farmer_id != user.id:
        raise HTTPException(status_code=404, detail="Bulk preview not found")
    if batch.status != "pending":
        raise HTTPException(status_code=409, detail="Bulk preview has already been used")
    now = datetime.now(timezone.utc)
    expires_at = batch.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= now:
        batch.status = "expired"
        db.commit()
        raise HTTPException(status_code=410, detail="Bulk preview expired; upload the CSV again")
    rows = json.loads(batch.rows_json)
    valid_rows = [row for row in rows if row["valid"] and row["values"]]
    if not valid_rows:
        raise HTTPException(status_code=409, detail="Bulk preview contains no valid rows")

    created_ids: list[str] = []
    for row in valid_rows:
        values = row["values"]
        sale = SaleCreate.model_validate({
            **values,
            "sale_date": values["sale_date"],
        })
        buyer = db.get(User, values["buyer_id"])
        if buyer is None or buyer.role != "buyer":
            raise HTTPException(status_code=409, detail="A validated sale changed before confirmation; preview the CSV again")
        transaction = SaleTransaction(
            farmer_id=user.id,
            buyer_id=buyer.id,
            crop=sale.crop,
            quantity_kg=sale.quantity_kg,
            price_per_kg=sale.price_per_kg,
            district=sale.district,
            upazila=sale.upazila,
            sale_date=datetime.combine(sale.sale_date, time.min, tzinfo=timezone.utc),
            notes=sale.notes,
            status="pending",
            source="simulated" if is_demo_account(user) or is_demo_account(buyer) else "bulk",
            idempotency_key_hash=_idempotency_hash(f"{batch.id}:{row['row_number']}"),
        )
        db.add(transaction)
        db.flush()
        record_event(
            db,
            entity_type="transaction",
            entity_id=transaction.id,
            actor_id=user.id,
            event_type="submitted",
            payload={
                "buyer_id": buyer.id,
                "crop": transaction.crop,
                "quantity_kg": str(transaction.quantity_kg),
                "price_per_kg": str(transaction.price_per_kg),
                "source": transaction.source,
                "sale_date": sale.sale_date.isoformat(),
                "batch_id": batch.id,
                "row_number": row["row_number"],
            },
        )
        _notify(db, buyer.id, "Sale confirmation requested", f"Farmer {user.name} submitted sale {transaction.id} for your review.", transaction.id)
        created_ids.append(transaction.id)
    batch.status = "confirmed"
    db.commit()
    return {
        "batch_id": batch.id,
        "created_count": len(created_ids),
        "invalid_count": batch.row_count - batch.valid_count,
        "transaction_ids": created_ids,
        "status": "pending_buyer_confirmation",
    }


@router.get("/transactions", response_model=list[SaleResponse])
def list_transactions(db: Session = Depends(get_db), user: User = Depends(current_user)):
    _expire_pending(db, user)
    query = select(SaleTransaction)
    if user.role == "farmer":
        query = query.where(SaleTransaction.farmer_id == user.id)
    elif user.role == "buyer":
        query = query.where(SaleTransaction.buyer_id == user.id)
    elif user.role not in {"moderator", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient role")
    return db.scalars(query.order_by(SaleTransaction.created_at.desc())).all()


@router.get("/transactions/{transaction_id}/history")
def transaction_history(
    transaction_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    transaction = db.get(SaleTransaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    if user.role not in {"moderator", "admin"} and user.id not in {
        transaction.farmer_id, transaction.buyer_id,
    }:
        raise HTTPException(status_code=403, detail="This transaction belongs to another account")
    from app.models import AuditEvent

    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == "transaction", AuditEvent.entity_id == transaction.id)
        .order_by(AuditEvent.occurred_at, AuditEvent.id)
    ).all()
    return {
        "events": events,
        "chain_valid": verify_entity_chain(db, "transaction", transaction.id),
    }


@router.post("/maintenance/transactions/expire-pending")
def expire_overdue_transactions(
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("admin")),
):
    expired_count = expire_pending_transactions(db)
    db.commit()
    return {"expired_count": expired_count}


@router.post("/internal/jobs/unconfirmed-lots")
def expire_unconfirmed_lots(request: Request, db: Session = Depends(get_db)):
    """Internal scheduler hook for the 48-hour buyer-response job."""
    configured_key = settings.internal_api_key
    supplied_key = request.headers.get("X-Internal-API-Key", "")
    if not configured_key:
        raise HTTPException(status_code=503, detail="Internal job key is not configured")
    if not hmac.compare_digest(supplied_key, configured_key):
        raise HTTPException(status_code=401, detail="Valid internal API key is required")
    expired_count = expire_pending_transactions(db)
    db.commit()
    return {"expired_count": expired_count}


@router.get("/admin/audit/verify")
def verify_audit_log_endpoint(
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("admin")),
):
    return verify_audit_log(db)


@router.get("/demo/status")
def demo_status():
    return {"enabled": settings.demo_enabled, "accounts": DEMO_ACCOUNTS if settings.demo_enabled else {}}


@router.get("/demo/audit/simulate-tamper")
def demo_tamper(db: Session = Depends(get_db),
                _user: User = Depends(require_roles("admin"))):
    if not settings.demo_enabled:
        raise HTTPException(404, "Demo mode is disabled")
    return simulate_chain_tamper(db)


@router.post("/transactions/{transaction_id}/confirm", response_model=SaleResponse)
def confirm_transaction(
    transaction_id: str,
    payload: ConfirmationRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    transaction = db.scalar(
        select(SaleTransaction).where(SaleTransaction.id == transaction_id).with_for_update()
    )
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    if transaction.buyer_id != user.id:
        raise HTTPException(status_code=403, detail="This transaction belongs to another buyer")
    if transaction.status != "pending":
        raise HTTPException(status_code=409, detail=f"Transaction is already {transaction.status}")
    event_type = "buyer_confirmed" if payload.confirm else "buyer_disputed"
    transaction.status = "confirmed" if payload.confirm else "disputed"
    record_event(
        db,
        entity_type="transaction",
        entity_id=transaction.id,
        actor_id=user.id,
        event_type=event_type,
        payload={"reason": payload.reason, "status": transaction.status},
    )
    db.execute(update(Notification).where(
        Notification.transaction_id == transaction.id, Notification.user_id == user.id,
        Notification.read_at.is_(None),
    ).values(read_at=datetime.now(timezone.utc)))
    _notify(db, transaction.farmer_id, "Buyer response received", f"Buyer {user.name} {('confirmed' if payload.confirm else 'disputed')} sale {transaction.id}.", transaction.id)
    if payload.confirm:
        lot = InventoryLot(
            transaction_id=transaction.id,
            buyer_id=user.id,
            crop=transaction.crop,
            original_quantity_kg=transaction.quantity_kg,
            remaining_quantity_kg=transaction.quantity_kg,
        )
        db.add(lot)
        db.flush()
        record_event(
            db,
            entity_type="lot",
            entity_id=lot.id,
            actor_id=user.id,
            event_type="verified_lot_created",
            payload={"transaction_id": transaction.id, "quantity_kg": str(lot.original_quantity_kg)},
        )
    db.commit()
    return transaction


@router.post("/lots", response_model=SaleResponse, status_code=status.HTTP_201_CREATED)
def create_lot_alias(
    payload: SaleCreate,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", min_length=8, max_length=128),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("farmer")),
):
    """Compatibility endpoint matching the shared lot API contract."""
    return create_transaction(payload, idempotency_key, db, user)


@router.get("/lots", response_model=list[SaleResponse])
def list_lots_alias(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return list_transactions(db, user)


@router.get("/lots/{transaction_id}")
def get_lot_alias(
    transaction_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    transaction = db.get(SaleTransaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if user.role not in {"moderator", "admin"} and user.id not in {
        transaction.farmer_id, transaction.buyer_id,
    }:
        raise HTTPException(status_code=403, detail="This lot belongs to another account")
    lot = db.scalar(select(InventoryLot).where(InventoryLot.transaction_id == transaction.id))
    from app.models import AuditEvent

    events = db.scalars(select(AuditEvent).where(
        AuditEvent.entity_type == "transaction", AuditEvent.entity_id == transaction.id,
    ).order_by(AuditEvent.occurred_at, AuditEvent.id)).all()
    return {
        "transaction": SaleResponse.model_validate(transaction),
        "inventory_lot": lot,
        "timeline": events,
        "chain_valid": verify_entity_chain(db, "transaction", transaction.id),
    }


@router.get("/lots/{transaction_id}/history")
def lot_transaction_history_alias(
    transaction_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    return transaction_history(transaction_id, db, user)


@router.post("/lots/{transaction_id}/confirm", response_model=SaleResponse)
def confirm_lot_alias(
    transaction_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    return confirm_transaction(transaction_id, ConfirmationRequest(confirm=True), db, user)


@router.post("/lots/{transaction_id}/reject", response_model=SaleResponse)
def reject_lot_alias(
    transaction_id: str,
    payload: DisputeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    transaction = db.scalar(
        select(SaleTransaction).where(SaleTransaction.id == transaction_id).with_for_update()
    )
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if transaction.buyer_id != user.id:
        raise HTTPException(status_code=403, detail="This lot belongs to another buyer")
    if transaction.status != "pending":
        raise HTTPException(status_code=409, detail=f"Lot is already {transaction.status}")
    transaction.status = "rejected"
    record_event(
        db, entity_type="transaction", entity_id=transaction.id, actor_id=user.id,
        event_type="buyer_rejected", payload={"reason": payload.reason, "status": "rejected"},
    )
    _notify(db, transaction.farmer_id, "Sale rejected", f"Buyer {user.name} rejected sale {transaction.id}.")
    db.commit()
    return transaction


@router.post("/lots/{transaction_id}/dispute", response_model=SaleResponse)
def dispute_lot_alias(
    transaction_id: str,
    payload: DisputeRequest,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    transaction = db.scalar(
        select(SaleTransaction).where(SaleTransaction.id == transaction_id).with_for_update()
    )
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if user.role not in {"farmer", "buyer"} or user.id not in {
        transaction.farmer_id, transaction.buyer_id,
    }:
        raise HTTPException(status_code=403, detail="Only transaction participants may dispute this lot")
    if transaction.status not in {"pending", "confirmed"}:
        raise HTTPException(status_code=409, detail=f"Lot is already {transaction.status}")
    transaction.status = "disputed"
    record_event(
        db, entity_type="transaction", entity_id=transaction.id, actor_id=user.id,
        event_type="participant_disputed", payload={"reason": payload.reason, "status": "disputed"},
    )
    _notify(db, transaction.farmer_id, "Transaction disputed", f"A participant disputed sale {transaction.id}.")
    if transaction.buyer_id != transaction.farmer_id:
        _notify(db, transaction.buyer_id, "Transaction disputed", f"A participant disputed sale {transaction.id}.")
    db.commit()
    return transaction


@router.post("/lots/{transaction_id}/stock-declaration")
def declare_lot_alias(
    transaction_id: str,
    payload: DeclarationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    lot = db.scalar(select(InventoryLot).where(InventoryLot.transaction_id == transaction_id))
    if lot is None:
        raise HTTPException(status_code=409, detail="Buyer must confirm the sale before declaring stock")
    return declare_lot(lot.id, payload, db, user)


@router.post("/lots/{transaction_id}/release")
def release_lot_alias(
    transaction_id: str,
    payload: MovementCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    if payload.movement_type != "release":
        raise HTTPException(status_code=422, detail="This endpoint records releases only")
    lot = db.scalar(select(InventoryLot).where(InventoryLot.transaction_id == transaction_id))
    if lot is None:
        raise HTTPException(status_code=404, detail="Inventory lot not found")
    return create_movement(lot.id, payload, db, user)


@router.get("/inventory/lots")
def list_lots(db: Session = Depends(get_db), user: User = Depends(current_user)):
    query = select(InventoryLot, SaleTransaction.source).join(SaleTransaction, SaleTransaction.id == InventoryLot.transaction_id)
    if user.role == "buyer":
        query = query.where(InventoryLot.buyer_id == user.id)
    elif user.role not in {"moderator", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient role")
    return [{**jsonable_encoder(lot), "simulated": source == "simulated"}
            for lot, source in db.execute(query.order_by(InventoryLot.created_at.desc()))]


@router.post("/inventory/lots/{lot_id}/declaration")
def declare_lot(
    lot_id: str,
    payload: DeclarationCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    lot = db.scalar(select(InventoryLot).where(InventoryLot.id == lot_id).with_for_update())
    if lot is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if lot.buyer_id != user.id:
        raise HTTPException(status_code=403, detail="This lot belongs to another buyer")
    if lot.purpose is not None:
        raise HTTPException(status_code=409, detail="A declaration already exists; corrections must be recorded as new audit events")
    if payload.expected_release_date < date.today():
        raise HTTPException(status_code=422, detail="Expected release date cannot be in the past")
    lot.purpose = payload.purpose
    lot.storage_location = payload.storage_location.strip()
    lot.expected_release_date = datetime.combine(payload.expected_release_date, time.min, tzinfo=timezone.utc)
    record_event(
        db,
        entity_type="lot",
        entity_id=lot.id,
        actor_id=user.id,
        event_type="inventory_declared",
        payload={
            "purpose": lot.purpose,
            "storage_location": lot.storage_location,
            "expected_release_date": payload.expected_release_date.isoformat(),
        },
    )
    db.commit()
    return lot


@router.post("/inventory/lots/{lot_id}/movements")
def create_movement(
    lot_id: str,
    payload: MovementCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("buyer")),
):
    if payload.resale_per_kg is not None and payload.movement_type != "release":
        raise HTTPException(422, "Only released stock can record a sale price")
    lot = db.scalar(select(InventoryLot).where(InventoryLot.id == lot_id).with_for_update())
    if lot is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if lot.buyer_id != user.id:
        raise HTTPException(status_code=403, detail="This lot belongs to another buyer")
    if lot.purpose is None:
        raise HTTPException(status_code=409, detail="Declare the lot before recording movements")
    if payload.quantity_kg > lot.remaining_quantity_kg:
        raise HTTPException(status_code=422, detail="Movement quantity exceeds remaining inventory")
    result = db.execute(
        update(InventoryLot)
        .where(
            InventoryLot.id == lot.id,
            InventoryLot.buyer_id == user.id,
            InventoryLot.purpose.is_not(None),
            InventoryLot.remaining_quantity_kg >= payload.quantity_kg,
        )
        .values(remaining_quantity_kg=InventoryLot.remaining_quantity_kg - payload.quantity_kg)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise HTTPException(status_code=409, detail="Inventory changed or is insufficient; reload and try again")
    db.refresh(lot)
    movement = StockMovement(
        lot_id=lot.id,
        actor_id=user.id,
        movement_type=payload.movement_type,
        resale_per_kg=payload.resale_per_kg,
        quantity_kg=payload.quantity_kg,
        note=payload.note,
    )
    db.add(movement)
    db.flush()
    record_event(
        db,
        entity_type="lot",
        entity_id=lot.id,
        actor_id=user.id,
        event_type=f"stock_{payload.movement_type}",
        payload={"quantity_kg": str(payload.quantity_kg), "remaining_quantity_kg": str(lot.remaining_quantity_kg)},
    )
    db.commit()
    return {"movement": movement, "remaining_quantity_kg": lot.remaining_quantity_kg}


@router.get("/inventory/lots/{lot_id}/history")
def lot_history(
    lot_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    lot = db.get(InventoryLot, lot_id)
    if lot is None:
        raise HTTPException(status_code=404, detail="Lot not found")
    if user.role == "buyer" and lot.buyer_id != user.id:
        raise HTTPException(status_code=403, detail="This lot belongs to another buyer")
    if user.role not in {"buyer", "moderator", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient role")
    from app.models import AuditEvent

    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == "lot", AuditEvent.entity_id == lot.id)
        .order_by(AuditEvent.occurred_at, AuditEvent.id)
    ).all()
    return {
        "events": events,
        "chain_valid": verify_entity_chain(db, "lot", lot.id),
    }


@router.get("/notifications")
def notifications(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return db.scalars(
        select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(100)
    ).all()


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    notification = db.scalar(select(Notification).where(
        Notification.id == notification_id,
        Notification.user_id == user.id,
    ))
    if notification is None:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
    return {"id": notification.id, "read_at": notification.read_at}


@router.get("/public/summary")
@router.get("/public/market-summary")
def public_market_summary(
    district: str = Query(min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    db: Session = Depends(get_db),
    simulated: bool = False,
):
    """Publish coarse aggregates with one bounded contribution per farmer and location."""
    ranked_sales = select(
        SaleTransaction.upazila.label("upazila"),
        SaleTransaction.farmer_id.label("farmer_id"),
        SaleTransaction.price_per_kg.label("price_per_kg"),
        SaleTransaction.quantity_kg.label("quantity_kg"),
        SaleTransaction.created_at.label("created_at"),
        func.row_number().over(
            partition_by=(SaleTransaction.upazila, SaleTransaction.farmer_id),
            order_by=(SaleTransaction.created_at.asc(), SaleTransaction.id.asc()),
        ).label("contribution_rank"),
    ).where(
            SaleTransaction.status == "confirmed",
            SaleTransaction.source == "simulated" if simulated else SaleTransaction.source != "simulated",
            SaleTransaction.district == district,
            SaleTransaction.crop == crop,
        ).subquery()
    rows = db.execute(
        select(ranked_sales.c.upazila, ranked_sales.c.farmer_id,
               ranked_sales.c.price_per_kg, ranked_sales.c.quantity_kg, ranked_sales.c.created_at)
        .where(ranked_sales.c.contribution_rank == 1)
        .order_by(ranked_sales.c.upazila, ranked_sales.c.farmer_id)
    ).all()
    grouped: dict[str, list[tuple[Decimal, Decimal, datetime]]] = {}
    for upazila, _farmer_id, price, quantity, created_at in rows:
        grouped.setdefault(upazila, []).append((Decimal(str(price)), Decimal(str(quantity)), created_at))
    summaries = []
    for upazila, contributions in grouped.items():
        # The window selects one sale per farmer, so each item is one distinct contributor.
        count = len(contributions)
        if count < 5:
            continue
        average_price = sum((price for price, _quantity, _created_at in contributions), Decimal("0")) / count
        total_quantity = sum(
            (min(quantity, PUBLIC_FARMER_QUANTITY_CAP_KG) for _price, quantity, _created_at in contributions),
            Decimal("0"),
        )
        count_band = "5-9" if count < 10 else "10-19" if count < 20 else "20+"
        quantity_floor = (int(total_quantity // Decimal("100"))) * 100
        quantity_band = "1000+ kg" if quantity_floor >= 1000 else f"{quantity_floor}-{quantity_floor + 99} kg"
        rounded_price = (average_price / Decimal("5")).quantize(
            Decimal("1"), rounding=ROUND_HALF_UP
        ) * Decimal("5")
        summaries.append({
            "upazila": upazila,
            "last_contribution_date": local_date(max(created_at for _, _, created_at in contributions)),
            "transaction_count_band": count_band,
            "average_price_per_kg": float(rounded_price),
            "total_quantity_band": quantity_band,
        })
    return {
        "district": district,
        "simulated": simulated,
        "crop": crop,
        "privacy_threshold": 5,
        "suppressed": not summaries,
        "groups": summaries,
        "contribution_method": (
            "Earliest confirmed sale per farmer and upazila; quantity capped at "
            f"{PUBLIC_FARMER_QUANTITY_CAP_KG:g} kg per farmer"
        ),
        "source": "Buyer-confirmed farmer contributions; not an official market survey",
    }


@router.get("/moderation/radar")
def radar_flags(
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("moderator", "authority", "admin")),
):
    """Explainable screening rules for human review; flags are not findings."""
    flags: list[dict] = []
    now = datetime.now(timezone.utc)
    low_ratio = Decimal(str(_latest_config_value(db, "price_outlier_low_ratio", str(PRICE_OUTLIER_LOW_RATIO))))
    high_ratio = Decimal(str(_latest_config_value(db, "price_outlier_high_ratio", str(PRICE_OUTLIER_HIGH_RATIO))))
    velocity_limit = int(_latest_config_value(db, "farmer_velocity_limit", FARMER_VELOCITY_LIMIT))
    repeated_terms_limit = int(_latest_config_value(db, "repeated_terms_limit", REPEATED_TERMS_LIMIT))
    recent = db.scalars(
        select(SaleTransaction).where(
            SaleTransaction.status.in_(("pending", "confirmed", "disputed")),
            SaleTransaction.created_at >= now - timedelta(days=30),
        )
    ).all()
    case_ids = dict(db.execute(
        select(ModerationCase.transaction_id, ModerationCase.id).where(
            ModerationCase.transaction_id.in_([sale.id for sale in recent])
        )
    ).all()) if recent else {}
    for sale in recent:
        config = db.scalar(
            select(ProductionCost).where(
                ProductionCost.crop == sale.crop,
                ProductionCost.district == sale.district,
                ProductionCost.upazila == sale.upazila,
            )
        )
        if config is None:
            continue
        reference = config.cost_per_kg * (Decimal("1") + config.margin_rate)
        if sale.price_per_kg < reference * low_ratio or sale.price_per_kg > reference * high_ratio:
            flags.append({
                "type": "price_outlier",
                "entity_type": "transaction",
                "entity_id": sale.id,
                "moderation_case_id": case_ids.get(sale.id),
                "explanation": (
                    "Reported price is below "
                    f"{low_ratio * 100:g}% or above {high_ratio * 100:g}% of the configured "
                    "cost-plus-margin reference."
                ),
                "observed_price_per_kg": sale.price_per_kg,
                "reference_price_per_kg": reference.quantize(Decimal("0.01")),
                "simulated_reference": config.simulated,
                "simulated": config.simulated or sale.source == "simulated",
                "threshold": {
                    "lower_ratio_exclusive": float(low_ratio),
                    "upper_ratio_exclusive": float(high_ratio),
                },
                "requires_human_review": True,
            })

    simulation = SaleTransaction.source == "simulated"
    velocity = db.execute(
        select(SaleTransaction.farmer_id, simulation, func.count(SaleTransaction.id))
        .where(SaleTransaction.created_at >= now - timedelta(hours=24))
        .group_by(SaleTransaction.farmer_id, simulation)
        .having(func.count(SaleTransaction.id) > velocity_limit)
    ).all()
    for farmer_id, simulated, count in velocity:
        flags.append({
            "type": "high_transaction_velocity",
            "entity_type": "user",
            "entity_id": farmer_id,
            "transaction_count_24h": count,
            "simulated": simulated,
            "threshold_exclusive": velocity_limit,
            "explanation": f"More than {velocity_limit} sale records were submitted by this farmer in a rolling 24-hour period.",
            "requires_human_review": True,
        })

    repeated_terms = db.execute(
        select(
            SaleTransaction.farmer_id,
            SaleTransaction.buyer_id,
            SaleTransaction.crop,
            SaleTransaction.quantity_kg,
            SaleTransaction.price_per_kg,
            simulation,
            func.count(SaleTransaction.id),
        )
        .where(SaleTransaction.created_at >= now - timedelta(hours=24))
        .group_by(
            SaleTransaction.farmer_id,
            SaleTransaction.buyer_id,
            SaleTransaction.crop,
            SaleTransaction.quantity_kg,
            SaleTransaction.price_per_kg,
            simulation,
        )
        .having(func.count(SaleTransaction.id) > repeated_terms_limit)
    ).all()
    for farmer_id, buyer_id, crop, quantity, price, simulated, count in repeated_terms:
        flags.append({
            "type": "repeated_sale_terms",
            "entity_type": "user",
            "entity_id": farmer_id,
            "buyer_id": buyer_id,
            "crop": crop,
            "quantity_kg": quantity,
            "price_per_kg": price,
            "simulated": simulated,
            "transaction_count_24h": count,
            "threshold_exclusive": repeated_terms_limit,
            "explanation": f"More than {repeated_terms_limit} sales between this farmer and buyer share the same crop, quantity, and price in 24 hours; repeated terms can be legitimate and require contextual review.",
            "requires_human_review": True,
        })

    overdue_lots = db.execute(
        select(InventoryLot, simulation).join(SaleTransaction, SaleTransaction.id == InventoryLot.transaction_id).where(
            InventoryLot.purpose.is_not(None),
            InventoryLot.expected_release_date < now,
            InventoryLot.remaining_quantity_kg > 0,
        )
    ).all()
    for lot, simulated in overdue_lots:
        flags.append({
            "type": "declared_stock_past_release_date",
            "entity_type": "lot",
            "entity_id": lot.id,
            "moderation_case_id": case_ids.get(lot.transaction_id),
            "remaining_quantity_kg": lot.remaining_quantity_kg,
            "simulated": simulated,
            "expected_release_date": lot.expected_release_date,
            "explanation": "A declared release date has passed while the lot still has reported stock.",
            "requires_human_review": True,
        })
    flags.extend(queue_flags(db))
    if _user.role == "authority":
        counts = {}
        for flag in flags:
            key = flag["type"], flag["simulated"] or flag.get("simulated_reference", False)
            counts[key] = counts.get(key, 0) + 1
        flags = [{"type": kind, "count": count, "simulated": simulated,
                  "explanation": "Aggregate screening results require human review."}
                 for (kind, simulated), count in sorted(counts.items())]
    return {
        "method": "fixed pilot price multipliers, 24-hour transaction velocity and repeated-term counts, declared stock release dates, and scheduled Radar signals",
        "calibration_status": "heuristic thresholds; not statistically validated",
        "flags": flags,
        "automated_decision": False,
    }


def _case_payload(db: Session, case: ModerationCase) -> dict:
    transaction = db.get(SaleTransaction, case.transaction_id)
    return {
        "id": case.id,
        "transaction_id": case.transaction_id,
        "simulated": transaction is not None and transaction.source == "simulated",
        "title": case.title,
        "summary": case.summary,
        "source": case.source,
        "status": case.status,
        "decision": case.decision,
        "decision_reason": case.decision_reason,
        "reviewed_by": case.reviewed_by,
        "reviewed_at": case.reviewed_at,
        "created_at": case.created_at,
        "evidence": db.scalars(select(CaseEvidence).where(CaseEvidence.case_id == case.id)
                                .order_by(CaseEvidence.created_at, CaseEvidence.id)).all(),
        "appeal": db.scalar(select(CaseAppeal).where(CaseAppeal.case_id == case.id)),
    }


@router.post("/moderation/cases", status_code=status.HTTP_201_CREATED)
def open_case(payload: CaseCreate, db: Session = Depends(get_db),
              user: User = Depends(require_roles("moderator", "admin"))):
    transaction = db.scalar(select(SaleTransaction).where(
        SaleTransaction.id == payload.transaction_id
    ).with_for_update())
    if transaction is None:
        raise HTTPException(status_code=404, detail="Transaction not found")
    if payload.source == "dispute" and transaction.status != "disputed":
        raise HTTPException(status_code=409, detail="Dispute cases require a disputed transaction")
    if payload.source == "radar" and not all(neutral_note(text) for text in (payload.title, payload.summary)):
        raise HTTPException(422, "Use neutral wording for Radar review")
    if payload.source == "radar" and transaction.status not in {"pending", "confirmed", "disputed"}:
        raise HTTPException(status_code=409, detail="Radar cases require a reviewable transaction")
    if db.scalar(select(ModerationCase).where(ModerationCase.transaction_id == transaction.id)):
        raise HTTPException(status_code=409, detail="A moderation case already exists for this transaction")
    case = ModerationCase(transaction_id=transaction.id, opened_by=user.id,
                          title=payload.title.strip(), summary=payload.summary.strip(),
                          source=payload.source, status="open")
    db.add(case)
    db.flush()
    record_event(db, entity_type="case", entity_id=case.id, actor_id=user.id,
                 event_type="case_opened", payload={"transaction_id": transaction.id, "source": case.source})
    for participant in (transaction.farmer_id, transaction.buyer_id):
        _notify(db, participant, "Moderation case opened", f"A review was opened for sale {transaction.id}.")
    db.commit()
    return _case_payload(db, case)


@router.get("/moderation/cases")
def list_cases(db: Session = Depends(get_db),
               _user: User = Depends(require_roles("moderator", "admin"))):
    cases = db.scalars(select(ModerationCase).order_by(ModerationCase.created_at.desc())).all()
    return [_case_payload(db, case) for case in cases]


@router.get("/moderation/cases/{case_id}/evidence-package")
def case_evidence_package(
    case_id: str,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles("moderator", "admin")),
):
    """Return a review bundle with source evidence and verifiable audit history."""
    case = db.get(ModerationCase, case_id)
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    transaction = db.get(SaleTransaction, case.transaction_id)
    evidence = db.scalars(
        select(CaseEvidence).where(CaseEvidence.case_id == case.id)
        .order_by(CaseEvidence.created_at, CaseEvidence.id)
    ).all()
    evidence_files = db.scalars(
        select(CaseEvidenceFile).where(
            CaseEvidenceFile.evidence_id.in_([item.id for item in evidence])
        ).order_by(CaseEvidenceFile.created_at, CaseEvidenceFile.id)
    ).all() if evidence else []
    appeal = db.scalar(select(CaseAppeal).where(CaseAppeal.case_id == case.id))

    def events_for(entity_type: str, entity_id: str) -> list[dict]:
        from app.models import AuditEvent

        serialized = []
        for event in db.scalars(
            select(AuditEvent)
            .where(AuditEvent.entity_type == entity_type, AuditEvent.entity_id == entity_id)
            .order_by(AuditEvent.occurred_at, AuditEvent.id)
        ).all():
            try:
                payload = json.loads(event.payload_json)
                payload_valid = True
            except json.JSONDecodeError:
                payload = {"unparsed_payload_json": event.payload_json}
                payload_valid = False
            serialized.append({
                "id": event.id,
                "actor_id": event.actor_id,
                "event_type": event.event_type,
                "occurred_at": event.occurred_at,
                "payload": payload,
                "payload_valid_json": payload_valid,
                "previous_hash": event.previous_hash,
                "event_hash": event.event_hash,
            })
        return serialized

    lot = db.scalar(select(InventoryLot).where(InventoryLot.transaction_id == transaction.id))
    radar = lot_alert(db, lot, transaction) if lot else None
    package = {
        "package_version": 1,
        "case": _case_payload(db, case),
        "transaction": {
            "id": transaction.id,
            "farmer_id": transaction.farmer_id,
            "buyer_id": transaction.buyer_id,
            "crop": transaction.crop,
            "quantity_kg": transaction.quantity_kg,
            "price_per_kg": transaction.price_per_kg,
            "district": transaction.district,
            "upazila": transaction.upazila,
            "sale_date": transaction.sale_date,
            "status": transaction.status,
            "simulated": transaction.source == "simulated",
            "created_at": transaction.created_at,
        },
        "evidence": evidence,
        "evidence_files": evidence_files,
        "appeal": appeal,
        "audit": {
            "case_events": events_for("case", case.id),
            "case_chain_valid": verify_entity_chain(db, "case", case.id),
            "transaction_events": events_for("transaction", transaction.id),
            "transaction_chain_valid": verify_entity_chain(db, "transaction", transaction.id),
        },
    }
    if radar is not None:
        package["radar"] = radar
        package["audit"]["radar_events"] = events_for(ALERT_ENTITY, radar["id"])
        package["audit"]["radar_chain_valid"] = verify_entity_chain(db, ALERT_ENTITY, radar["id"])
    canonical_package = json.dumps(
        jsonable_encoder(package), sort_keys=True, separators=(",", ":"), ensure_ascii=False
    )
    package["package_sha256"] = hashlib.sha256(canonical_package.encode("utf-8")).hexdigest()
    return package


@router.post("/moderation/cases/{case_id}/evidence", status_code=status.HTTP_201_CREATED)
def add_case_evidence(case_id: str, payload: EvidenceCreate, db: Session = Depends(get_db),
                      user: User = Depends(current_user)):
    case = db.scalar(select(ModerationCase).where(ModerationCase.id == case_id).with_for_update())
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    transaction = db.get(SaleTransaction, case.transaction_id)
    if user.role not in {"moderator", "admin"} and user.id not in {transaction.farmer_id, transaction.buyer_id}:
        raise HTTPException(status_code=403, detail="Only transaction participants can submit evidence")
    if case.status not in {"open", "reviewing"}:
        raise HTTPException(status_code=409, detail="Evidence submission is closed for this case")
    evidence = CaseEvidence(case_id=case.id, submitted_by=user.id,
                            evidence_type=payload.evidence_type, description=payload.description.strip())
    db.add(evidence)
    db.flush()
    record_event(db, entity_type="case", entity_id=case.id, actor_id=user.id,
                 event_type="evidence_submitted", payload={"evidence_id": evidence.id})
    db.commit()
    return evidence


@router.post("/moderation/cases/{case_id}/evidence-files", status_code=status.HTTP_201_CREATED)
async def upload_case_evidence_file(
    case_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    case = db.scalar(select(ModerationCase).where(
        ModerationCase.id == case_id
    ).with_for_update())
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    transaction = db.get(SaleTransaction, case.transaction_id)
    if user.role not in {"moderator", "admin"} and user.id not in {
        transaction.farmer_id, transaction.buyer_id,
    }:
        raise HTTPException(status_code=403, detail="Only transaction participants can submit evidence")
    if case.status not in {"open", "reviewing"}:
        raise HTTPException(status_code=409, detail="Evidence submission is closed for this case")

    safe_filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1]
    safe_filename = re.sub(r"[\x00-\x1f\x7f]", "", safe_filename).strip()
    if not safe_filename or len(safe_filename) > 255:
        raise HTTPException(status_code=422, detail="A valid file name of at most 255 characters is required")
    content_type = (file.content_type or "").split(";", 1)[0].strip().lower()
    signature = _EVIDENCE_FILE_SIGNATURES.get(content_type)
    if signature is None:
        raise HTTPException(status_code=415, detail="Evidence files must be PDF, JPEG, or PNG")
    content = await file.read(MAX_CASE_EVIDENCE_BYTES + 1)
    if len(content) > MAX_CASE_EVIDENCE_BYTES:
        raise HTTPException(status_code=413, detail="Evidence files are limited to 4 MiB")
    if not content.startswith(signature):
        raise HTTPException(status_code=415, detail="File content does not match its declared media type")

    evidence_id = new_id()
    object_key = f"case-evidence/{case.id}/{evidence_id}"
    digest = hashlib.sha256(content).hexdigest()
    try:
        store_evidence_object(key=object_key, body=content, content_type=content_type, sha256=digest)
    except EvidenceStorageUnavailable:
        raise HTTPException(status_code=503, detail="Private evidence storage is unavailable") from None

    try:
        evidence = CaseEvidence(
            id=evidence_id,
            case_id=case.id,
            submitted_by=user.id,
            evidence_type="file",
            description=f"Uploaded file: {safe_filename}",
        )
        db.add(evidence)
        db.flush()
        file_record = CaseEvidenceFile(
            evidence_id=evidence.id,
            object_key=object_key,
            original_filename=safe_filename,
            content_type=content_type,
            size_bytes=len(content),
            sha256=digest,
        )
        db.add(file_record)
        db.flush()
        record_event(
            db,
            entity_type="case",
            entity_id=case.id,
            actor_id=user.id,
            event_type="evidence_file_submitted",
            payload={
                "evidence_id": evidence.id,
                "filename": safe_filename,
                "content_type": content_type,
                "size_bytes": len(content),
                "sha256": digest,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        try:
            delete_evidence_object(object_key)
        except EvidenceStorageUnavailable:
            pass
        raise
    return {
        "id": file_record.id,
        "evidence_id": evidence.id,
        "filename": file_record.original_filename,
        "content_type": file_record.content_type,
        "size_bytes": file_record.size_bytes,
        "sha256": file_record.sha256,
    }


@router.get("/moderation/evidence-files/{file_id}/download")
def create_case_evidence_download(file_id: str, db: Session = Depends(get_db),
                                  user: User = Depends(current_user)):
    file_record = db.get(CaseEvidenceFile, file_id)
    if file_record is None:
        raise HTTPException(status_code=404, detail="Evidence file not found")
    evidence = db.get(CaseEvidence, file_record.evidence_id)
    case = db.get(ModerationCase, evidence.case_id)
    transaction = db.get(SaleTransaction, case.transaction_id)
    if user.role not in {"moderator", "admin"} and user.id not in {
        transaction.farmer_id, transaction.buyer_id,
    }:
        raise HTTPException(status_code=403, detail="This evidence belongs to another account")
    try:
        download_url = create_evidence_download_url(
            key=file_record.object_key,
            filename=file_record.original_filename,
            content_type=file_record.content_type,
        )
    except EvidenceStorageUnavailable:
        raise HTTPException(status_code=503, detail="Private evidence storage is unavailable") from None
    return {"download_url": download_url, "expires_in_seconds": 300,
            "filename": file_record.original_filename, "sha256": file_record.sha256}


@router.post("/moderation/cases/{case_id}/decision")
def decide_case(case_id: str, payload: CaseDecision, db: Session = Depends(get_db),
                user: User = Depends(require_roles("moderator", "admin"))):
    case = db.scalar(select(ModerationCase).where(ModerationCase.id == case_id).with_for_update())
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    if case.status not in {"open", "reviewing"}:
        raise HTTPException(status_code=409, detail="Case has already been decided")
    if case.source == "radar" and not neutral_note(payload.reason):
        raise HTTPException(422, "Use neutral wording for Radar review")
    case.status = "reviewing" if payload.decision == "needs_more_information" else "resolved"
    case.decision = payload.decision
    case.decision_reason = payload.reason.strip()
    case.reviewed_by = user.id
    case.reviewed_at = datetime.now(timezone.utc)
    record_event(db, entity_type="case", entity_id=case.id, actor_id=user.id,
                 event_type="case_decided", payload={"decision": case.decision, "reason": case.decision_reason})
    transaction = db.get(SaleTransaction, case.transaction_id)
    for participant in (transaction.farmer_id, transaction.buyer_id):
        _notify(db, participant, "Moderation decision recorded", f"A decision was recorded for case {case.id}.")
    db.commit()
    return _case_payload(db, case)


@router.post("/moderation/cases/{case_id}/appeal", status_code=status.HTTP_201_CREATED)
def appeal_case(case_id: str, payload: AppealCreate, db: Session = Depends(get_db),
                user: User = Depends(current_user)):
    case = db.scalar(select(ModerationCase).where(ModerationCase.id == case_id).with_for_update())
    if case is None:
        raise HTTPException(status_code=404, detail="Case not found")
    transaction = db.get(SaleTransaction, case.transaction_id)
    if user.id not in {transaction.farmer_id, transaction.buyer_id}:
        raise HTTPException(status_code=403, detail="Only transaction participants can appeal")
    if case.status != "resolved":
        raise HTTPException(status_code=409, detail="Only resolved cases can be appealed")
    if db.scalar(select(CaseAppeal).where(CaseAppeal.case_id == case.id)):
        raise HTTPException(status_code=409, detail="An appeal has already been submitted for this case")
    appeal = CaseAppeal(case_id=case.id, appellant_id=user.id, reason=payload.reason.strip(), status="pending")
    db.add(appeal)
    db.flush()
    record_event(db, entity_type="case", entity_id=case.id, actor_id=user.id,
                 event_type="appeal_submitted", payload={"appeal_id": appeal.id})
    db.commit()
    return appeal


@router.post("/alerts/{alert_id}/appeal", status_code=status.HTTP_201_CREATED)
def appeal_alert(alert_id: str, payload: AppealCreate, db: Session = Depends(get_db),
                 user: User = Depends(require_roles("buyer"))):
    rows = stored_alerts(db, alert_id, include_cleared=True)
    if not rows or "transaction_id" not in rows[0]:
        raise HTTPException(404, "Appealable lot alert not found")
    transaction = db.get(SaleTransaction, rows[0]["transaction_id"])
    if transaction is None or transaction.buyer_id != user.id:
        raise HTTPException(404, "Appealable lot alert not found")
    case = db.scalar(select(ModerationCase).where(ModerationCase.transaction_id == transaction.id))
    if case is None:
        raise HTTPException(409, "A moderator must resolve a linked case before it can be appealed")
    return appeal_case(case.id, payload, db, user)


@router.post("/moderation/cases/{case_id}/appeal/decision")
def decide_appeal(case_id: str, payload: AppealDecision, db: Session = Depends(get_db),
                  user: User = Depends(require_roles("moderator", "admin"))):
    appeal = db.scalar(select(CaseAppeal).where(CaseAppeal.case_id == case_id).with_for_update())
    if appeal is None:
        raise HTTPException(status_code=404, detail="Appeal not found")
    if appeal.status != "pending":
        raise HTTPException(status_code=409, detail="Appeal has already been decided")
    appeal.status = "upheld" if payload.upheld else "rejected"
    appeal.decision_reason = payload.reason.strip()
    appeal.reviewed_by = user.id
    appeal.reviewed_at = datetime.now(timezone.utc)
    record_event(db, entity_type="case", entity_id=case_id, actor_id=user.id,
                 event_type="appeal_decided", payload={"status": appeal.status, "reason": appeal.decision_reason})
    _notify(db, appeal.appellant_id, "Appeal decision recorded", f"A decision was recorded for appeal {appeal.id}.")
    db.commit()
    return appeal


@router.post("/knowledge/documents", status_code=status.HTTP_201_CREATED)
def add_knowledge_document(
    payload: KnowledgeDocumentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("moderator", "authority", "admin")),
):
    content = payload.content.strip()
    document = KnowledgeDocument(
        title=payload.title.strip(),
        language=payload.language,
        content=content,
        content_sha256=hashlib.sha256(content.encode("utf-8")).hexdigest(),
        source_label=payload.source_label.strip(),
        source_uri=payload.source_uri,
        synthetic=payload.synthetic,
        is_verified=False,
        is_public=False,
        created_by=user.id,
    )
    db.add(document)
    db.flush()
    record_event(
        db,
        entity_type="knowledge_document",
        entity_id=document.id,
        actor_id=user.id,
        event_type="knowledge_document_ingested",
        payload={"content_sha256": document.content_sha256, "source_label": document.source_label},
    )
    db.commit()
    return document


@router.post("/knowledge/documents/{document_id}/publish")
def publish_knowledge_document(
    document_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin")),
):
    document = db.scalar(select(KnowledgeDocument).where(
        KnowledgeDocument.id == document_id
    ).with_for_update())
    if document is None:
        raise HTTPException(status_code=404, detail="Knowledge document not found")
    if document.source_uri is None:
        raise HTTPException(status_code=409, detail="A source URI is required before publication")
    if document.is_public:
        raise HTTPException(status_code=409, detail="Knowledge document is already published")
    document.is_verified = True
    document.is_public = True
    document.verified_by = user.id
    document.verified_at = datetime.now(timezone.utc)
    record_event(
        db,
        entity_type="knowledge_document",
        entity_id=document.id,
        actor_id=user.id,
        event_type="knowledge_document_published",
        payload={"content_sha256": document.content_sha256, "source_uri": document.source_uri},
    )
    db.commit()
    return {"id": document.id, "is_public": document.is_public, "is_verified": document.is_verified,
            "verified_at": document.verified_at, "content_sha256": document.content_sha256}


@router.get("/assistant/answer")
async def retrieve_answer_evidence(
    question: str = Query(min_length=2, max_length=500),
    top_k: int = Query(default=5, ge=1, le=5),
    db: Session = Depends(get_db),
):
    citations = retrieve_public_evidence(db, question, limit=top_k)
    generated = await generate_grounded_answer(question, citations)
    if generated is not None:
        return generated
    return {
        "mode": "retrieval_only",
        "answer": None,
        "message": "Review these source excerpts; no language model generated an answer." if citations
                   else "No published, verified source passages matched this question.",
        "evidence_count": len(citations),
        "citations": citations,
    }

