"""Forgot password and secure token-based password reset routes."""

from __future__ import annotations

import logging
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models import PasswordResetToken, User, ensure_utc
from backend.schemas import ForgotPasswordRequest, MessageResponse, ResetPasswordRequest
from backend.security import (
    BASE_DIR,
    generate_reset_token,
    get_client_ip,
    hash_password,
    hash_token,
    rate_limiter,
    settings,
    verify_csrf,
)

logger = logging.getLogger("auth.password_reset")

router = APIRouter(prefix="/api/auth", tags=["password-reset"])


def send_password_reset_email(to_email: str, username: str, reset_link: str) -> None:
    """Send a password reset email via SMTP, or log to dev_emails.log when SMTP is unconfigured."""
    subject = f"{settings.app_name} — Reset Your Password"
    plain_body = (
        f"Hello {username},\n\n"
        f"We received a request to reset your password for {settings.app_name}.\n"
        f"Use the link below within {settings.reset_token_expire_minutes} minutes to set a new password:\n\n"
        f"{reset_link}\n\n"
        f"If you did not request this change, you can safely ignore this email.\n"
    )
    html_body = f"""
    <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0b1220;color:#e2e8f0;border-radius:16px;">
      <h2 style="color:#34d399;margin-top:0;">Password Reset Request</h2>
      <p>Hello <strong>{username}</strong>,</p>
      <p>We received a request to reset your {settings.app_name} password. This link expires in <strong>{settings.reset_token_expire_minutes} minutes</strong>.</p>
      <p style="margin:28px 0;">
        <a href="{reset_link}" style="background:linear-gradient(135deg,#10b981,#f59e0b);color:#06120e;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;display:inline-block;">
          Reset Password
        </a>
      </p>
      <p style="font-size:13px;color:#94a3b8;">If the button doesn't work, copy and paste this URL into your browser:<br>{reset_link}</p>
      <p style="font-size:12px;color:#64748b;">If you didn't request this, you can safely ignore this email.</p>
    </div>
    """

    if settings.smtp_host:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = f"{settings.smtp_from_name} <{settings.smtp_from_email}>"
        msg["To"] = to_email
        msg.set_content(plain_body)
        msg.add_alternative(html_body, subtype="html")

        try:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                if settings.smtp_use_tls:
                    server.starttls()
                if settings.smtp_username:
                    server.login(settings.smtp_username, settings.smtp_password)
                server.send_message(msg)
            logger.info("Sent password reset email via SMTP to %s", to_email)
            return
        except Exception as exc:
            logger.error("SMTP delivery failed for %s: %s", to_email, exc)
            # Fall through to dev log only in development
            if settings.app_env.lower() == "production":
                return

    log_path = BASE_DIR / "dev_emails.log"
    timestamp = datetime.now(timezone.utc).isoformat()
    with log_path.open("a", encoding="utf-8") as f:
        f.write(
            f"[{timestamp}] TO={to_email} | USER={username} | SUBJECT={subject} | LINK={reset_link}\n"
        )
    logger.info("Development password reset email written to %s", log_path)


@router.post(
    "/forgot-password",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Issue a time-limited reset token without disclosing whether the email exists."""
    client_ip = get_client_ip(request)
    rate_limiter.check(
        "forgot_password",
        client_ip,
        settings.reset_rate_limit_attempts,
        settings.reset_rate_limit_window_seconds,
    )

    user = (
        db.query(User)
        .filter(func.lower(User.email) == payload.email.lower(), User.is_active.is_(True))
        .first()
    )

    if user is not None:
        # Invalidate previous unused reset tokens for this user
        (
            db.query(PasswordResetToken)
            .filter(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used.is_(False),
            )
            .update({"used": True})
        )

        raw_token, token_hash = generate_reset_token()
        expires_at = datetime.now(timezone.utc) + timedelta(
            minutes=settings.reset_token_expire_minutes
        )
        reset_entry = PasswordResetToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=expires_at,
            used=False,
        )
        db.add(reset_entry)
        db.commit()

        base_url = str(request.base_url).rstrip("/") if not settings.app_base_url else settings.app_base_url
        reset_link = f"{base_url}/reset-password.html?token={raw_token}"
        send_password_reset_email(user.email, user.username, reset_link)

    return MessageResponse(
        message="If an account with that email address exists, a password reset link has been sent."
    )


def _get_valid_reset_record(raw_token: str, db: Session) -> PasswordResetToken:
    token_hash = hash_token(raw_token)
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash)
        .first()
    )
    now = datetime.now(timezone.utc)
    if record is None or record.used or ensure_utc(record.expires_at) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset link is invalid or has expired.",
        )
    return record


@router.get("/reset-password/verify")
def verify_reset_token(
    token: str = Query(..., min_length=16, max_length=256),
    db: Session = Depends(get_db),
) -> dict[str, str | bool]:
    """Validate whether a password reset token is active and unused."""
    _get_valid_reset_record(token.strip(), db)
    return {"valid": True, "message": "Reset token is valid."}


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    dependencies=[Depends(verify_csrf)],
)
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Set a new password using a valid reset token and invalidate the token."""
    record = _get_valid_reset_record(payload.token, db)
    user = db.query(User).filter(User.id == record.user_id, User.is_active.is_(True)).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to reset password for this account.",
        )

    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    record.used = True
    db.commit()

    return MessageResponse(
        message="Your password has been reset successfully. You can now sign in with your new password."
    )
