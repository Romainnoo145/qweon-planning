import json
import logging
from collections.abc import Iterator

import httpx
import pytest

from qweon.core.logging import JsonFormatter


class _Capture(logging.Handler):
    def __init__(self) -> None:
        super().__init__()
        self.lines: list[dict[str, object]] = []
        self.setFormatter(JsonFormatter())

    def emit(self, record: logging.LogRecord) -> None:
        self.lines.append(json.loads(self.format(record)))


@pytest.fixture
def captured_logs(app: object) -> Iterator[list[dict[str, object]]]:
    handler = _Capture()
    logger = logging.getLogger("qweon")
    logger.addHandler(handler)
    yield handler.lines
    logger.removeHandler(handler)


async def test_health_reports_database_and_sets_security_headers(
    client: httpx.AsyncClient,
) -> None:
    # Act
    response = await client.get("/health")

    # Assert
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["cache-control"] == "no-store"


async def test_api_docs_are_not_public(client: httpx.AsyncClient) -> None:
    # Act
    statuses = [(await client.get(p)).status_code for p in ("/docs", "/redoc", "/openapi.json")]

    # Assert
    assert statuses == [404, 404, 404]


async def test_request_id_is_echoed_only_when_safe(client: httpx.AsyncClient) -> None:
    # Act
    safe = await client.get("/health", headers={"X-Request-ID": "abc12345-run"})
    unsafe = await client.get("/health", headers={"X-Request-ID": "<script>"})

    # Assert
    assert safe.headers["x-request-id"] == "abc12345-run"
    assert unsafe.headers["x-request-id"] != "<script>"
    assert len(unsafe.headers["x-request-id"]) == 32


def test_running_migrations_does_not_silence_the_application_logger(database_url: str) -> None:
    # Arrange: de database_url-fixture heeft de Alembic-migraties al gedraaid.

    # Act
    logger = logging.getLogger("qweon")

    # Assert
    assert logger.disabled is False


async def test_request_log_is_structured_and_never_contains_credentials(
    client: httpx.AsyncClient, captured_logs: list[dict[str, object]]
) -> None:
    # Act
    await client.post(
        "/api/auth/login", json={"email": "iemand@a.nl", "password": "NIET-ECHT-testwachtwoord"}
    )

    # Assert
    request_lines = [line for line in captured_logs if line["event"] == "http_request"]
    assert request_lines, captured_logs
    line = request_lines[-1]
    assert line["route"] == "/api/auth/login"
    assert line["status"] == 401
    assert isinstance(line["duration_ms"], float)
    assert isinstance(line["request_id"], str)
    dumped = json.dumps(captured_logs)
    assert "NIET-ECHT-testwachtwoord" not in dumped
    assert "iemand@a.nl" not in dumped
