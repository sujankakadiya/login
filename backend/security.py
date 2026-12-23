"""Security configuration, Argon2id hashing, JWT handling, CSRF, and rate limiting."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
import threading
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import jwt
from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from dotenv import load_dotenv
from fastapi import HTTPException, Request, Response, status

logger = logging.getLogger("auth.security")

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

_PLACEHOLDER_SECRETS = {
    "",
    "replace-with-a-long-random-cryptographic-secret-key",
    "changeme",
    "secret",
}


def _resolve_jwt_secret() -> str:
    env_secret = os.getenv("JWT_SECRET_KEY", "").strip()
    app_env = os.getenv("APP_ENV", "development").strip().lower()
    if env_secret and env_secret not in _PLACEHOLDER_SECRETS:
        return env_secret
    if app_env == "production":
        raise RuntimeError(
            "JWT_SECRET_KEY must be set to a strong cryptographic secret in production."
        )
    logger.warning(
        "JWT_SECRET_KEY not configured; generating an ephemeral cryptographic key for this process."
    )
    return secrets.token_urlsafe(64)


@dataclass(frozen=True)
class Settings:
    app_name: str = os.getenv("APP_NAME", "ViperAuth")
    app_env: str = os.getenv("APP_ENV", "development")
    app_base_url: str = os.getenv("APP_BASE_URL", "http://127.0.0.1:8000").rstrip("/")

    jwt_secret_key: str = _resolve_jwt_secret()
    jwt_algorithm: str = os.getenv("JWT_ALGORITHM", "HS256")
    access_token_expire_minutes: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    remember_me_expire_days: int = int(os.getenv("REMEMBER_ME_EXPIRE_DAYS", "30"))
    reset_token_expire_minutes: int = int(os.getenv("RESET_TOKEN_EXPIRE_MINUTES", "15"))

    cookie_secure: bool = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    auth_cookie_name: str = "access_token"
    csrf_cookie_name: str = "csrf_token"
    csrf_header_name: str = "X-CSRF-Token"

    database_url: str = os.getenv(
        "DATABASE_URL", f"sqlite:///{(BASE_DIR / 'auth_system.db').as_posix()}"
    )

    smtp_host: str = os.getenv("SMTP_HOST", "").strip()
    smtp_port: int = int(os.getenv("SMTP_PORT", "587"))
    smtp_username: str = os.getenv("SMTP_USERNAME", "").strip()
    smtp_password: str = os.getenv("SMTP_PASSWORD", "").strip()
    smtp_from_email: str = os.getenv("SMTP_FROM_EMAIL", "noreply@viperauth.local").strip()
    smtp_from_name: str = os.getenv("SMTP_FROM_NAME", "ViperAuth Security").strip()
    smtp_use_tls: bool = os.getenv("SMTP_USE_TLS", "true").lower() == "true"

    login_rate_limit_attempts: int = int(os.getenv("LOGIN_RATE_LIMIT_ATTEMPTS", "5"))
    login_rate_limit_window_seconds: int = int(os.getenv("LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60"))
    signup_rate_limit_attempts: int = int(os.getenv("SIGNUP_RATE_LIMIT_ATTEMPTS", "5"))
    signup_rate_limit_window_seconds: int = int(os.getenv("SIGNUP_RATE_LIMIT_WINDOW_SECONDS", "60"))
    reset_rate_limit_attempts: int = int(os.getenv("RESET_RATE_LIMIT_ATTEMPTS", "3"))
    reset_rate_limit_window_seconds: int = int(os.getenv("RESET_RATE_LIMIT_WINDOW_SECONDS", "60"))


settings = Settings()

# Argon2id password hasher (OWASP recommended parameters)
_password_hasher = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=4,
    hash_len=32,
    salt_len=16,
    type=Type.ID,
)

# Pre-computed dummy hash for constant-time mitigation against user enumeration
DUMMY_PASSWORD_HASH = _password_hasher.hash("ConstantTimeMitigation!#2026")


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def needs_rehash(password_hash: str) -> bool:
    """Return True if an existing password hash should be upgraded."""
    try:
        return _password_hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


def create_access_token(
    *,
    user_id: int,
    username: str,
    token_version: int,
    remember_me: bool = False,
) -> tuple[str, datetime, str]:
    """Create a signed JWT access token and return (token, expires_at, jti)."""
    now = datetime.now(timezone.utc)
    if remember_me:
        expires_at = now + timedelta(days=settings.remember_me_expire_days)
    else:
        expires_at = now + timedelta(minutes=settings.access_token_expire_minutes)

    jti = secrets.token_urlsafe(24)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "username": username,
        "tv": token_version,
        "jti": jti,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    token = jwt.encode(payload, settings.jwt_secret_key, algorithm=settings.jwt_algorithm)
    return token, expires_at, jti


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a signed JWT access token."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat", "jti", "tv", "type"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials.",
        ) from exc

    if payload.get("type") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token type.",
        )
    return payload


def generate_reset_token() -> tuple[str, str]:
    """Generate a cryptographically secure reset token and its SHA-256 hex digest."""
    raw_token = secrets.token_urlsafe(32)
    return raw_token, hash_token(raw_token)


def hash_token(raw_token: str) -> str:
    """Compute SHA-256 hex digest of a raw token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    """Generate a random CSRF token."""
    return secrets.token_urlsafe(32)


def set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    expires_at: datetime,
    remember_me: bool,
    csrf_token: str | None = None,
) -> str:
    """Attach HttpOnly JWT cookie and CSRF cookie to the response."""
    max_age = (
        int((expires_at - datetime.now(timezone.utc)).total_seconds())
        if remember_me
        else None
    )
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=max_age,
    )
    token = csrf_token or generate_csrf_token()
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 30,
    )
    return token


def clear_auth_cookies(response: Response) -> None:
    """Clear the HttpOnly JWT authentication cookie."""
    response.delete_cookie(
        key=settings.auth_cookie_name,
        path="/",
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
    )


def verify_csrf(request: Request) -> None:
    """Validate double-submit CSRF cookie against the X-CSRF-Token header."""
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    cookie_token = request.cookies.get(settings.csrf_cookie_name, "")
    header_token = request.headers.get(settings.csrf_header_name, "")
    if not cookie_token or not header_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF token missing. Please refresh the page and try again.",
        )
    if not hmac.compare_digest(cookie_token, header_token):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF token mismatch. Please refresh the page and try again.",
        )


def get_client_ip(request: Request) -> str:
    """Extract client IP address safely."""
    forwarded = request.headers.get("X-Forwarded-For", "").split(",")[0].strip()
    if forwarded:
        return forwarded
    return request.client.host if request.client else "unknown"


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, scope: str, key: str, max_attempts: int, window_seconds: int) -> None:
        now = time.monotonic()
        bucket_key = f"{scope}:{key}"
        with self._lock:
            bucket = self._buckets[bucket_key]
            cutoff = now - window_seconds
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Too many attempts. Please wait {retry_after} seconds before trying again.",
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)

    def record_only_if_checked(self) -> None:  # pragma: no cover
        return None

    def reset(self, scope: str, key: str) -> None:
        bucket_key = f"{scope}:{key}"
        with self._lock:
            self._buckets.pop(bucket_key, None)

    def clear_all(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()
