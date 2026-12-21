from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.models import User, RefreshSession
from app.identity import expired, utc
from sqlalchemy import select


password_hasher = PasswordHasher()
bearer_scheme = HTTPBearer(auto_error=False)
_DUMMY_PASSWORD_HASH = password_hasher.hash("not-a-real-account-password")


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    missing_account = password_hash is None
    password_hash = password_hash or _DUMMY_PASSWORD_HASH
    try:
        valid = password_hasher.verify(password_hash, password)
        return valid and not missing_account
    except (VerifyMismatchError, InvalidHashError):
        return False


def create_access_token(user: User, sid: str | None = None) -> str:
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_expire_minutes)
    return jwt.encode(
        {"sub": user.id, "role": user.role, "ver": user.token_version, "exp": expires,
         "sid": sid, "iat": datetime.now(timezone.utc), "buyer_status": user.buyer_status},
        settings.secret_key,
        algorithm="HS256",
    )


def current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Valid authentication is required")
    if credentials is None:
        raise unauthorized
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.secret_key,
            algorithms=["HS256"],
            options={"require": ["exp", "sub"]},
        )
        user_id = payload.get("sub")
    except jwt.InvalidTokenError:
        raise unauthorized from None
    user = db.get(User, user_id)
    if user is None or expired(user) or payload.get("ver", 0) != user.token_version:
        raise unauthorized
    from app.mfa import required
    if required(user) and not user.staff_totp:
        raise unauthorized
    sid = payload.get("sid")
    request.state.sid = sid
    if sid:
        now = datetime.now(timezone.utc)
        session = db.scalar(select(RefreshSession).where(
            RefreshSession.family_id == sid, RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None), RefreshSession.expires_at > now))
        if not session:
            raise unauthorized
        seen = utc(session.last_seen_at or session.created_at)
        if user.role in {"moderator", "authority", "admin"} and now - seen > timedelta(minutes=30):
            raise unauthorized
        if now - seen > timedelta(minutes=1):
            session.last_seen_at = now
            db.commit()
    request.state.role = user.role
    return user


def require_roles(*roles: str):
    def dependency(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient role")
        return user

    return dependency

