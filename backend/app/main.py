from __future__ import annotations

import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, select, text

from .auth import hash_password
from .config import get_settings
from .database import Base, SessionLocal, engine
from .models import User
from .routers import auth, items, lists, users

settings = get_settings()

# Directory holding the built React app. Populated by the Docker build.
FRONTEND_DIST = os.environ.get("FRONTEND_DIST", "/app/static")


def _run_migrations() -> None:
    """Lightweight SQLite migrations: add columns missing on older databases.
    Skipped for non-SQLite engines, where create_all already builds the full
    schema and this ALTER syntax wouldn't apply."""
    if not settings.is_sqlite:
        return
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("users")}
    stmts: list[str] = []
    if "is_admin" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN is_admin BOOLEAN NOT NULL DEFAULT 0")
    if "language" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN language VARCHAR(5) NOT NULL DEFAULT 'en'")
    if "accent" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN accent VARCHAR(16) NOT NULL DEFAULT 'green'")
    if "theme" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN theme VARCHAR(8) NOT NULL DEFAULT 'system'")
    if "must_change_password" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT 0")
    if "tokens_valid_after" not in cols:
        stmts.append("ALTER TABLE users ADD COLUMN tokens_valid_after DATETIME")
    if stmts:
        with engine.begin() as conn:
            for stmt in stmts:
                conn.execute(text(stmt))


def _write_first_run_credentials(username: str, password: str) -> None:
    """Persist the generated admin credentials to a 0600 file in the data dir,
    so they aren't only in stdout (which may be shipped to a log aggregator)."""
    path = Path(settings.data_dir) / "initial_admin_credentials.txt"
    body = (
        "Shopping List — initial admin account (generated on first run).\n"
        "Change the password on first login, then delete this file.\n\n"
        f"username: {username}\n"
        f"password: {password}\n"
    )
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(body)
        os.chmod(path, 0o600)
    except OSError:
        pass


def _seed_admin() -> None:
    """Create the bootstrap admin if there are no users yet."""
    with SessionLocal() as db:
        if db.scalar(select(User).limit(1)) is not None:
            return
        generated = not settings.admin_password
        password = settings.admin_password or secrets.token_urlsafe(12)
        admin = User(
            username=settings.admin_username.strip().lower(),
            display_name=settings.admin_username.strip(),
            hashed_password=hash_password(password),
            is_admin=True,
            must_change_password=generated,
        )
        db.add(admin)
        db.commit()
        if generated:
            _write_first_run_credentials(admin.username, password)
            print(
                "\n[SETUP] Created admin account (must change password on first login).\n"
                f"        username: {admin.username}\n"
                f"        password: {password}\n"
                f"        (also saved to {settings.data_dir}/initial_admin_credentials.txt)\n"
                "        Set ADMIN_PASSWORD to choose your own instead.\n"
            )
        else:
            print(f"\n[SETUP] Created admin account '{admin.username}'.\n")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _run_migrations()
    _seed_admin()
    yield


app = FastAPI(title="Shopping List", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_DEFAULT_CSP = (
    "default-src 'self'; base-uri 'self'; form-action 'self'; "
    "frame-ancestors 'none'; object-src 'none'; img-src 'self' data:; "
    "font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; "
    "connect-src 'self'; worker-src 'self'; manifest-src 'self'"
)

if settings.security_headers:
    _CSP = settings.content_security_policy or _DEFAULT_CSP

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        h = response.headers
        h.setdefault("Content-Security-Policy", _CSP)
        h.setdefault("X-Content-Type-Options", "nosniff")
        h.setdefault("X-Frame-Options", "DENY")
        h.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        h.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), interest-cohort=()",
        )
        h.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        if settings.enable_hsts:
            h.setdefault(
                "Strict-Transport-Security",
                "max-age=63072000; includeSubDomains",
            )
        return response

app.include_router(auth.router)
app.include_router(lists.router)
app.include_router(items.router)
app.include_router(users.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# ---- Serve the built SPA (production) ----
# Assets live under <dist>/assets; everything else falls back to index.html so
# client-side routing works on deep links / refreshes.
if os.path.isdir(FRONTEND_DIST):
    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.isdir(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = os.path.join(FRONTEND_DIST, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(FRONTEND_DIST, "index.html"))
