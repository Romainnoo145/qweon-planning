"""Vercel ASGI entrypoint. Migrations and demo initialization are explicit operator actions."""
from qweon.main import create_app

app = create_app()
