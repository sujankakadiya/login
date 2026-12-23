"""Authentication dependencies and session/user resolution."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import RevokedToken, User, ensure_utc
from backend.security import decode_access_token, settings


def get_token_payload_from_request(request: Request, db: Session) -> dict:
    """Extract and validate JWT from the HttpOnly cookie and ensure it has not been revoked."""
    token = request.cookies.get(settings.auth_cookie_name)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )

    payload = decode_access_token(token)
    jti = payload.get("jti")
    if jti:
        revoked = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
        if revoked is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has been logged out. Please log in again.",
            )
    return payload


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """Resolve the currently authenticated active user from the HttpOnly JWT cookie."""
    payload = get_token_payload_from_request(request, db)
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid session token.",
        ) from exc

    user = db.query(User).filter(User.id == user_id).first()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or inactive.",
        )

    if payload.get("tv") != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session invalidated due to security update. Please log in again.",
        )

    return user


def get_optional_user(request: Request, db: Session) -> User | None:
    """Return authenticated user if cookie is valid, otherwise None."""
    try:
        return get_current_user(request, db)
    except HTTPException:
        return None


def revoke_current_token(request: Request, db: Session) -> None:
    """Persist the current token JTI in revoked_tokens until its expiration."""
    token = request.cookies.get(settings.auth_cookie_name)
    if not token:
        return
    try:
        payload = decode_access_token(token)
    except HTTPException:
        return
    jti = payload.get("jti")
    exp = payload.get("exp")
    if not jti or not exp:
        return
    existing = db.query(RevokedToken).filter(RevokedToken.jti == jti).first()
    if existing is None:
        expires_at = datetime.fromtimestamp(int(exp), tz=timezone.utc)
        db.add(RevokedToken(jti=jti, expires_at=expires_at))
        db.commit()


def purge_expired_tokens(db: Session) -> None:
    """Opportunistically clean expired revoked tokens."""
    now = datetime.now(timezone.utc)
    rows = db.query(RevokedToken).all()
    removed = False
    for row in rows:
        if ensure_utc(row.expires_at) <= now:
            db.delete(row)
            removed = True
    if removed:
        db.commit()
