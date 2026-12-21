"""Account controls, device revocation and human review."""

import re
import secrets
from datetime import timedelta
from io import BytesIO
from typing import Literal

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errors import Problem
from app.identity import now, utc
from app.models import (
    IdempotencyRecord,
    Notification,
    Outbox,
    PasswordResetChallenge,
    PhoneVerificationChallenge,
    RefreshSession,
    User,
    new_id,
)
from app.safety import scan_text
from app.security import current_user, require_roles, verify_password
from app.services.audit import record_event

router = APIRouter()
reviewer = require_roles("admin", "moderator")
COOKIE = "mh_refresh"
COOKIE_PATH = "/api/v1/auth"
STAFF = {"admin", "moderator", "authority"}


def approved_buyer(user: User = Depends(require_roles("buyer"))):
    if user.buyer_status != "approved" or not user.phone_verified:
        raise Problem(403, "BUYER_NOT_APPROVED")
    return user


def browser_request(request):
    if request.headers.get("X-Requested-With") != "matirhat":
        return False
    if request.headers.get("origin") not in settings.allowed_origins:
        raise HTTPException(403)
    return True


def issue_cookie(response, auth):
    response.set_cookie(
        COOKIE,
        auth.refresh_token,
        path=COOKIE_PATH,
        httponly=True,
        secure=settings.env != "dev",
        samesite="strict",
        max_age=30 * 86400,
    )
    auth.refresh_token = None


def revoke(db, user, sid=None):
    query = update(RefreshSession).where(
        RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None)
    )
    if sid:
        query = query.where(RefreshSession.family_id == sid)
    else:
        user.token_version += 1
    return db.execute(query.values(revoked_at=now())).rowcount


def log(db, user, actor, event, **payload):
    record_event(
        db, entity_type="user", entity_id=user.id, actor_id=actor.id, event_type=event, payload=payload
    )


@router.get("/auth/sessions")
def sessions(request: Request, db: Session = Depends(get_db), user: User = Depends(current_user)):
    active = db.scalars(
        select(RefreshSession)
        .where(
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > now(),
        )
        .order_by(RefreshSession.created_at.desc())
    )
    return [
        {
            "id": row.family_id,
            "device": row.device or "Browser",
            "last_seen": utc(row.last_seen_at or row.created_at),
            "current": row.family_id == request.state.sid,
        }
        for row in active
    ]


