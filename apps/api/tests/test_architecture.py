"""Architectuurregels."""

import ast
from pathlib import Path

from qweon.core.db import Base
from qweon.core.scoping import OrgScoped

PACKAGE = Path(__file__).resolve().parents[1] / "qweon"
MAX_LINES = 300
# Alleen deze bestanden mogen over organisaties heen zoeken: de helper zelf, en auth om bij
# het inloggen de organisatie van een sessie of gebruiker te vinden. Nieuwe bestanden vallen
# er automatisch onder de regel.
SCOPING_EXEMPT = frozenset(
    {"core/scoping.py", "features/auth/access.py", "features/auth/service.py"}
)


def _python_files() -> list[Path]:
    return sorted(PACKAGE.rglob("*.py"))


def _relative(path: Path) -> str:
    return path.relative_to(PACKAGE).as_posix()


def test_backend_files_stay_under_300_lines() -> None:
    # Act
    too_long = [
        f"{_relative(path)} ({count})"
        for path in _python_files()
        if (count := len(path.read_text(encoding="utf-8").splitlines())) > MAX_LINES
    ]

    # Assert
    assert too_long == []


def test_org_scoped_models_are_only_queried_through_the_scoping_helper() -> None:
    # Arrange
    scoped = {
        mapper.class_.__name__
        for mapper in Base.registry.mappers
        if issubclass(mapper.class_, OrgScoped)
    }
    violations = []

    # Act
    for path in _python_files():
        relative = _relative(path)
        if relative in SCOPING_EXEMPT:
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            name = getattr(node.func, "id", None) or getattr(node.func, "attr", None)
            if name not in {"select", "update", "delete", "get"}:
                continue
            targets = [arg.id for arg in node.args if isinstance(arg, ast.Name)]
            violations += [f"{relative}:{node.lineno} {name}({t})" for t in targets if t in scoped]

    # Assert
    assert violations == [], "gebruik scoped_select/get_scoped voor organisatiedata"


def test_time_comes_from_the_injected_clock() -> None:
    # Act
    offenders = [
        _relative(path)
        for path in _python_files()
        if _relative(path) != "core/clock.py"
        and any(
            token in path.read_text(encoding="utf-8")
            for token in ("datetime.now(", "datetime.utcnow(", "time.time(")
        )
    ]

    # Assert
    assert offenders == []


def test_schema_is_owned_by_alembic() -> None:
    # Act
    offenders = [
        _relative(path)
        for path in _python_files()
        if "create_all(" in path.read_text(encoding="utf-8")
    ]

    # Assert
    assert offenders == []
