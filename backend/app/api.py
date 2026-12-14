from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import hmac
import json
import re
import secrets

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile, status
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.config import settings
from app.models import (
    CaseAppeal,
    CaseEvidence,
    CaseEvidenceFile,
    DiscussionComment,
    DiscussionPost,
    InventoryLot,
    KnowledgeDocument,
    LoginAttempt,
    MarketObservation,
    ModerationCase,
    Notification,
    PasswordResetChallenge,
    PhoneVerificationChallenge,
    RefreshSession,
    ProductionCost,
    SaleTransaction,
    StockMovement,
    User,
    new_id,
)
from app.schemas import (
    AppealCreate,
    AppealDecision,
    AuthResponse,
    BuyerOption,
    CaseCreate,
    CaseDecision,
    ConfirmationRequest,
    DeclarationCreate,
    DiscussionAuthor,
    DiscussionCommentCreate,
    DiscussionCommentResponse,
    DiscussionPostCreate,
    DiscussionPostResponse,
    DiscussionThreadResponse,
    EvidenceCreate,
    KnowledgeDocumentCreate,
    LoginRequest,
    MarketBandResponse,
    MarketObservationCreate,
    MarketObservationResponse,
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
from app.security import create_access_token, current_user, hash_password, require_roles, verify_password
from app.services.audit import record_event, verify_entity_chain
from app.services.evidence_storage import (
    EvidenceStorageUnavailable,
    create_evidence_download_url,
    delete_evidence_object,
    store_evidence_object,
)
from app.services.llm import generate_grounded_answer
from app.services.market_band import compute_market_band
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
MAX_CASE_EVIDENCE_BYTES = 4 * 1024 * 1024
REFRESH_TOKEN_TTL_DAYS = 30
REFRESH_FAMILY_TTL_DAYS = 90
_EVIDENCE_FILE_SIGNATURES = {
    "application/pdf": b"%PDF-",
    "image/jpeg": b"\xff\xd8\xff",
    "image/png": b"\x89PNG\r\n\x1a\n",
}


def _notify(db: Session, user_id: str, title: str, message: str) -> None:
    db.add(Notification(user_id=user_id, title=title, message=message))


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
    production_registration = settings.app_env == "production"
    if production_registration:
        now = datetime.now(timezone.utc)
        client_ip = request.client.host if request.client else "unknown"
        phone_hash = _enforce_otp_request_limit(
            db, phone=phone, client_ip=client_ip, scope="verify-phone", now=now,
        )
    user = User(name=payload.name.strip(), phone=phone, password_hash=hash_password(payload.password),
                role=payload.role, phone_verified=not production_registration)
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
    password_valid = verify_password(payload.password, user.password_hash if user is not None else None)
    if user is None or not password_valid:
        _record_login_failure(db, buckets, now)
        raise HTTPException(status_code=401, detail="Phone number or password is incorrect")
    if settings.app_env == "production" and not user.phone_verified:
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
    if user is None or (settings.app_env == "production" and not user.phone_verified):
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
    return db.scalars(select(User).where(User.role == "buyer").order_by(User.name)).all()


@router.get("/prices/fair-range", response_model=PriceRangeResponse)
def fair_range(
    district: str = Query(min_length=2, max_length=80),
    upazila: str = Query(min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    db: Session = Depends(get_db),
):
    config = db.scalar(
        select(ProductionCost).where(
            ProductionCost.crop == crop,
            ProductionCost.district == district,
            ProductionCost.upazila == upazila,
        )
    )
    if config is None:
        raise HTTPException(status_code=404, detail="No price calculation inputs are available for this location")
    base = config.cost_per_kg * (Decimal("1") + config.margin_rate)
    minimum = (base * (Decimal("1") - config.range_rate)).quantize(Decimal("0.01"))
    maximum = (base * (Decimal("1") + config.range_rate)).quantize(Decimal("0.01"))
    observations = db.scalars(
        select(MarketObservation)
        .where(
            MarketObservation.crop == crop,
            MarketObservation.district == district,
            MarketObservation.upazila == upazila,
        )
        .order_by(MarketObservation.observed_at.desc())
        .limit(10)
    ).all()
    return PriceRangeResponse(
        crop=crop,
        district=district,
        upazila=upazila,
        minimum=minimum,
        maximum=maximum,
        production_cost_per_kg=config.cost_per_kg,
        methodology="Production cost × (1 + configured margin), with a configured symmetric range. This is guidance, not a validated or mandatory price.",
        market_observations=[
            {
                "market": item.market,
                "price_per_kg": item.price_per_kg,
                "source": item.source_label,
                "observed_at": item.observed_at,
                "simulated": item.simulated,
            }
            for item in observations
        ],
        source_label=config.source_label,
        simulated=config.simulated or any(item.simulated for item in observations),
        updated_at=config.updated_at,
        cost_floor=base.quantize(Decimal("0.01")),
        market_band=MarketBandResponse(
            **compute_market_band(db, district=district, crop=crop, upazila=upazila)
        ),
    )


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
        db.add(config)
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
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("farmer")),
):
    buyer = db.get(User, payload.buyer_id)
    if buyer is None or buyer.role != "buyer":
        raise HTTPException(status_code=404, detail="Buyer account not found")
    transaction = SaleTransaction(
        farmer_id=user.id,
        buyer_id=buyer.id,
        crop=payload.crop.strip(),
        quantity_kg=payload.quantity_kg,
        price_per_kg=payload.price_per_kg,
        district=payload.district.strip(),
        upazila=payload.upazila.strip(),
        sale_date=datetime.combine(payload.sale_date, time.min, tzinfo=timezone.utc),
        notes=payload.notes,
        status="pending",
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
        },
    )
    _notify(db, buyer.id, "Sale confirmation requested", f"Farmer {user.name} submitted sale {transaction.id} for your review.")
    db.commit()
    return transaction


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
    _notify(db, transaction.farmer_id, "Buyer response received", f"Buyer {user.name} {('confirmed' if payload.confirm else 'disputed')} sale {transaction.id}.")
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


