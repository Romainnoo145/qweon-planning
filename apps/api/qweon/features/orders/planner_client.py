"""Plandienst (services/qweon-planner): adrescontrole (POST /resolve), routevoorstel (POST /plan)
en handmatige volgorde (POST /reorder).

Een interne HTTP-aanroep met de standaardbibliotheek (urllib in een thread): geen extra
productie-afhankelijkheid. httpx zou certifi (MPL-2.0) meenemen, dat buiten het licentiebeleid valt.
Nooit adressen of namen in logregels. Onbereikbaar of een 5xx-antwoord geeft 503; een onbruikbaar
antwoord 502. In beide gevallen verandert er niets aan de opdracht. Een 422 van /plan of
/reorder met een Nederlandse melding wordt doorgegeven als PLANNER_REJECTED.
"""

import asyncio
import json
import logging
import math
import urllib.error
import urllib.request
from collections.abc import Awaitable
from dataclasses import dataclass
from typing import Any, Protocol

from qweon.core.errors import DomainError

logger = logging.getLogger("qweon.orders")

TIMEOUT_SECONDS = 20.0
PLAN_TIMEOUT_SECONDS = 120.0
MAX_RESPONSE_BYTES = 256 * 1024
# Een voorstel bevat routegeometrie van hooguit tien busjes.
MAX_PLAN_RESPONSE_BYTES = 8 * 1024 * 1024


class Send(Protocol):
    """(url, JSON-body, time-out) -> (HTTP-status, antwoordbytes). Gooit OSError/TimeoutError als
    de dienst onbereikbaar is. Injecteerbaar zodat tests zonder netwerk draaien."""

    def __call__(self, url: str, body: bytes, *, timeout: float) -> Awaitable[tuple[int, bytes]]:
        ...


@dataclass(frozen=True)
class Resolved:
    lat: float
    lng: float


@dataclass(frozen=True)
class Unresolved:
    """Het adres moet worden gecorrigeerd; reason is de Nederlandse uitleg van de plandienst."""

    reason: str
    candidates: list[Any] | None = None


def _unavailable() -> DomainError:
    return DomainError(
        503,
        "PLANNER_UNAVAILABLE",
        "Adres controleren is tijdelijk niet mogelijk. Probeer het over een paar minuten opnieuw.",
    )


def _invalid() -> DomainError:
    return DomainError(
        502,
        "PLANNER_INVALID_RESPONSE",
        "De adrescontrole gaf een onbruikbaar antwoord. Probeer het later opnieuw.",
    )


def _routes_unavailable() -> DomainError:
    return DomainError(
        503,
        "PLANNER_UNAVAILABLE",
        "De routeberekening is tijdelijk niet bereikbaar. Uw opdrachten zijn bewaard.",
    )


def routes_invalid() -> DomainError:
    return DomainError(
        502,
        "PLANNER_INVALID_RESPONSE",
        "De routeberekening gaf een onbruikbaar antwoord. Probeer het later opnieuw.",
    )


def _coordinate(value: Any, limit: int) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    number = float(value)
    return number if math.isfinite(number) and abs(number) <= limit else None


def parse_resolution(payload: Any) -> Resolved | Unresolved:
    if isinstance(payload, dict):
        address = payload.get("address")
        coordinates = address.get("coordinates") if isinstance(address, dict) else None
        if isinstance(coordinates, dict):
            lat = _coordinate(coordinates.get("lat"), 90)
            lng = _coordinate(coordinates.get("lng"), 180)
            if lat is not None and lng is not None:
                return Resolved(lat=lat, lng=lng)
        reason = payload.get("reason")
        if isinstance(reason, str) and reason.strip():
            candidates = payload.get("candidates")
            return Unresolved(
                reason=reason.strip(),
                candidates=candidates if isinstance(candidates, list) else None,
            )
    raise _invalid()


def _post_blocking(url: str, body: bytes, timeout: float) -> tuple[int, bytes]:
    request = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    try:
        # Alleen http(s): PlannerClient weigert andere schema's (geen file:// via urllib).
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read(MAX_PLAN_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as error:
        # 4xx/5xx is een antwoord, geen storing van het netwerk.
        with error:
            return error.code, error.read(MAX_RESPONSE_BYTES + 1)


async def urllib_send(url: str, body: bytes, *, timeout: float) -> tuple[int, bytes]:
    return await asyncio.to_thread(_post_blocking, url, body, timeout)


class PlannerClient:
    """Dunne client voor de plandienst."""

    def __init__(self, base_url: str, send: Send = urllib_send) -> None:
        if not base_url.startswith(("http://", "https://")):
            raise ValueError("planner_url moet met http:// of https:// beginnen.")
        self.base_url = base_url.rstrip("/")
        self.send = send

    async def resolve(self, *, name: str | None, address: str, country_code: str = 'NL') -> Resolved | Unresolved:
        body: dict[str, str] = {"address": address}
        if country_code != 'NL':
            body['countryCode'] = country_code
        if name:
            body["name"] = name
        try:
            status, raw = await self.send(
                f"{self.base_url}/resolve", json.dumps(body).encode(), timeout=TIMEOUT_SECONDS
            )
        except (OSError, TimeoutError) as exc:
            # urllib.error.URLError is een OSError: geweigerd, DNS, time-out.
            logger.warning("planner_unreachable", extra={"error": type(exc).__name__})
            raise _unavailable() from exc
        if status >= 500:
            logger.warning("planner_failed", extra={"status": status})
            raise _unavailable()
        if status != 200 or len(raw) > MAX_RESPONSE_BYTES:
            logger.warning("planner_rejected", extra={"status": status})
            raise _invalid()
        try:
            payload = json.loads(raw)
        except ValueError as exc:
            raise _invalid() from exc
        return parse_resolution(payload)

    async def plan(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Routevoorstel berekenen; geeft het ongecontroleerde antwoord (een dict) terug."""
        return await self._routes("/plan", payload)

    async def reorder(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Eén route in de gegeven volgorde laten narekenen; geeft het hele voorstel terug."""
        return await self._routes("/reorder", payload)

    async def _routes(self, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        body = json.dumps(payload, separators=(",", ":")).encode()
        try:
            status, raw = await self.send(
                f"{self.base_url}{path}", body, timeout=PLAN_TIMEOUT_SECONDS
            )
        except (OSError, TimeoutError) as exc:
            logger.warning("planner_unreachable", extra={"error": type(exc).__name__, "path": path})
            raise _routes_unavailable() from exc
        if status >= 500:
            logger.warning("planner_failed", extra={"status": status, "path": path})
            raise _routes_unavailable()
        try:
            answer = json.loads(raw) if len(raw) <= MAX_PLAN_RESPONSE_BYTES else None
        except ValueError:
            answer = None
        if status == 422 and isinstance(answer, dict):
            error, code = answer.get("error"), answer.get("code")
            if isinstance(error, str) and error.strip():
                planner_code = code if isinstance(code, str) else None
                logger.info("planner_rejected", extra={"path": path, "code": planner_code})
                raise DomainError(
                    422, "PLANNER_REJECTED", error.strip()[:500], {"plannerCode": planner_code}
                )
        if status != 200 or not isinstance(answer, dict):
            logger.warning("planner_invalid", extra={"status": status, "path": path})
            raise routes_invalid()
        return answer
