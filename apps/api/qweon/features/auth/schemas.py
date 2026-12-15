"""Invoer en uitvoer van de auth-endpoints. Validatie aan de rand."""

import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from qweon.core.security import password_problem
from qweon.features.demo.schemas import DemoMetadata


class _In(BaseModel):
    # Geen automatische strip: wachtwoorden blijven exact zoals ingevoerd.
    model_config = ConfigDict(extra="forbid")


def _normalise_email(value: str) -> str:
    return value.strip().lower()


class LoginIn(_In):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)

    _email = field_validator("email", mode="after")(_normalise_email)


class ForgotPasswordIn(_In):
    email: EmailStr

    _email = field_validator("email", mode="after")(_normalise_email)


def _check_password(value: str) -> str:
    problem = password_problem(value)
    if problem:
        raise ValueError(problem)
    return value


class ResetPasswordIn(_In):
    token: str = Field(min_length=20, max_length=100)
    password: str

    _password = field_validator("password")(_check_password)


class AcceptInvitationIn(_In):
    token: str = Field(min_length=20, max_length=100)
    name: str = Field(min_length=1, max_length=200)
    password: str

    _password = field_validator("password")(_check_password)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Vul je naam in.")
        return value


class OrganisationOut(BaseModel):
    id: uuid.UUID
    name: str


class MeOut(BaseModel):
    id: uuid.UUID
    email: str
    name: str
    role: str
    organisation: OrganisationOut | None
    demo: DemoMetadata | None = None
    avatar_url: str | None = Field(default=None, serialization_alias="avatarUrl")


class ChangePasswordIn(_In):
    current_password: str = Field(alias="currentPassword", min_length=1, max_length=200)
    password: str
    _password = field_validator("password")(_check_password)