@router.get("/inventory/lots")
def list_lots(db: Session = Depends(get_db), user: User = Depends(current_user)):
    query = select(InventoryLot)
    if user.role == "buyer":
        query = query.where(InventoryLot.buyer_id == user.id)
    elif user.role not in {"moderator", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient role")
    return db.scalars(query.order_by(InventoryLot.created_at.desc())).all()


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


@router.get("/public/market-summary")
def public_market_summary(
    district: str = Query(min_length=2, max_length=80),
    crop: str = Query(default="onion", min_length=2, max_length=80),
    db: Session = Depends(get_db),
):
    """Publish coarse aggregates with one bounded contribution per farmer and location."""
    ranked_sales = select(
        SaleTransaction.upazila.label("upazila"),
        SaleTransaction.farmer_id.label("farmer_id"),
        SaleTransaction.price_per_kg.label("price_per_kg"),
        SaleTransaction.quantity_kg.label("quantity_kg"),
        func.row_number().over(
            partition_by=(SaleTransaction.upazila, SaleTransaction.farmer_id),
            order_by=(SaleTransaction.created_at.asc(), SaleTransaction.id.asc()),
        ).label("contribution_rank"),
    ).where(
            SaleTransaction.status == "confirmed",
            SaleTransaction.district == district,
            SaleTransaction.crop == crop,
        ).subquery()
    rows = db.execute(
        select(ranked_sales.c.upazila, ranked_sales.c.farmer_id,
               ranked_sales.c.price_per_kg, ranked_sales.c.quantity_kg)
        .where(ranked_sales.c.contribution_rank == 1)
        .order_by(ranked_sales.c.upazila, ranked_sales.c.farmer_id)
    ).all()
    grouped: dict[str, list[tuple[Decimal, Decimal]]] = {}
    for upazila, _farmer_id, price, quantity in rows:
        grouped.setdefault(upazila, []).append((Decimal(str(price)), Decimal(str(quantity))))
    summaries = []
    for upazila, contributions in grouped.items():
        # The window selects one sale per farmer, so each item is one distinct contributor.
        count = len(contributions)
        if count < 5:
            continue
        average_price = sum((price for price, _quantity in contributions), Decimal("0")) / count
        total_quantity = sum(
            (min(quantity, PUBLIC_FARMER_QUANTITY_CAP_KG) for _price, quantity in contributions),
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
            "transaction_count_band": count_band,
            "average_price_per_kg": float(rounded_price),
            "total_quantity_band": quantity_band,
        })
    return {
        "district": district,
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
        if (sale.price_per_kg < reference * PRICE_OUTLIER_LOW_RATIO
                or sale.price_per_kg > reference * PRICE_OUTLIER_HIGH_RATIO):
            flags.append({
                "type": "price_outlier",
                "entity_type": "transaction",
                "entity_id": sale.id,
                "moderation_case_id": case_ids.get(sale.id),
                "explanation": "Reported price is below 50% or above 200% of the configured cost-plus-margin reference.",
                "observed_price_per_kg": sale.price_per_kg,
                "reference_price_per_kg": reference.quantize(Decimal("0.01")),
                "simulated_reference": config.simulated,
                "threshold": {
                    "lower_ratio_exclusive": float(PRICE_OUTLIER_LOW_RATIO),
                    "upper_ratio_exclusive": float(PRICE_OUTLIER_HIGH_RATIO),
                },
                "requires_human_review": True,
            })

    velocity = db.execute(
        select(SaleTransaction.farmer_id, func.count(SaleTransaction.id))
        .where(SaleTransaction.created_at >= now - timedelta(hours=24))
        .group_by(SaleTransaction.farmer_id)
        .having(func.count(SaleTransaction.id) > FARMER_VELOCITY_LIMIT)
    ).all()
    for farmer_id, count in velocity:
        flags.append({
            "type": "high_transaction_velocity",
            "entity_type": "user",
            "entity_id": farmer_id,
            "transaction_count_24h": count,
            "threshold_exclusive": FARMER_VELOCITY_LIMIT,
            "explanation": "More than five sale records were submitted by this farmer in a rolling 24-hour period.",
            "requires_human_review": True,
        })

    repeated_terms = db.execute(
        select(
            SaleTransaction.farmer_id,
            SaleTransaction.buyer_id,
            SaleTransaction.crop,
            SaleTransaction.quantity_kg,
            SaleTransaction.price_per_kg,
            func.count(SaleTransaction.id),
        )
        .where(SaleTransaction.created_at >= now - timedelta(hours=24))
        .group_by(
            SaleTransaction.farmer_id,
            SaleTransaction.buyer_id,
            SaleTransaction.crop,
            SaleTransaction.quantity_kg,
            SaleTransaction.price_per_kg,
        )
        .having(func.count(SaleTransaction.id) > REPEATED_TERMS_LIMIT)
    ).all()
    for farmer_id, buyer_id, crop, quantity, price, count in repeated_terms:
        flags.append({
            "type": "repeated_sale_terms",
            "entity_type": "user",
            "entity_id": farmer_id,
            "buyer_id": buyer_id,
            "crop": crop,
            "quantity_kg": quantity,
            "price_per_kg": price,
            "transaction_count_24h": count,
            "threshold_exclusive": REPEATED_TERMS_LIMIT,
            "explanation": "More than three sales between this farmer and buyer share the same crop, quantity, and price in 24 hours; repeated terms can be legitimate and require contextual review.",
            "requires_human_review": True,
        })

    overdue_lots = db.scalars(
        select(InventoryLot).where(
            InventoryLot.purpose.is_not(None),
            InventoryLot.expected_release_date < now,
            InventoryLot.remaining_quantity_kg > 0,
        )
    ).all()
    for lot in overdue_lots:
        flags.append({
            "type": "declared_stock_past_release_date",
            "entity_type": "lot",
            "entity_id": lot.id,
            "moderation_case_id": case_ids.get(lot.transaction_id),
            "remaining_quantity_kg": lot.remaining_quantity_kg,
            "expected_release_date": lot.expected_release_date,
            "explanation": "A declared release date has passed while the lot still has reported stock.",
            "requires_human_review": True,
        })
    return {
        "method": "fixed pilot price multipliers, 24-hour transaction velocity and repeated-term counts, and declared stock release dates",
        "calibration_status": "heuristic thresholds; not statistically validated",
        "flags": flags,
        "automated_decision": False,
    }


def _case_payload(db: Session, case: ModerationCase) -> dict:
    return {
        "id": case.id,
        "transaction_id": case.transaction_id,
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


# --- Community discussion -----------------------------------------------------
#
# The community space is open to every authenticated participant: farmers,
# buyers, moderators, authorities and admins. Posts are attributed but never
# expose contact details, so the space stays useful without leaking personal
# data the way the public market pages deliberately avoid.


def _discussion_author(user: User) -> DiscussionAuthor:
    return DiscussionAuthor(id=user.id, name=user.name, role=user.role)


def _post_response(post: DiscussionPost, author: User, comment_count: int) -> DiscussionPostResponse:
    return DiscussionPostResponse(
        id=post.id,
        title=post.title,
        body=post.body,
        category=post.category,
        district=post.district,
        upazila=post.upazila,
        crop=post.crop,
        author=_discussion_author(author),
        comment_count=comment_count,
        created_at=post.created_at,
    )


@router.get("/discussion/posts", response_model=list[DiscussionPostResponse])
def list_discussion_posts(
    category: str | None = Query(default=None, max_length=40),
    district: str | None = Query(default=None, max_length=80),
    crop: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """List community threads visible to any signed-in participant."""
    statement = select(DiscussionPost)
    if category:
        statement = statement.where(DiscussionPost.category == category)
    if district:
        statement = statement.where(DiscussionPost.district == district)
    if crop:
        statement = statement.where(DiscussionPost.crop == crop)
    statement = statement.order_by(DiscussionPost.created_at.desc(), DiscussionPost.id.desc()).limit(limit)
    posts = db.scalars(statement).all()

    counts = dict(
        db.execute(
            select(DiscussionComment.post_id, func.count(DiscussionComment.id)).group_by(
                DiscussionComment.post_id
            )
        ).all()
    )
    authors = {author.id: author for author in db.scalars(select(User)).all()}
    results = []
    for post in posts:
        author = authors.get(post.author_id)
        if author is None:
            continue
        results.append(_post_response(post, author, counts.get(post.id, 0)))
    return results


@router.post(
    "/discussion/posts",
    response_model=DiscussionPostResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_discussion_post(
    payload: DiscussionPostCreate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Open a new community thread. Every participant may do this."""
    post = DiscussionPost(
        title=payload.title,
        body=payload.body,
        author_id=user.id,
        category=payload.category,
        district=payload.district,
        upazila=payload.upazila,
        crop=payload.crop,
    )
    db.add(post)
    db.flush()
    record_event(
        db,
        entity_type="discussion_post",
        entity_id=post.id,
        actor_id=user.id,
        event_type="discussion_post_created",
        payload={"category": post.category, "district": post.district, "crop": post.crop},
    )
    db.commit()
    return _post_response(post, user, 0)


@router.get("/discussion/posts/{post_id}", response_model=DiscussionThreadResponse)
def get_discussion_thread(
    post_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Return one thread with its replies."""
    post = db.get(DiscussionPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Discussion post not found")
    author = db.get(User, post.author_id)
    if author is None:
        raise HTTPException(status_code=404, detail="Discussion post not found")
    comments = db.scalars(
        select(DiscussionComment)
        .where(DiscussionComment.post_id == post_id)
        .order_by(DiscussionComment.created_at.asc(), DiscussionComment.id.asc())
    ).all()
    authors = {comment.author_id: db.get(User, comment.author_id) for comment in comments}
    return DiscussionThreadResponse(
        post=_post_response(post, author, len(comments)),
        comments=[
            DiscussionCommentResponse(
                id=comment.id,
                post_id=comment.post_id,
                body=comment.body,
                author=_discussion_author(authors[comment.author_id]),
                created_at=comment.created_at,
            )
            for comment in comments
            if authors.get(comment.author_id) is not None
        ],
    )


@router.post(
    "/discussion/posts/{post_id}/comments",
    response_model=DiscussionCommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_discussion_comment(
    post_id: str,
    payload: DiscussionCommentCreate,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Reply to an existing community thread."""
    post = db.get(DiscussionPost, post_id)
    if post is None:
        raise HTTPException(status_code=404, detail="Discussion post not found")
    comment = DiscussionComment(post_id=post_id, author_id=user.id, body=payload.body)
    db.add(comment)
    db.flush()
    record_event(
        db,
        entity_type="discussion_post",
        entity_id=post_id,
        actor_id=user.id,
        event_type="discussion_comment_created",
        payload={"comment_id": comment.id},
    )
    db.commit()
    return DiscussionCommentResponse(
        id=comment.id,
        post_id=comment.post_id,
        body=comment.body,
        author=_discussion_author(user),
        created_at=comment.created_at,
    )


# --- Price trend --------------------------------------------------------------


@router.get("/prices/trend")
def price_trend(
    district: str = Query(default="Faridpur", max_length=80),
    upazila: str = Query(default="Faridpur Sadar", max_length=80),
    crop: str = Query(default="onion", max_length=80),
    days: int = Query(default=30, ge=7, le=365),
    db: Session = Depends(get_db),
):
    """Return the observed price history used by the trend graph.

    The series is built from recorded market observations and confirmed sales.
    It is descriptive history, not a forecast.
    """
    since = datetime.now(timezone.utc) - timedelta(days=days)
    since_date = since.date()
    observations = db.scalars(
        select(MarketObservation)
        .where(
            MarketObservation.district == district,
            MarketObservation.upazila == upazila,
            MarketObservation.crop == crop,
        )
        .order_by(MarketObservation.observed_at.asc())
    ).all()

    sales = db.scalars(
        select(SaleTransaction)
        .where(
            SaleTransaction.district == district,
            SaleTransaction.upazila == upazila,
            SaleTransaction.crop == crop,
            SaleTransaction.status == "confirmed",
        )
        .order_by(SaleTransaction.sale_date.asc())
    ).all()

    by_day: dict[str, list[float]] = {}
    sources: dict[str, list[str]] = {}
    simulated_flags: dict[str, bool] = {}

    def _add(day: str, price: float, source: str, simulated: bool) -> None:
        by_day.setdefault(day, []).append(price)
        sources.setdefault(day, []).append(source)
        simulated_flags[day] = simulated_flags.get(day, False) or simulated

    for observation in observations:
        # SQLite returns naive timestamps, so compare on the calendar day
        # rather than on the instant.
        observed_at = observation.observed_at
        if observed_at.tzinfo is not None:
            observed_at = observed_at.astimezone(timezone.utc)
        if observed_at.date() < since_date:
            continue
        day = observed_at.date().isoformat()
        _add(day, float(observation.price_per_kg), observation.source_label, observation.simulated)

    for sale in sales:
        # sale_date is a date column, but some drivers hand back a datetime.
        # datetime subclasses date, so check the datetime case first.
        sale_day = sale.sale_date
        if isinstance(sale_day, datetime):
            sale_day = sale_day.date()
        if sale_day < since_date:
            continue
        day = sale_day.isoformat()
        _add(day, float(sale.price_per_kg), "Confirmed farmer sale", False)

    points = []
    for day in sorted(by_day):
        prices = by_day[day]
        points.append(
            {
                "date": day,
                "minimum": round(min(prices), 2),
                "maximum": round(max(prices), 2),
                "average": round(sum(prices) / len(prices), 2),
                "observation_count": len(prices),
                "source_label": ", ".join(sorted(set(sources.get(day, [])))),
                "simulated": simulated_flags.get(day, False),
            }
        )

    return {
        "crop": crop,
        "district": district,
        "upazila": upazila,
        "window_days": days,
        "points": points,
        "source_label": (
            "Market observations and confirmed farmer sales"
            if points
            else "No observations recorded for this location yet"
        ),
        "simulated": any(point["simulated"] for point in points),
        "is_forecast": False,
    }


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

