import re

import httpx
import pytest
from fastapi import FastAPI

from qweon.cli import CliError, run
from qweon.core.settings import Settings
from qweon.features.mail.sender import MemoryMailSender

PASSWORD = "nieuw-sterk-wachtwoord"


def _token(mail: MemoryMailSender) -> str:
    match = re.search(r"#token=([A-Za-z0-9_-]+)", mail.sent[-1].text)
    assert match
    return match.group(1)


async def test_create_organisation_invites_admin_who_can_then_log_in(
    app: FastAPI, client: httpx.AsyncClient, settings: Settings
) -> None:
    # Arrange
    mail = MemoryMailSender()

    # Act
    output = await run(
        [
            "create-organisation",
            "--name",
            "Van Dijk Transport",
            "--admin-email",
            "Beheer@VanDijk.nl",
            "--admin-name",
            "Anna",
        ],
        settings,
        mail,
    )
    accept = await client.post(
        "/api/auth/invitations/accept",
        json={"token": _token(mail), "name": "Anna de Vries", "password": PASSWORD},
    )
    login = await client.post(
        "/api/auth/login", json={"email": "beheer@vandijk.nl", "password": PASSWORD}
    )
    listing = await run(["list-organisations"], settings, mail)

    # Assert
    assert "Van Dijk Transport" in output and "beheer@vandijk.nl" in output
    assert PASSWORD not in output and _token(mail) not in output
    assert accept.status_code == 204
    assert login.status_code == 200
    assert login.json()["role"] == "org_admin"
    assert listing == "Van Dijk Transport\tactive\t1 gebruiker(s)"


async def test_create_platform_admin_is_idempotent(app: FastAPI, settings: Settings) -> None:
    # Arrange
    mail = MemoryMailSender()
    argv = ["create-platform-admin", "--email", "ops@qweon.nl", "--name", "Ops"]

    # Act
    first = await run(argv, settings, mail)
    second = await run(argv, settings, mail)

    # Assert
    assert "aangemaakt" in first
    assert "bestaat al" in second
    assert len(mail.sent) == 1


async def test_existing_email_is_not_reused_for_a_new_organisation(
    app: FastAPI, settings: Settings
) -> None:
    # Arrange
    mail = MemoryMailSender()
    base = ["create-organisation", "--admin-email", "beheer@a.nl", "--admin-name", "A"]
    await run([*base, "--name", "A"], settings, mail)

    # Act + Assert
    with pytest.raises(CliError, match="al in gebruik"):
        await run([*base, "--name", "B"], settings, mail)


@pytest.mark.parametrize("email", ["geen-email", "a@", "@b.nl"])
async def test_invalid_email_is_rejected(app: FastAPI, settings: Settings, email: str) -> None:
    # Act + Assert
    with pytest.raises(CliError, match="Ongeldig e-mailadres"):
        await run(["create-platform-admin", "--email", email, "--name", "X"], settings)


async def test_purge_expired_reports_what_it_removed(app: FastAPI, settings: Settings) -> None:
    # Act
    output = await run(["purge-expired"], settings, MemoryMailSender())

    # Assert
    assert output.startswith("Verwijderd: ")
    assert "sessies" in output and "linktokens" in output
