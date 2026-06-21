from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..auth import hash_password, require_admin
from ..database import get_db
from ..errors import api_error
from ..models import User
from ..schemas import AdminUserCreate, PasswordReset, UserOut

router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> list[UserOut]:
    users = db.scalars(select(User).order_by(User.created_at.asc())).all()
    return [UserOut.model_validate(u) for u in users]


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: AdminUserCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> UserOut:
    username = payload.username.strip().lower()
    if db.scalar(select(User).where(User.username == username)):
        raise api_error(409, "username_taken", "That username is taken")

    user = User(
        username=username,
        display_name=payload.display_name.strip(),
        hashed_password=hash_password(payload.password),
        is_admin=payload.is_admin,
        must_change_password=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


def _admin_count(db: Session) -> int:
    return db.scalar(select(func.count(User.id)).where(User.is_admin.is_(True))) or 0


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> Response:
    if user_id == current_admin.id:
        raise api_error(400, "cannot_delete_self", "You can't delete your own account")

    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "user_not_found", "User not found")
    if user.is_admin and _admin_count(db) <= 1:
        raise api_error(400, "cannot_delete_last_admin", "Can't delete the last admin")

    db.delete(user)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{user_id}/reset-password", status_code=status.HTTP_204_NO_CONTENT)
def reset_password(
    user_id: int,
    payload: PasswordReset,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
) -> Response:
    user = db.get(User, user_id)
    if user is None:
        raise api_error(404, "user_not_found", "User not found")
    user.hashed_password = hash_password(payload.password)
    user.must_change_password = True
    user.tokens_valid_after = datetime.now(UTC)  # cut off old sessions
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
