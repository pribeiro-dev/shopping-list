from __future__ import annotations

import os
import secrets
import stat
from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="", env_file=".env", extra="ignore")

    # Where the SQLite file and the persisted secret live (a mounted volume).
    data_dir: str = "/data"

    # Optional full SQLAlchemy URL. Leave blank to use SQLite under data_dir.
    # Set e.g. postgresql+psycopg://user:pass@host/db to use another database.
    database_url_override: str = Field(default="", validation_alias="DATABASE_URL")

    # SQLite pragmas (ignored for other databases).
    sqlite_busy_timeout_ms: int = 5000

    # JWT signing key. Leave it unset: a strong key is generated once and saved
    # to {data_dir}/secret_key (0600), so it's stable across restarts with zero
    # config. Setting SECRET_KEY in the environment always overrides the file.
    secret_key: str = ""

    access_token_expire_minutes: int = 60 * 24 * 30  # 30 days
    jwt_algorithm: str = "HS256"

    # Bootstrap admin, created only when the database has no users. A blank
    # password generates a strong random one (saved to a file + logged once) and
    # forces a change on first login.
    admin_username: str = "admin"
    admin_password: str = ""

    # --- Reverse-proxy awareness (for correct client IP in rate limiting) ---
    # Number of trusted proxy hops in front of the app. 0 = use the socket peer
    # and ignore X-Forwarded-For (correct when the app is directly exposed).
    # Behind Traefik + cloudflared this is typically 2; behind a single nginx, 1.
    trusted_proxy_count: int = 0

    # --- Login throttling ---
    login_max_attempts_per_ip: int = 10
    login_ip_window_seconds: int = 300
    login_max_attempts_per_user: int = 5
    login_lockout_seconds: int = 60          # base lockout, doubles per extra fail
    login_lockout_max_seconds: int = 900     # cap (15 min)

    # --- Auth cookie ---
    # The JWT is also set as an httpOnly cookie so browser sessions don't keep
    # the token in JS-readable storage.
    # cookie_secure: "auto" sets the Secure flag only when the request is HTTPS
    # (so plain-HTTP LAN access still works); "true"/"false" force it.
    auth_cookie_name: str = "access_token"
    cookie_secure: str = "auto"
    cookie_samesite: str = "lax"  # lax is CSRF-safe for a same-origin SPA

    # --- Security headers ---
    security_headers: bool = True
    enable_hsts: bool = False                # set true only if always behind HTTPS
    content_security_policy: str = ""        # blank -> built-in default

    # Extra CORS origins (e.g. the Vite dev server). The app's own origin is
    # always allowed because the SPA is served from it.
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def database_url(self) -> str:
        if self.database_url_override:
            return self.database_url_override
        return f"sqlite:///{self.data_dir}/shopping.db"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def _load_or_create_secret(data_dir: str) -> str:
    """Read the persisted signing key, or create one on first run."""
    path = Path(data_dir) / "secret_key"
    try:
        if path.is_file():
            existing = path.read_text(encoding="utf-8").strip()
            if existing:
                return existing
    except OSError:
        pass

    key = secrets.token_urlsafe(64)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(key)
        os.chmod(path, stat.S_IRUSR | stat.S_IWUSR)  # 0600
    except OSError as exc:
        print(
            f"\n[WARNING] Could not persist SECRET_KEY to {path}: {exc}\n"
            "          Falling back to an ephemeral key — sessions won't survive\n"
            "          a restart. Set SECRET_KEY in the environment to fix this.\n"
        )
    return key


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if not settings.secret_key:
        settings.secret_key = _load_or_create_secret(settings.data_dir)
    return settings
