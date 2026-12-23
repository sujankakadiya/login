"""End-to-end tests for ViperAuth authentication, security, and protected routes."""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Ensure authentication-system root is importable
ROOT_DIR = Path(__file__).resolve().parent.parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

# Use isolated test SQLite database before importing app modules
TEST_DB_PATH = ROOT_DIR / "test_auth_system.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["APP_ENV"] = "development"
os.environ["JWT_SECRET_KEY"] = "test-suite-cryptographic-secret-key-for-pytest-only-987654321"
os.environ["LOGIN_RATE_LIMIT_ATTEMPTS"] = "5"
os.environ["SIGNUP_RATE_LIMIT_ATTEMPTS"] = "25"
os.environ["RESET_RATE_LIMIT_ATTEMPTS"] = "10"

from backend.database import Base, engine  # noqa: E402
from backend.main import app  # noqa: E402
from backend.routes import password_reset as password_reset_route  # noqa: E402
from backend.security import rate_limiter, settings  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def cleanup_test_db():
    """Dispose SQLAlchemy engine and remove temporary SQLite test file after suite."""
    yield
    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


@pytest.fixture(autouse=True)
def reset_state():
    """Reset database tables and rate limiter before each test."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    rate_limiter.clear_all()
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    """Provide a TestClient pre-populated with a valid CSRF token cookie."""
    with TestClient(app) as c:
        csrf_res = c.get("/api/auth/csrf")
        assert csrf_res.status_code == 200
        yield c


def csrf_headers(client: TestClient) -> dict[str, str]:
    token = client.cookies.get(settings.csrf_cookie_name)
    if not token:
        res = client.get("/api/auth/csrf")
        token = res.json()["csrf_token"]
    return {settings.csrf_header_name: token}


def valid_signup_payload(**overrides) -> dict:
    base = {
        "full_name": "Alex Morgan",
        "username": "alex_morgan",
        "email": "alex@example.com",
        "mobile_number": "+1 555 234 5678",
        "password": "StrongPass!2026",
        "confirm_password": "StrongPass!2026",
        "gender": "non_binary",
        "accept_terms": True,
    }
    base.update(overrides)
    return base


def test_successful_signup_and_authenticated_dashboard(client: TestClient):
    res = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )
    assert res.status_code == 201
    body = res.json()
    assert body["user"]["username"] == "alex_morgan"
    assert body["user"]["email"] == "alex@example.com"
    assert "password_hash" not in body["user"]
    assert settings.auth_cookie_name in client.cookies

    me_res = client.get("/api/auth/me")
    assert me_res.status_code == 200
    assert me_res.json()["username"] == "alex_morgan"

    dash_res = client.get("/dashboard.html", follow_redirects=False)
    assert dash_res.status_code == 200


def test_duplicate_email_and_username_rejected(client: TestClient):
    first = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )
    assert first.status_code == 201

    dup_email = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(username="different_user", email="ALEX@example.com"),
        headers=csrf_headers(client),
    )
    assert dup_email.status_code == 409
    assert dup_email.json()["detail"]["field"] == "email"

    dup_user = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(username="Alex_Morgan", email="other@example.com"),
        headers=csrf_headers(client),
    )
    assert dup_user.status_code == 409
    assert dup_user.json()["detail"]["field"] == "username"


def test_invalid_email_weak_password_and_mismatch(client: TestClient):
    bad_email = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(email="not-an-email"),
        headers=csrf_headers(client),
    )
    assert bad_email.status_code == 422

    weak_pw = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(password="weak", confirm_password="weak"),
        headers=csrf_headers(client),
    )
    assert weak_pw.status_code == 422

    mismatch_pw = client.post(
        "/api/auth/signup",
        json=valid_signup_payload(confirm_password="DifferentPass!2026"),
        headers=csrf_headers(client),
    )
    assert mismatch_pw.status_code == 422


def test_login_by_email_username_and_incorrect_password_rate_limit(client: TestClient):
    client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )
    client.post("/api/auth/logout", headers=csrf_headers(client))

    # Login by username
    login_user = client.post(
        "/api/auth/login",
        json={"identifier": "alex_morgan", "password": "StrongPass!2026", "remember_me": True},
        headers=csrf_headers(client),
    )
    assert login_user.status_code == 200
    assert login_user.json()["user"]["username"] == "alex_morgan"

    client.post("/api/auth/logout", headers=csrf_headers(client))

    # Login by email
    login_email = client.post(
        "/api/auth/login",
        json={"identifier": "alex@example.com", "password": "StrongPass!2026", "remember_me": False},
        headers=csrf_headers(client),
    )
    assert login_email.status_code == 200

    client.post("/api/auth/logout", headers=csrf_headers(client))

    # Incorrect passwords trigger 401 and then 429 rate limit
    for _ in range(5):
        wrong = client.post(
            "/api/auth/login",
            json={"identifier": "alex@example.com", "password": "WrongPassword!1"},
            headers=csrf_headers(client),
        )
        assert wrong.status_code == 401

    limited = client.post(
        "/api/auth/login",
        json={"identifier": "alex@example.com", "password": "WrongPassword!1"},
        headers=csrf_headers(client),
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers


def test_unauthorized_dashboard_and_logout_revocation(client: TestClient):
    # Unauthenticated API and HTML dashboard access blocked
    assert client.get("/api/auth/me").status_code == 401
    dash_unauth = client.get("/dashboard.html", follow_redirects=False)
    assert dash_unauth.status_code == 302
    assert "/login.html" in dash_unauth.headers["location"]

    # Sign up and capture token
    client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )
    saved_token = client.cookies.get(settings.auth_cookie_name)
    assert saved_token

    # Logout clears cookie and revokes JTI
    logout_res = client.post("/api/auth/logout", headers=csrf_headers(client))
    assert logout_res.status_code == 200
    assert client.get("/api/auth/me").status_code == 401

    # Replaying old JWT cookie must still fail because JTI is revoked
    client.cookies.set(settings.auth_cookie_name, saved_token)
    assert client.get("/api/auth/me").status_code == 401


def test_forgot_password_and_single_use_reset(client: TestClient, monkeypatch):
    captured_links: list[str] = []

    def fake_send_email(_to_email: str, _username: str, reset_link: str) -> None:
        captured_links.append(reset_link)

    monkeypatch.setattr(password_reset_route, "send_password_reset_email", fake_send_email)

    client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )
    client.post("/api/auth/logout", headers=csrf_headers(client))

    # Unknown email must return identical generic message (no enumeration)
    unknown_res = client.post(
        "/api/auth/forgot-password",
        json={"email": "nobody@example.com"},
        headers=csrf_headers(client),
    )
    assert unknown_res.status_code == 200
    assert len(captured_links) == 0

    known_res = client.post(
        "/api/auth/forgot-password",
        json={"email": "alex@example.com"},
        headers=csrf_headers(client),
    )
    assert known_res.status_code == 200
    assert known_res.json()["message"] == unknown_res.json()["message"]
    assert len(captured_links) == 1

    match = re.search(r"token=([^&\s]+)", captured_links[0])
    assert match is not None
    raw_token = match.group(1)

    verify_res = client.get(f"/api/auth/reset-password/verify?token={raw_token}")
    assert verify_res.status_code == 200
    assert verify_res.json()["valid"] is True

    reset_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "NewSecure!Password2026",
            "confirm_password": "NewSecure!Password2026",
        },
        headers=csrf_headers(client),
    )
    assert reset_res.status_code == 200

    # Token must be invalidated after successful use
    reuse_res = client.post(
        "/api/auth/reset-password",
        json={
            "token": raw_token,
            "new_password": "Another!Password2026",
            "confirm_password": "Another!Password2026",
        },
        headers=csrf_headers(client),
    )
    assert reuse_res.status_code == 400

    # Old password fails, new password succeeds
    old_login = client.post(
        "/api/auth/login",
        json={"identifier": "alex@example.com", "password": "StrongPass!2026"},
        headers=csrf_headers(client),
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/auth/login",
        json={"identifier": "alex@example.com", "password": "NewSecure!Password2026"},
        headers=csrf_headers(client),
    )
    assert new_login.status_code == 200


def test_profile_update_and_change_password(client: TestClient):
    client.post(
        "/api/auth/signup",
        json=valid_signup_payload(),
        headers=csrf_headers(client),
    )

    upd = client.put(
        "/api/auth/profile",
        json={
            "full_name": "Alex Rivera",
            "mobile_number": "+1 555 987 6543",
            "gender": "female",
        },
        headers=csrf_headers(client),
    )
    assert upd.status_code == 200
    assert upd.json()["user"]["full_name"] == "Alex Rivera"

    cpw = client.post(
        "/api/auth/change-password",
        json={
            "current_password": "StrongPass!2026",
            "new_password": "UpdatedPass!2026",
            "confirm_new_password": "UpdatedPass!2026",
        },
        headers=csrf_headers(client),
    )
    assert cpw.status_code == 200

    # Current session remains active with rotated token
    assert client.get("/api/auth/me").status_code == 200


def test_csrf_protection_enforced(client: TestClient):
    no_csrf = client.post("/api/auth/signup", json=valid_signup_payload())
    assert no_csrf.status_code == 403


def test_frontend_pages_and_animation_assets_served(client: TestClient):
    for path in [
        "/index.html",
        "/login.html",
        "/signup.html",
        "/forgot-password.html",
        "/reset-password.html",
        "/css/styles.css",
        "/css/welcome-animation.css",
        "/js/common.js",
        "/js/signup.js",
        "/js/login.js",
        "/js/dashboard.js",
        "/js/password-reset.js",
        "/js/welcome-animation.js",
        "/assets/animations/spiderman-audio.js",
        "/assets/animations/spiderman-stage.js",
        "/assets/animations/scene2-sitting.jpg",
        "/assets/animations/scene5-emblem.jpg",
    ]:
        res = client.get(path)
        assert res.status_code == 200, f"Expected 200 for {path}, got {res.status_code}"

    # Verify old Iron Man and snake assets are completely removed
    for removed in [
        "/assets/animations/snake-welcome.js",
        "/assets/animations/ironman-audio.js",
        "/assets/animations/ironman-stage.js",
    ]:
        assert client.get(removed).status_code == 404
