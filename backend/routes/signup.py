"""Signup route with validation, duplicate checks, rate limiting, and Argon2id hashing."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import User
from backend.schemas import AuthSuccessResponse, SignupRequest, UserResponse
from backend.security import (
    create_access_token,
    get_client_ip,
    hash_password,
    rate_limiter,
    set_auth_cookies,
    settings,
    verify_csrf,
)

router = APIRouter(prefix="/api/auth", tags=["signup"])


@router.post(
    "/signup",
    response_model=AuthSuccessResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def signup(
    payload: SignupRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthSuccessResponse:
    """Register a new user account securely."""
    client_ip = get_client_ip(request)
    rate_limiter.check(
        "signup",
        client_ip,
        settings.signup_rate_limit_attempts,
        settings.signup_rate_limit_window_seconds,
    )

    existing_email = (
        db.query(User)
        .filter(func.lower(User.email) == payload.email.lower())
        .first()
    )
    if existing_email is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "An account with this email address already exists.",
                "field": "email",
            },
        )

    existing_username = (
        db.query(User)
        .filter(func.lower(User.username) == payload.username.lower())
        .first()
    )
    if existing_username is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "This username is already taken. Please choose another.",
                "field": "username",
            },
        )

    user = User(
        full_name=payload.full_name,
        username=payload.username,
        email=payload.email,
        mobile_number=payload.mobile_number,
        gender=payload.gender,
        password_hash=hash_password(payload.password),
        is_active=True,
        token_version=1,
    )

    try:
        db.add(user)
        db.commit()
        db.refresh(user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"message": "Username or email is already registered."},
        ) from exc

    access_token, expires_at, _ = create_access_token(
        user_id=user.id,
        username=user.username,
        token_version=user.token_version,
        remember_me=False,
    )
    set_auth_cookies(
        response,
        access_token=access_token,
        expires_at=expires_at,
        remember_me=False,
        csrf_token=request.cookies.get(settings.csrf_cookie_name),
    )

    return AuthSuccessResponse(
        message="Account created successfully!",
        user=UserResponse.model_validate(user),
    )
