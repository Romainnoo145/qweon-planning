"""Platformbeheer: klantorganisaties aanmaken, hernoemen en blokkeren (alleen platformbeheer)."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from qweon.core.db import DbSession
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.platform import service

router = APIRouter(prefix="/api/platform", tags=["platform"])

PlatformAdmin = Annotated[Principal, Depends(require(Role.PLATFORM_ADMIN))]


def _required_text(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Vul dit veld in.")
    return value


class OrganisationIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(max_length=200)
    admin_email: EmailStr = Field(alias="adminEmail")
    admin_name: str = Field(alias="adminName", max_length=200)

    _text = field_validator("name", "admin_name")(_required_text)

    @field_validator("admin_email", mode="after")
    @classmethod
    def _email(cls, value: str) -> str:
        return value.strip().lower()


class OrganisationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    status: Literal["active", "suspended"] | None = None

    @field_validator("name")
    @classmethod
    def _name(cls, value: str | None) -> str | None:
        return None if value is None else _required_text(value)


class OrganisationOut(BaseModel):
    id: uuid.UUID
    name: str
    status: str
    user_count: int = Field(serialization_alias="userCount")
    created_at: datetime = Field(serialization_alias="createdAt")


@router.get("/organisations")
async def list_organisations(_: PlatformAdmin, db: DbSession) -> list[OrganisationOut]:
    rows = await service.list_organisations(db)
    return [OrganisationOut(**vars(row)) for row in rows]


@router.post("/organisations", status_code=status.HTTP_201_CREATED)
async def create_organisation(
    body: OrganisationIn, _: PlatformAdmin, request: Request, db: DbSession
) -> OrganisationOut:
    state = request.app.state
    organisation = await service.create_organisation(
        db, state.settings, state.mail, state.clock.now(), body.name, body.admin_email, body.admin_name
    )
    return OrganisationOut(
        id=organisation.id,
        name=organisation.name,
        status=organisation.status,
        user_count=1,
        created_at=organisation.created_at,
    )


@router.patch("/organisations/{organisation_id}")
async def update_organisation(
    organisation_id: uuid.UUID,
    body: OrganisationUpdate,
    _: PlatformAdmin,
    request: Request,
    db: DbSession,
) -> OrganisationOut:
    await service.update_organisation(
        db, request.app.state.clock.now(), organisation_id, body.name, body.status
    )
    row = next(r for r in await service.list_organisations(db) if r.id == organisation_id)
    return OrganisationOut(**vars(row))
