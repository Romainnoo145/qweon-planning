"""Verwachte fouten met een veilige, Nederlandse melding. Eén vorm voor alle endpoints:
{"detail": {"code": "...", "message": "..."}} met de passende HTTP-status.
"""

from typing import Any

from fastapi import Request
from fastapi.responses import JSONResponse


class DomainError(Exception):
    def __init__(
        self, status: int, code: str, message: str, details: dict[str, Any] | None = None
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        # Optionele, veilige aanvulling voor het scherm, bijvoorbeeld de betrokken ID's.
        self.details = details or {}


def not_found(what: str = "Dit item") -> DomainError:
    return DomainError(404, "not_found", f"{what} bestaat niet (meer).")


def check_revision(sent: int, current: int) -> None:
    """Optimistische vergrendeling: een verouderde revisie geeft 409, er wordt niets opgeslagen."""
    if sent != current:
        raise DomainError(
            409,
            "stale_revision",
            "Deze gegevens zijn intussen gewijzigd. Sluit het formulier en open het opnieuw.",
        )


async def domain_error_handler(_: Request, exc: Exception) -> JSONResponse:
    if not isinstance(exc, DomainError):
        raise exc
    return JSONResponse(
        status_code=exc.status,
        content={"detail": {**exc.details, "code": exc.code, "message": exc.message}},
    )
