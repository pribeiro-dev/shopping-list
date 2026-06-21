from __future__ import annotations

import secrets
from datetime import UTC, datetime

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .database import get_db
from .models import User

settings = get_settings()
# auto_error=False so a missing header isn't fatal — we fall back to the cookie.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="api/auth/login", auto_error=False)


def _effective_scheme(request: Request) -> str:
    """The scheme as seen by the client, trusting X-Forwarded-Proto only when a
    proxy is configured."""
    if settings.trusted_proxy_count > 0:
        forwarded = request.headers.get("x-forwarded-proto")
        if forwarded:
            return forwarded.split(",")[0].strip().lower()
    return request.url.scheme


def _cookie_secure(request: Request) -> bool:
    mode = settings.cookie_secure.lower()
    if mode == "true":
        return True
    if mode == "false":
        return False
    return _effective_scheme(request) == "https"  # "auto"


def set_auth_cookie(response: Response, request: Request, token: str) -> None:
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        max_age=settings.access_token_expire_minutes * 60,
        httponly=True,
        secure=_cookie_secure(request),
        samesite=settings.cookie_samesite,
        path="/",
    )


def clear_auth_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=settings.auth_cookie_name,
        path="/",
        httponly=True,
        secure=_cookie_secure(request),
        samesite=settings.cookie_samesite,
    )

# A throwaway hash used to spend ~constant time when the username doesn't exist,
# so login timing can't be used to enumerate valid usernames.
_DUMMY_HASH = bcrypt.hashpw(secrets.token_bytes(16), bcrypt.gensalt()).decode("utf-8")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def waste_password_time(password: str) -> None:
    """Run a verify against a dummy hash (constant-time login path)."""
    verify_password(password, _DUMMY_HASH)


def create_access_token(user_id: int) -> str:
    now = datetime.now(UTC).timestamp()
    payload = {
        "sub": str(user_id),
        "iat": now,
        "exp": now + settings.access_token_expire_minutes * 60,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def get_client_ip(request: Request) -> str:
    """Best-effort real client IP, honouring X-Forwarded-For only as far as the
    number of trusted proxy hops. Entries an attacker prepends sit to the left
    of the trusted span and are ignored, so the value can't be spoofed."""
    peer = request.client.host if request.client else "unknown"
    n = settings.trusted_proxy_count
    if n <= 0:
        return peer
    xff = request.headers.get("x-forwarded-for")
    chain = ([p.strip() for p in xff.split(",") if p.strip()] if xff else []) + [peer]
    idx = len(chain) - 1 - n
    if idx < 0:
        return peer  # misconfigured (more hops claimed than present) -> don't trust
    return chain[idx] or peer


def get_current_user(
    request: Request,
    header_token: str | None = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:
    credentials_exc = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    token = header_token or request.cookies.get(settings.auth_cookie_name)
    if not token:
        raise credentials_exc
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[settings.jwt_algorithm]
        )
        user_id = int(payload.get("sub"))
        issued_at = float(payload.get("iat", 0))
    except (jwt.PyJWTError, TypeError, ValueError):
        raise credentials_exc from None

    user = db.get(User, user_id)
    if user is None:
        raise credentials_exc

    # Revocation: reject tokens issued before the user's cutoff.
    if user.tokens_valid_after is not None:
        cutoff = user.tokens_valid_after
        if cutoff.tzinfo is None:
            cutoff = cutoff.replace(tzinfo=UTC)
        if issued_at < cutoff.timestamp():
            raise credentials_exc

    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user
