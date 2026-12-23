"""FastAPI application entrypoint, security middleware, API routers, and frontend serving."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI, Request, Response
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend.auth import get_optional_user
from backend.database import get_db, init_db
from backend.routes import login, password_reset, signup
from backend.security import generate_csrf_token, settings

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database tables on startup."""
    init_db()
    yield


app = FastAPI(
    title=f"{settings.app_name} Authentication API",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def security_and_csrf_middleware(request: Request, call_next):
    """Attach security headers and ensure a CSRF cookie is issued on safe requests."""
    response: Response = await call_next(request)

    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")

    set_cookie_headers = response.headers.getlist("set-cookie")
    has_csrf_cookie = any(
        header.startswith(f"{settings.csrf_cookie_name}=")
        for header in set_cookie_headers
    )

    if (
        request.method == "GET"
        and settings.csrf_cookie_name not in request.cookies
        and not has_csrf_cookie
    ):
        response.set_cookie(
            key=settings.csrf_cookie_name,
            value=generate_csrf_token(),
            httponly=False,
            secure=settings.cookie_secure,
            samesite="lax",
            path="/",
            max_age=60 * 60 * 24 * 30,
        )
    return response


# Include API routers
app.include_router(signup.router)
app.include_router(login.router)
app.include_router(password_reset.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok", "app": settings.app_name}


@app.get("/api/auth/csrf")
def get_csrf_token(request: Request, response: Response) -> dict[str, str]:
    """Issue or return the active CSRF token for double-submit protection."""
    token = request.cookies.get(settings.csrf_cookie_name) or generate_csrf_token()
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=60 * 60 * 24 * 30,
    )
    return {"csrf_token": token}


# Static directories
app.mount("/css", StaticFiles(directory=FRONTEND_DIR / "css"), name="css")
app.mount("/js", StaticFiles(directory=FRONTEND_DIR / "js"), name="js")
app.mount("/assets", StaticFiles(directory=FRONTEND_DIR / "assets"), name="assets")


@app.get("/", include_in_schema=False)
@app.get("/index.html", include_in_schema=False)
def serve_index() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "index.html")


@app.get("/login", include_in_schema=False)
@app.get("/login.html", include_in_schema=False)
def serve_login() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "login.html")


@app.get("/signup", include_in_schema=False)
@app.get("/signup.html", include_in_schema=False)
def serve_signup() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "signup.html")


@app.get("/forgot-password", include_in_schema=False)
@app.get("/forgot-password.html", include_in_schema=False)
def serve_forgot_password() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "forgot-password.html")


@app.get("/reset-password", include_in_schema=False)
@app.get("/reset-password.html", include_in_schema=False)
def serve_reset_password() -> FileResponse:
    return FileResponse(FRONTEND_DIR / "reset-password.html")


@app.get("/dashboard", include_in_schema=False)
@app.get("/dashboard.html", include_in_schema=False)
def serve_dashboard(request: Request, db: Session = Depends(get_db)) -> Response:
    """Protect dashboard HTML route from unauthenticated access."""
    user = get_optional_user(request, db)
    if user is None:
        return RedirectResponse(url="/login.html?unauthorized=1", status_code=302)
    return FileResponse(FRONTEND_DIR / "dashboard.html")
