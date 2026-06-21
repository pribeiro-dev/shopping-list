from __future__ import annotations

from conftest import admin_headers


def test_health_and_security_headers(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json() == {"status": "ok"}
    for h in (
        "content-security-policy",
        "x-content-type-options",
        "x-frame-options",
        "referrer-policy",
        "permissions-policy",
    ):
        assert h in r.headers


def test_login_sets_httponly_cookie(client):
    client.cookies.clear()
    r = client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "adminpass12"},
        headers={"X-Forwarded-For": "10.1.0.1"},
    )
    assert r.status_code == 200
    set_cookie = r.headers.get("set-cookie", "")
    assert "access_token=" in set_cookie and "HttpOnly" in set_cookie
    assert "samesite=lax" in set_cookie.lower()
    # Cookie alone authenticates subsequent requests.
    assert client.get("/api/auth/me").status_code == 200
    client.cookies.clear()


def test_logout_clears_session(client):
    client.cookies.clear()
    client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "adminpass12"},
        headers={"X-Forwarded-For": "10.1.0.2"},
    )
    assert client.get("/api/auth/me").status_code == 200
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401
    client.cookies.clear()


def test_bearer_header_still_works(client):
    h = admin_headers(client, "10.1.0.3")
    assert client.get("/api/auth/me", headers=h).status_code == 200


def test_wrong_password_is_401(client):
    client.cookies.clear()
    r = client.post(
        "/api/auth/login",
        data={"username": "admin", "password": "nope"},
        headers={"X-Forwarded-For": "10.1.0.4"},
    )
    assert r.status_code == 401


def test_admin_create_forces_change_and_min_length(client):
    h = admin_headers(client, "10.2.0.1")
    short = client.post(
        "/api/users",
        json={"username": "shorty", "display_name": "S", "password": "short7!"},
        headers=h,
    )
    assert short.status_code == 422
    ok = client.post(
        "/api/users",
        json={"username": "bob", "display_name": "Bob", "password": "BobPass123"},
        headers=h,
    )
    assert ok.status_code == 201 and ok.json()["must_change_password"] is True


def test_change_password_revokes_old_token(client):
    h = admin_headers(client, "10.2.0.2")
    client.post(
        "/api/users",
        json={"username": "carl", "display_name": "Carl", "password": "CarlPass123"},
        headers=h,
    )
    client.cookies.clear()
    tok = client.post(
        "/api/auth/login",
        data={"username": "carl", "password": "CarlPass123"},
        headers={"X-Forwarded-For": "10.2.0.3"},
    ).json()["access_token"]
    ch = client.post(
        "/api/auth/change-password",
        json={"current_password": "CarlPass123", "new_password": "CarlNew12345"},
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert ch.status_code == 200
    new_tok = ch.json()["access_token"]
    client.cookies.clear()
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"}).status_code == 401
    assert (
        client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_tok}"}).status_code
        == 200
    )


def test_change_password_wrong_current_is_400(client):
    h = admin_headers(client, "10.2.0.4")
    client.post(
        "/api/users",
        json={"username": "dora", "display_name": "Dora", "password": "DoraPass123"},
        headers=h,
    )
    client.cookies.clear()
    tok = client.post(
        "/api/auth/login",
        data={"username": "dora", "password": "DoraPass123"},
        headers={"X-Forwarded-For": "10.2.0.5"},
    ).json()["access_token"]
    r = client.post(
        "/api/auth/change-password",
        json={"current_password": "WRONG", "new_password": "DoraNew12345"},
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert r.status_code == 400


def test_per_username_lockout(client):
    ip = "10.3.0.1"
    for _ in range(3):
        client.post(
            "/api/auth/login",
            data={"username": "lockme", "password": "wrong"},
            headers={"X-Forwarded-For": ip},
        )
    blocked = client.post(
        "/api/auth/login",
        data={"username": "lockme", "password": "whatever"},
        headers={"X-Forwarded-For": ip},
    )
    assert blocked.status_code == 429 and "retry-after" in blocked.headers


def test_admin_routes_require_admin(client):
    h = admin_headers(client, "10.4.0.1")
    client.post(
        "/api/users",
        json={"username": "eve", "display_name": "Eve", "password": "EvePass1234"},
        headers=h,
    )
    client.cookies.clear()
    tok = client.post(
        "/api/auth/login",
        data={"username": "eve", "password": "EvePass1234"},
        headers={"X-Forwarded-For": "10.4.0.2"},
    ).json()["access_token"]
    # Non-admin can't list members.
    assert client.get("/api/users", headers={"Authorization": f"Bearer {tok}"}).status_code == 403


def test_error_codes_are_machine_readable(client):
    h = admin_headers(client, "10.9.0.1")
    # duplicate username -> 409 username_taken
    client.post(
        "/api/users",
        json={"username": "dup", "display_name": "Dup", "password": "DupPass123"},
        headers=h,
    )
    dup = client.post(
        "/api/users",
        json={"username": "dup", "display_name": "Dup", "password": "DupPass123"},
        headers=h,
    )
    assert dup.status_code == 409
    assert dup.json()["detail"]["code"] == "username_taken"

    # deleting a missing user -> 404 user_not_found
    missing = client.delete("/api/users/999999", headers=h)
    assert missing.status_code == 404
    assert missing.json()["detail"]["code"] == "user_not_found"


def test_cannot_delete_self_code(client):
    h = admin_headers(client, "10.9.0.2")
    me = client.get("/api/auth/me", headers=h).json()
    r = client.delete(f"/api/users/{me['id']}", headers=h)
    assert r.status_code == 400
    assert r.json()["detail"]["code"] == "cannot_delete_self"
