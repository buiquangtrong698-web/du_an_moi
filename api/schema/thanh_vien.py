from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

MemberPosition = Literal["Thành viên", "Trưởng nhóm", "Phó nhóm"]


class MemberBase(BaseModel):
    username: str
    email: str | None = None
    full_name: str
    nickname: str | None = None
    avatar_url: str | None = None
    role: Literal["user", "admin"] = "user"
    position: MemberPosition = "Thành viên"
    is_featured: bool = False
    introduction: str | None = None


class MemberCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: EmailStr | None = None
    password: str = Field(min_length=6, max_length=128)
    full_name: str = Field(min_length=1, max_length=100)
    nickname: str = Field(min_length=1, max_length=80)
    avatar_url: str | None = Field(default=None, max_length=2_000_000)
    introduction: str | None = Field(default=None, max_length=5000)

    @field_validator("email", mode="before")
    @classmethod
    def blank_email_is_none(cls, value):
        if isinstance(value, str) and not value.strip():
            return None
        return value


class LoginRequest(BaseModel):
    username: str | None = None
    email: EmailStr | None = None
    password: str


class PasswordChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class MemberUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=1, max_length=100)
    nickname: str | None = Field(default=None, min_length=1, max_length=80)
    avatar_url: str | None = Field(default=None, max_length=2_000_000)
    introduction: str | None = Field(default=None, max_length=5000)


class AdminMemberUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "admin"] | None = None
    position: MemberPosition | None = None
    is_active: bool | None = None
    is_featured: bool | None = None


class MemberPositionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    position: MemberPosition


class MemberRead(MemberBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    is_active: bool
    is_online: bool = False
    created_at: datetime
    updated_at: datetime


class MemberSummaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str
    nickname: str | None
    avatar_url: str | None
    role: str
    position: MemberPosition
    is_featured: bool
    is_online: bool = False
    introduction: str | None
