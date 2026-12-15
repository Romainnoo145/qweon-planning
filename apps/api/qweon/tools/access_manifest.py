"""Access-policy-manifest: per route het toegangsbeleid, gesorteerd.

Bijwerken:  python -m qweon.tools.access_manifest --write
Een route zonder beleid of met twee beleiden laat de build falen.
"""

import json
import sys
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, iter_route_contexts
from pydantic import SecretStr
from starlette.routing import Mount, Route, WebSocketRoute

MANIFEST_PATH = Path(__file__).resolve().parents[2] / "access-policy-manifest.json"
DEMO_MANIFEST_PATH = MANIFEST_PATH.with_name('access-policy-demo-manifest.json')


def _policies(dependant: Dependant) -> list[str]:
    found: list[str] = []
    call: Any = dependant.call
    policy = getattr(call, "qweon_policy", None)
    if policy:
        found.append(policy)
    for child in dependant.dependencies:
        found.extend(_policies(child))
    return found


def build_manifest(app: FastAPI) -> list[dict[str, str]]:
    """Loopt alle routes af, ook die in (geneste) routers (FastAPI 0.14x nest ze)."""
    entries: list[dict[str, str]] = []
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        if isinstance(route, (Mount, WebSocketRoute, Route)) and not isinstance(route, APIRoute):
            raise AssertionError(f"Onbekend routetype zonder toegangsbeleid: {route!r}")
        if not isinstance(route, APIRoute):
            raise AssertionError(f"Onbekend routetype zonder toegangsbeleid: {route!r}")
        dependant: Dependant | None = getattr(context, "dependant", None) or route.dependant
        path = context.path or route.path
        methods = context.methods or route.methods
        policies = sorted(set(_policies(dependant)))
        if len(policies) != 1:
            raise AssertionError(f"{path} heeft {len(policies)} beleid(en): {policies}")
        for method in sorted(methods):
            entries.append({"method": method, "path": path, "policy": policies[0]})
    return sorted(entries, key=lambda entry: (entry["path"], entry["method"]))


def main() -> None:
    from qweon.core.settings import Settings
    from qweon.main import create_app

    settings = Settings(
        _env_file=None,
        database_url=SecretStr("postgresql+asyncpg://manifest@localhost/none"),
    )
    for demo, path in ((False, MANIFEST_PATH), (True, DEMO_MANIFEST_PATH)):
        configured = settings.model_copy(update={'demo_enabled':demo,'demo_organisation_id':uuid.UUID(int=1) if demo else None})
        manifest = build_manifest(create_app(settings=configured))
        output = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
        if "--write" in sys.argv:
            path.write_text(output, encoding="utf-8")
            print(f"{len(manifest)} routes geschreven naar {path.name}")
        elif demo == ('--demo' in sys.argv):
            sys.stdout.write(output)


if __name__ == "__main__":
    main()
