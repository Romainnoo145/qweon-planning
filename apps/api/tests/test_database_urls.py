import ssl
from qweon.core.db import connection_options


def test_managed_postgres_url_keeps_verified_tls_and_asyncpg_driver():
    url, options = connection_options('postgresql://user:example@db.example/qweon_demo_test?sslmode=require&channel_binding=require')
    assert url.drivername == 'postgresql+asyncpg'
    assert 'sslmode' not in url.query and 'channel_binding' not in url.query
    assert options['ssl'].verify_mode == ssl.CERT_REQUIRED
    assert options['ssl'].check_hostname


def test_local_asyncpg_url_is_unchanged():
    url, options = connection_options('postgresql+asyncpg://user:example@localhost/qweon_demo_test')
    assert url.host == 'localhost'
    assert options == {}


def test_cloud_and_local_runtime_dependencies_match():
    import tomllib
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    config = tomllib.loads((root / 'pyproject.toml').read_text())
    requirements = [line.strip() for line in (root / 'requirements.txt').read_text().splitlines()
                    if line.strip() and not line.startswith('#')]
    assert config['project']['dependencies'] == requirements
