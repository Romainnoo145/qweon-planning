"""FastAPI-applicatie. Start met: uvicorn qweon.main:create_app --factory"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text

from qweon.core.clock import Clock, SystemClock
from qweon.core.db import DbSession, make_engine, make_session_factory
from qweon.core.errors import DomainError, domain_error_handler
from qweon.core.logging import RequestContextMiddleware, SecurityHeadersMiddleware, configure_logging
from qweon.core.settings import Settings, load_settings
from qweon.features.auth.access import public
from qweon.features.auth.api import router as auth_router
from qweon.features.auth.profile import router as profile_router
from qweon.features.driver.api import router as driver_router
from qweon.features.demo.api import router as demo_router
from qweon.features.fleet.api import router as fleet_router
from qweon.features.mail.sender import MailSender, make_mail_sender
from qweon.features.orders.api import router as orders_router
from qweon.features.orders.planner_client import PlannerClient
from qweon.features.organisation.api import router as organisation_router
from qweon.features.planning.api import router as planning_router
from qweon.features.platform.api import router as platform_router

logger = logging.getLogger("qweon")


def create_app(
    settings: Settings | None = None,
    clock: Clock | None = None,
    mail: MailSender | None = None,
    planner: PlannerClient | None = None,
) -> FastAPI:
    settings = settings or load_settings()
    configure_logging(settings.log_level)
    engine = make_engine(settings.database_url.get_secret_value())

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        yield
        await engine.dispose()

    app = FastAPI(
        title="Qweon API",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.clock = clock or SystemClock()
    app.state.mail = mail or make_mail_sender(settings)
    app.state.planner = planner or PlannerClient(settings.planner_url)
    app.state.engine = engine
    app.state.sessions = make_session_factory(engine)

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(RequestContextMiddleware)

    app.add_exception_handler(DomainError, domain_error_handler)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Zonder de ingevoerde waarden: die kunnen wachtwoorden bevatten.
        errors = [
            {"loc": list(error.get("loc", ())), "msg": error.get("msg", "Ongeldige invoer.")}
            for error in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": errors})

    @app.exception_handler(Exception)
    async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
        logger.error("unhandled_error", exc_info=exc)
        return JSONResponse(status_code=500, content={"detail": "Er ging iets mis."})

    @app.get("/health", include_in_schema=False, dependencies=[Depends(public)])
    async def health(db: DbSession) -> JSONResponse:
        try:
            await db.execute(text("SELECT 1"))
        except Exception:
            logger.error("health_database_unavailable")
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content={"status": "degraded", "database": "unavailable"},
            )
        return JSONResponse(content={"status": "ok", "database": "ok"})

    app.include_router(auth_router)
    app.include_router(profile_router)
    app.include_router(driver_router)
    app.include_router(fleet_router)
    app.include_router(orders_router)
    app.include_router(organisation_router)
    app.include_router(planning_router)
    app.include_router(platform_router)
    if settings.demo_enabled:
        app.include_router(demo_router)
    return app