@router.delete("/auth/sessions/{sid}", status_code=204)
def close_session(
    sid: str,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    if not revoke(db, user, sid):
        raise HTTPException(404)
    if sid == request.state.sid:
        response.delete_cookie(COOKIE, path=COOKIE_PATH)
    log(db, user, user, "session_revoked")
    db.commit()


@router.post("/auth/logout-all", status_code=204)
def close_all(response: Response, db: Session = Depends(get_db), user: User = Depends(current_user)):
    revoke(db, user)
    log(db, user, user, "sessions_revoked")
    db.commit()
    response.delete_cookie(COOKIE, path=COOKIE_PATH)


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    handle: str = Field(default="", pattern="^[a-z0-9-]{3,24}$")
    language: Literal["bn", "en"] = "bn"
    show_district: bool = False
    show_role: bool = False
    verified_replies: bool = True

    @field_validator("handle")
    @classmethod
    def safe_handle(cls, value):
        if re.search(r"\d{6}", value.replace("-", "")) or scan_text(value):
            raise ValueError("Choose another handle")
        return value


@router.get("/me")
def profile(user: User = Depends(current_user)):
    return {
        **{k: getattr(user, k) for k in Profile.model_fields},
        "district_id": user.district_id,
        "role": user.role,
        "buyer_status": user.buyer_status,
        "appealed": bool(user.appealed),
        "delete_after": utc(user.delete_after) if user.delete_after else None,
        "has_avatar": bool(user.avatar),
    }


def locked(db, uid):
    row = db.scalar(
        select(User)
        .where(User.id == uid, User.deleted_at.is_(None))
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if not row or (row.delete_after and utc(row.delete_after) <= now()):
        raise HTTPException(404)
    return row


@router.patch("/me")
def change_profile(payload: Profile, db: Session = Depends(get_db), user: User = Depends(current_user)):
    user = locked(db, user.id)
    if payload.handle and user.handle != payload.handle:
        if user.handle_changed_at and utc(user.handle_changed_at) + timedelta(days=30) > now():
            raise HTTPException(429)
        user.handle_changed_at = now()
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409) from None
    return profile(user)


@router.post("/me/avatar", status_code=201)
def avatar(
    file: UploadFile = File(..., json_schema_extra={"format": "binary"}),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    content = file.file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(413)
    try:
        with Image.open(BytesIO(content), formats=["JPEG", "PNG", "WEBP"]) as image:
            if image.width * image.height > 16000000:
                raise HTTPException(413)
            if getattr(image, "is_animated", False):
                raise HTTPException(415)
            image.thumbnail((400, 400))
            pixels = ImageOps.exif_transpose(image).convert("RGB")
            pixels.info.clear()
            buf = BytesIO()
            pixels.save(buf, format="WEBP", quality=80)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise HTTPException(415) from None
    locked(db, user.id).avatar = buf.getvalue()
    db.commit()
    return {"width": pixels.width, "height": pixels.height}


@router.get("/me/avatar")
def my_avatar(user: User = Depends(current_user)):
    if not user.avatar:
        raise HTTPException(404)
    return Response(user.avatar, media_type="image/webp", headers={"Cache-Control": "private, no-store"})


class Password(BaseModel):
    password: str = Field(min_length=1, max_length=128)


@router.post("/me/delete-request", status_code=202)
def schedule(payload: Password, db: Session = Depends(get_db), user: User = Depends(current_user)):
    user = locked(db, user.id)
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(403)
    if user.role == "admin":
        raise HTTPException(409, "Transfer administration before deletion")
    if not user.delete_after:
        user.delete_after = now() + timedelta(days=7)
        log(db, user, user, "deletion_requested")
        db.commit()
    return {"delete_after": utc(user.delete_after)}


def cancel_deletion(db, user):
    if user.delete_after:
        user.delete_after = None
        log(db, user, user, "deletion_cancelled")


@router.delete("/me/delete-request", status_code=204)
def cancel(db: Session = Depends(get_db), user: User = Depends(current_user)):
    cancel_deletion(db, locked(db, user.id))
    db.commit()


def erase_due(db, at=None):
    at = at or now()
    users = db.scalars(
        select(User)
        .where(User.delete_after <= at, User.deleted_at.is_(None))
        .limit(100)
        .with_for_update(skip_locked=True)
    ).all()
    for user in users:
        uid = user.id
        from app.models import CommunityAction, CommunityEntry, CommunityPhoto
        db.execute(delete(CommunityAction).where(CommunityAction.actor == uid))
        db.execute(delete(CommunityPhoto).where(CommunityPhoto.owner == uid))
        db.execute(update(CommunityEntry).where(CommunityEntry.author == uid).values(
            state="deleted", title="", body="", district=None, chip=None))
        for model in (RefreshSession, PasswordResetChallenge, PhoneVerificationChallenge, Notification):
            db.execute(delete(model).where(model.user_id == uid))
        db.execute(delete(IdempotencyRecord).where(IdempotencyRecord.actor_id == uid))
        log(db, user, user, "account_deleted", role=user.role)
        user.name, user.phone, user.password_hash = "Deleted user", "!" + secrets.token_hex(15), "!"
        user.phone_verified = False
        user.token_version += 1
        for key in (
            "staff_totp","staff_step","recovery_hashes",
            "identity_hash",
            "identity_cipher",
            "handle",
            "handle_changed_at",
            "district_id",
            "language",
            "avatar",
            "buyer_status",
            "first_reviewer",
            "pseudonym",
            "delete_after",
        ):
            setattr(user, key, None)
        user.deleted_at = at
    db.commit()
    return len(users)


class Review(BaseModel):
    decision: Literal["approve", "reject", "request_info", "suspend"]
    reason: Literal["market_check", "missing_details", "incorrect_details", "other"]


@router.get("/moderation/buyer-approvals")
def approvals(db: Session = Depends(get_db), staff: User = Depends(reviewer)):
    rows = db.scalars(
        select(User)
        .where(User.role == "buyer", User.phone_verified.is_(True), User.deleted_at.is_(None))
        .order_by(User.created_at)
    )
    return [
        {
            "id": u.id,
            "handle": u.handle,
            "district": u.district_id,
            "status": u.buyer_status or "pending",
            "reviewed_by_me": bool(u.first_reviewer and u.first_reviewer == staff.pseudonym),
            "second_review": bool(u.first_reviewer),
        }
        for u in rows
    ]


@router.post("/moderation/buyer-approvals/{uid}/decision")
def review(uid: str, payload: Review, db: Session = Depends(get_db), staff: User = Depends(reviewer)):
    user = locked(db, uid)
    if user.role != "buyer" or not user.phone_verified:
        raise HTTPException(404)
    action = payload.decision
    state = user.buyer_status or "pending"
    if state != ("approved" if action == "suspend" else "pending"):
        raise HTTPException(409)
    if action == "approve":
        count = db.scalar(
            select(func.count(User.id)).where(
                User.district_id == user.district_id, User.role == "buyer", User.buyer_status == "approved"
            )
        )
        if user.first_reviewer and staff.pseudonym == user.first_reviewer:
            raise HTTPException(409)
        if not user.first_reviewer and count < settings.dual_review_limit:
            if not staff.pseudonym:
                staff.pseudonym = new_id()
            user.first_reviewer = staff.pseudonym
            log(db, user, staff, "buyer_first_review", reason=payload.reason)
            db.commit()
            return {"status": "pending"}
    user.first_reviewer = None
    user.buyer_status = {
        "approve": "approved",
        "reject": "rejected",
        "request_info": "info_requested",
        "suspend": "suspended",
    }[action]
    log(db, user, staff, "buyer_" + user.buyer_status, reason=payload.reason)
    nid = new_id()
    db.add(Notification(id=nid, user_id=uid, title="Buyer review", message=user.buyer_status))
    db.add(
        Outbox(
            topic="notification.created", dedupe_key="notification:" + nid, payload={"notification_id": nid}
        )
    )
    db.commit()
    return {"status": user.buyer_status}


@router.post("/me/buyer-appeal")
def appeal(db: Session = Depends(get_db), user: User = Depends(require_roles("buyer"))):
    user = locked(db, user.id)
    if user.buyer_status in {"rejected", "suspended"} and not user.appealed:
        user.appealed = True
    elif user.buyer_status != "info_requested":
        raise HTTPException(409)
    user.buyer_status = "pending"
    log(db, user, user, "buyer_resubmitted")
    db.commit()
    return {"status": "pending"}


class RoleAssignment(BaseModel):
    role: Literal["authority", "moderator"]


@router.get("/admin/users")
def users(db: Session = Depends(get_db), admin: User = Depends(require_roles("admin"))):
    return [
        {"id": u.id, "handle": u.handle, "role": u.role}
        for u in db.scalars(
            select(User)
            .where(User.deleted_at.is_(None), User.phone_verified.is_(True))
            .order_by(User.created_at)
        )
    ]


@router.post("/admin/users/{uid}/role")
def assign(
    uid: str,
    payload: RoleAssignment,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    user = locked(db, uid)
    if (
        not user.phone_verified
        or user.role not in {"consumer", "moderator", "authority"}
        or user.delete_after
    ):
        raise HTTPException(409)
    previous = user.role
    user.role = payload.role
    revoke(db, user)
    log(db, user, admin, "role_changed", previous=previous, role=user.role)
    db.commit()
    return {"role": user.role}
