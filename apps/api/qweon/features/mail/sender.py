"""E-mail versturen via één adapter. Productie: SMTP. Ontwikkeling: log. Tests: geheugen."""

import asyncio
import logging
import smtplib
import ssl
from datetime import timedelta
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from qweon.core.settings import Settings
from qweon.core.clock import Clock, SystemClock

logger = logging.getLogger("qweon.mail")


@dataclass(frozen=True)
class Mail:
    to: str
    subject: str
    text: str


class MailSender(Protocol):
    async def send(self, mail: Mail) -> None: ...


class MemoryMailSender:
    def __init__(self) -> None:
        self.sent: list[Mail] = []

    async def send(self, mail: Mail) -> None:
        self.sent.append(mail)


class LogMailSender:
    """Alleen voor ontwikkeling (productie weigert MAIL_MODE=log): toont de mail in de log."""

    async def send(self, mail: Mail) -> None:
        logger.info("mail_logged", extra={"to": mail.to, "subject": mail.subject, "text": mail.text})


class CaptureMailSender:
    """Record delivery receipts in the demo DB. Never send mail or store login links."""
    def __init__(self, settings: Settings, clock: Clock | None = None) -> None:
        self._settings = settings
        self._clock = clock or SystemClock()

    async def send(self, mail: Mail) -> None:
        from sqlalchemy import delete
        from qweon.core.db import make_engine, make_session_factory
        from qweon.features.demo.models import DemoMail

        engine = make_engine(self._settings.database_url.get_secret_value())
        try:
            async with make_session_factory(engine)() as db:
                now = self._clock.now()
                await db.execute(delete(DemoMail).where(DemoMail.created_at < now - timedelta(days=30)))
                db.add(DemoMail(recipient=mail.to, subject=mail.subject[:255], created_at=now))
                await db.commit()
        finally:
            await engine.dispose()
        logger.info('demo_mail_captured')


class SmtpMailSender:
    def __init__(self, settings: Settings) -> None:
        if not settings.smtp_host:
            raise ValueError("SMTP_HOST ontbreekt")
        self._host = settings.smtp_host
        self._settings = settings

    def _send_blocking(self, mail: Mail) -> None:
        settings = self._settings
        message = EmailMessage()
        message["From"] = settings.mail_from
        message["To"] = mail.to
        message["Subject"] = mail.subject
        message.set_content(mail.text)
        with smtplib.SMTP(self._host, settings.smtp_port, timeout=15) as client:
            if settings.smtp_starttls:
                client.starttls(context=ssl.create_default_context())
            if settings.smtp_username and settings.smtp_password:
                client.login(settings.smtp_username, settings.smtp_password.get_secret_value())
            client.send_message(message)

    async def send(self, mail: Mail) -> None:
        await asyncio.to_thread(self._send_blocking, mail)
        logger.info("mail_sent", extra={"subject": mail.subject})


def make_mail_sender(settings: Settings) -> MailSender:
    if settings.mail_mode == 'capture':
        return CaptureMailSender(settings)
    if settings.mail_mode == "smtp":
        return SmtpMailSender(settings)
    if settings.mail_mode == "memory":
        return MemoryMailSender()
    return LogMailSender()
