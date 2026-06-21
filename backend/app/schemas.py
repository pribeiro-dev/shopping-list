from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

SupportedLanguage = Literal[
    "en", "zh", "hi", "es", "ar", "fr", "bn", "pt", "ru", "ur",
    "id", "de", "ja", "pcm", "mr", "te", "tr", "ta", "yue", "vi",
]
AccentPalette = Literal["green", "blue", "violet", "rose", "teal", "terracotta"]
ThemeMode = Literal["light", "dark", "system"]


# ---- Users / auth ----
class AdminUserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=64)
    display_name: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=8, max_length=128)
    is_admin: bool = False


class PasswordReset(BaseModel):
    password: str = Field(min_length=8, max_length=128)


class ChangePassword(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class MeUpdate(BaseModel):
    """Partial update of the signed-in user's own preferences."""
    language: SupportedLanguage | None = None
    accent: AccentPalette | None = None
    theme: ThemeMode | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    display_name: str
    is_admin: bool
    language: str
    accent: str
    theme: str
    must_change_password: bool = False


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- Lists ----
class ListCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ListUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ListOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    created_by: UserOut
    created_at: datetime
    item_count: int = 0
    checked_count: int = 0


# ---- Items ----
class ItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    quantity: str | None = Field(default=None, max_length=60)


class ItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    quantity: str | None = Field(default=None, max_length=60)
    is_checked: bool | None = None


class ItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    list_id: int
    name: str
    quantity: str | None
    is_checked: bool
    added_by: UserOut
    checked_by: UserOut | None
    created_at: datetime
    updated_at: datetime
