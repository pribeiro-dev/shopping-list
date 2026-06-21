from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import (
    clear_auth_cookie,
    create_access_token,
    get_client_ip,
    get_current_user,
    hash_password,
    set_auth_cookie,
    verify_password,
    waste_password_time,
)
from ..database import get_db
from ..errors import api_error
from ..models import User
from ..ratelimit import login_limiter
from ..schemas import ChangePassword, MeUpdate, Token, UserOut

router = APIRouter(prefix="/api/auth", tags=["auth"])

_INVALID = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED, detail="Wrong username or password"
)


@router.post("/login", response_model=Token)
def login(
    request: Request,
    response: Response,
    form: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
) -> Token:
    username = form.username.strip().lower()
    ip = get_client_ip(request)

    wait = login_limiter.retry_after(ip, username)
    if wait > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Try again later.",
            headers={"Retry-After": str(wait)},
        )

    user = db.scalar(select(User).where(User.username == username))
    if user is None:
        waste_password_time(form.password)  # constant-time: no user-exists signal
        login_limiter.record_failure(ip, username)
        raise _INVALID
    if not verify_password(form.password, user.hashed_password):
        login_limiter.record_failure(ip, username)
        raise _INVALID

    login_limiter.record_success(ip, username)
    token = create_access_token(user.id)
    set_auth_cookie(response, request, token)
    return Token(access_token=token, user=UserOut.model_validate(user))


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request, response: Response) -> Response:
    # Clears the browser session cookie. Doesn't revoke server-side (a single
    # device signing out shouldn't kill other sessions).
    clear_auth_cookie(response, request)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.post("/change-password", response_model=Token)
def change_password(
    request: Request,
    payload: ChangePassword,
    response: Response,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Token:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise api_error(400, "wrong_current_password", "Current password is incorrect")

    # Revoke other sessions, then mint a fresh token so this client stays in.
    current_user.tokens_valid_after = datetime.now(UTC)
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.must_change_password = False
    db.commit()
    db.refresh(current_user)

    token = create_access_token(current_user.id)
    set_auth_cookie(response, request, token)
    return Token(access_token=token, user=UserOut.model_validate(current_user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: MeUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    data = payload.model_dump(exclude_unset=True, exclude_none=True)
    for field, value in data.items():
        setattr(current_user, field, value)
    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)
