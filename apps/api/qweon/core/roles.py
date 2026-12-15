"""Rollen en de ingelogde gebruiker (principal) zoals die per verzoek bekend is."""

import uuid
from dataclasses import dataclass
from enum import StrEnum


class Role(StrEnum):
    PLATFORM_ADMIN = "platform_admin"
    ORG_ADMIN = "org_admin"
    PLANNER = "planner"
    DRIVER = "driver"


ORGANISATION_ROLES = (Role.ORG_ADMIN, Role.PLANNER, Role.DRIVER)
WEB_ROLES = frozenset({Role.PLATFORM_ADMIN, Role.ORG_ADMIN, Role.PLANNER})


@dataclass(frozen=True)
class Principal:
    user_id: uuid.UUID
    session_id: uuid.UUID
    role: Role
    organisation_id: uuid.UUID | None
    email: str
    name: str

    def require_organisation(self) -> uuid.UUID:
        if self.organisation_id is None:
            raise PermissionError("Deze actie hoort bij een organisatie.")
        return self.organisation_id
