"""Pydantic v2 request and response validation schemas."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

USERNAME_REGEX = re.compile(r"^[a-zA-Z0-9_.-]{3,30}$")
PHONE_CLEAN_REGEX = re.compile(r"[\s\-().]+")
PHONE_VALID_REGEX = re.compile(r"^\+?[1-9]\d{6,14}$")
SPECIAL_CHAR_REGEX = re.compile(r"[!@#$%^&*(),.?\":{}|<>\[\]\\\/`~_+=-]")

GenderOption = Literal["prefer_not_to_say", "male", "female", "non_binary", "other"]


def validate_password_strength(password: str) -> str:
    """Enforce strong password complexity rules."""
    errors: list[str] = []
    if len(password) < 8:
        errors.append("at least 8 characters")
    if len(password) > 128:
        errors.append("no more than 128 characters")
    if not re.search(r"[A-Z]", password):
        errors.append("one uppercase letter")
    if not re.search(r"[a-z]", password):
        errors.append("one lowercase letter")
    if not re.search(r"\d", password):
        errors.append("one number")
    if not SPECIAL_CHAR_REGEX.search(password):
        errors.append("one special character")
    if errors:
        raise ValueError(f"Password must contain {', '.join(errors)}.")
    return password


def validate_mobile(value: str) -> str:
    """Normalize and validate an international or local mobile number."""
    cleaned = PHONE_CLEAN_REGEX.sub("", value.strip())
    # Allow leading 0 for local formats as long as total digits >= 7
    if not re.match(r"^\+?\d{7,15}$", cleaned):
        raise ValueError("Please enter a valid mobile number (7 to 15 digits, optional + prefix).")
    return cleaned


def validate_full_name(value: str) -> str:
    """Trim and validate full name."""
    cleaned = " ".join(value.strip().split())
    if len(cleaned) < 2 or len(cleaned) > 100:
        raise ValueError("Full name must be between 2 and 100 characters.")
    if re.search(r"[<>\"';{}]", cleaned):
        raise ValueError("Full name contains disallowed characters.")
    return cleaned


class SignupRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    username: str = Field(..., min_length=3, max_length=30)
    email: EmailStr
    mobile_number: str = Field(..., min_length=7, max_length=25)
    password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=1, max_length=128)
    gender: GenderOption | None = None
    accept_terms: bool

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str) -> str:
        return validate_full_name(v)

    @field_validator("username")
    @classmethod
    def check_username(cls, v: str) -> str:
        cleaned = v.strip()
        if not USERNAME_REGEX.match(cleaned):
            raise ValueError(
                "Username must be 3-30 characters and contain only letters, numbers, '.', '-', or '_'."
            )
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()

    @field_validator("mobile_number")
    @classmethod
    def check_mobile(cls, v: str) -> str:
        return validate_mobile(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return validate_password_strength(v)

    @field_validator("gender", mode="before")
    @classmethod
    def empty_gender_to_none(cls, v: str | None) -> str | None:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        return v.strip().lower()

    @field_validator("accept_terms")
    @classmethod
    def must_accept_terms(cls, v: bool) -> bool:
        if not v:
            raise ValueError("You must accept the Terms and Conditions to create an account.")
        return v

    @model_validator(mode="after")
    def passwords_match(self) -> "SignupRequest":
        if self.password != self.confirm_password:
            raise ValueError("Password and confirm password do not match.")
        return self


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)
    remember_me: bool = False

    @field_validator("identifier")
    @classmethod
    def strip_identifier(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Email or username is required.")
        return cleaned


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    mobile_number: str = Field(..., min_length=7, max_length=25)
    gender: GenderOption | None = None

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str) -> str:
        return validate_full_name(v)

    @field_validator("mobile_number")
    @classmethod
    def check_mobile(cls, v: str) -> str:
        return validate_mobile(v)

    @field_validator("gender", mode="before")
    @classmethod
    def empty_gender_to_none(cls, v: str | None) -> str | None:
        if v is None or (isinstance(v, str) and not v.strip()):
            return None
        return v.strip().lower()


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_new_password: str = Field(..., min_length=1, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, v: str) -> str:
        return validate_password_strength(v)

    @model_validator(mode="after")
    def verify_match_and_difference(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_new_password:
            raise ValueError("New password and confirmation do not match.")
        if self.current_password == self.new_password:
            raise ValueError("New password must be different from your current password.")
        return self


class ForgotPasswordRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: EmailStr) -> str:
        return str(v).strip().lower()


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=16, max_length=256)
    new_password: str = Field(..., min_length=8, max_length=128)
    confirm_password: str = Field(..., min_length=1, max_length=128)

    @field_validator("token")
    @classmethod
    def strip_token(cls, v: str) -> str:
        return v.strip()

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, v: str) -> str:
        return validate_password_strength(v)

    @model_validator(mode="after")
    def passwords_match(self) -> "ResetPasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Password and confirm password do not match.")
        return self


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    username: str
    email: str
    mobile_number: str
    gender: str | None = None
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AuthSuccessResponse(BaseModel):
    message: str
    user: UserResponse


class MessageResponse(BaseModel):
    message: str
