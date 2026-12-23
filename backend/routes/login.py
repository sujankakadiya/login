"""Login, logout, profile management, and password change routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from backend.auth import get_current_user, purge_expired_tokens, revoke_current_token
from backend.database import get_db
from backend.models import User
from backend.schemas import (
    AuthSuccessResponse,
    ChangePasswordRequest,
    LoginRequest,
    MessageResponse,
    ProfileUpdateRequest,
    UserResponse,
)
from backend.security import (
    DUMMY_PASSWORD_HASH,
    clear_auth_cookies,
    create_access_token,
    get_client_ip,
    hash_password,
    needs_rehash,
    rate_limiter,
    set_auth_cookies,
    settings,
    verify_csrf,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["authentication"])


@router.post(
    "/login",
    response_model=AuthSuccessResponse,
    dependencies=[Depends(verify_csrf)],
)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthSuccessResponse:
    """Authenticate a user by email or username and issue an HttpOnly JWT cookie."""
    client_ip = get_client_ip(request)
    identifier_lower = payload.identifier.lower()

    rate_limiter.check(
        "login_ip",
        client_ip,
        settings.login_rate_limit_attempts,
        settings.login_rate_limit_window_seconds,
    )
    rate_limiter.check(
        "login_id",
        identifier_lower,
        settings.login_rate_limit_attempts,
        settings.login_rate_limit_window_seconds,
    )

    user = (
        db.query(User)
        .filter(
            or_(
                func.lower(User.email) == identifier_lower,
                func.lower(User.username) == identifier_lower,
            )
        )
        .first()
    )

    if user is None:
        verify_password(payload.password, DUMMY_PASSWORD_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email/username or password.",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is currently inactive. Please contact support.",
        )

    if needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.commit()
        db.refresh(user)

    rate_limiter.reset("login_ip", client_ip)
    rate_limiter.reset("login_id", identifier_lower)

    access_token, expires_at, _ = create_access_token(
        user_id=user.id,
        username=user.username,
        token_version=user.token_version,
        remember_me=payload.remember_me,
    )
    set_auth_cookies(
        response,
        access_token=access_token,
        expires_at=expires_at,
        remember_me=payload.remember_me,
        csrf_token=request.cookies.get(settings.csrf_cookie_name),
    )

    return AuthSuccessResponse(
        message="Login successful!",
        user=UserResponse.model_validate(user),
    )


@router.post(
    "/logout",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Revoke current session token and clear authentication cookies."""
    revoke_current_token(request, db)
    purge_expired_tokens(db)
    clear_auth_cookies(response)
    return MessageResponse(message="You have been logged out securely.")


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(current_user)


@router.put(
    "/profile",
    response_model=AuthSuccessResponse,
    dependencies=[Depends(verify_csrf)],
)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AuthSuccessResponse:
    """Update profile settings for the authenticated user."""
    current_user.full_name = payload.full_name
    current_user.mobile_number = payload.mobile_number
    current_user.gender = payload.gender
    db.commit()
    db.refresh(current_user)

    return AuthSuccessResponse(
        message="Profile updated successfully.",
        user=UserResponse.model_validate(current_user),
    )


@router.post(
    "/change-password",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Change the authenticated user's password and rotate session tokens."""
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    revoke_current_token(request, db)
    current_user.password_hash = hash_password(payload.new_password)
    current_user.token_version += 1
    db.commit()
    db.refresh(current_user)

    # Re-issue a fresh JWT cookie for the active session
    access_token, expires_at, _ = create_access_token(
        user_id=current_user.id,
        username=current_user.username,
        token_version=current_user.token_version,
        remember_me=False,
    )
    set_auth_cookies(
        response,
        access_token=access_token,
        expires_at=expires_at,
        remember_me=False,
        csrf_token=request.cookies.get(settings.csrf_cookie_name),
    )

    return MessageResponse(message="Password changed successfully.")
