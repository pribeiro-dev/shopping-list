from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _now() -> datetime:
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(64), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_admin: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    language: Mapped[str] = mapped_column(String(5), default="en", nullable=False)
    accent: Mapped[str] = mapped_column(String(16), default="green", nullable=False)
    theme: Mapped[str] = mapped_column(String(8), default="system", nullable=False)
    # Forces a password change on next login (admin-created or admin-reset users).
    must_change_password: Mapped[bool] = mapped_column(
        Boolean, default=False, nullable=False
    )
    # Tokens issued before this instant are rejected (logout-everywhere on
    # password change / admin reset). NULL means no cutoff.
    tokens_valid_after: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class ShoppingList(Base):
    __tablename__ = "lists"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    created_by: Mapped[User] = relationship("User", foreign_keys=[created_by_id])
    items: Mapped[list[Item]] = relationship(
        "Item",
        back_populates="list",
        cascade="all, delete-orphan",
    )


class Item(Base):
    __tablename__ = "items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    list_id: Mapped[int] = mapped_column(
        ForeignKey("lists.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    quantity: Mapped[str | None] = mapped_column(String(60), nullable=True)
    is_checked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    added_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    checked_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_now, onupdate=_now
    )

    list: Mapped[ShoppingList] = relationship("ShoppingList", back_populates="items")
    added_by: Mapped[User] = relationship("User", foreign_keys=[added_by_id])
    checked_by: Mapped[User | None] = relationship("User", foreign_keys=[checked_by_id])
