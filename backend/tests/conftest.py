"""Test configuration. Env is set here, before the app is imported, because
settings are read once at import time."""
from __future__ import annotations

import os
import tempfile

os.environ.pop("SECRET_KEY", None)
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="sl-test-")
os.environ["ADMIN_USERNAME"] = "admin"
os.environ["ADMIN_PASSWORD"] = "adminpass12"
os.environ["TRUSTED_PROXY_COUNT"] = "1"
os.environ["LOGIN_MAX_ATTEMPTS_PER_IP"] = "20"
os.environ["LOGIN_MAX_ATTEMPTS_PER_USER"] = "3"
os.environ["LOGIN_LOCKOUT_SECONDS"] = "2"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as c:
        yield c


def admin_headers(client, ip: str) -> dict[str, str]:
    """Fresh admin Bearer header; clears the cookie jar so header auth is tested."""
    client.cookies.clear()
    r = client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "adminpass12"},
        headers={"X-Forwarded-For": ip},
    )
    assert r.status_code == 200, r.text
    client.cookies.clear()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
