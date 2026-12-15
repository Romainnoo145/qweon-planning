from datetime import timedelta
import uuid

import pytest
from pydantic import ValidationError
from sqlalchemy import select

from qweon.core.settings import Settings
from qweon.features.demo.models import DemoMail
from qweon.features.mail.sender import CaptureMailSender, Mail


async def test_capture_keeps_receipts_without_auth_links_and_expires_old_receipts(db, settings, clock, monkeypatch):
    def no_smtp(*args, **kwargs):
        raise AssertionError('Demo must not open SMTP')
    monkeypatch.setattr('smtplib.SMTP', no_smtp)
    db.add(DemoMail(recipient='old@example.com', subject='Old', created_at=clock.now()-timedelta(days=31)))
    await db.commit()
    await CaptureMailSender(settings, clock).send(Mail('demo@example.com', 'Uitnodiging', 'secret-auth-link'))
    receipts = list((await db.execute(select(DemoMail))).scalars())
    assert len(receipts) == 1
    assert receipts[0].recipient == 'demo@example.com'
    assert receipts[0].subject == 'Uitnodiging'
    assert not hasattr(receipts[0], 'text')
    assert 'secret-auth-link' not in repr(receipts[0].__dict__)


def test_production_demo_guard_and_secure_cookie():
    values = dict(_env_file=None, app_env='production', database_url='postgresql://localhost/qweon_demo_test',
                  web_base_url='https://demo.example.com', demo_enabled=True, demo_organisation_id=uuid.uuid4(),
                  demo_database_name='qweon_demo_test', mail_mode='capture')
    assert Settings(**values).cookie_secure
    for change in ({'demo_enabled':False}, {'demo_database_name':'live'}, {'web_base_url':'http://demo.example.com'}, {'bcrypt_rounds':4}):
        with pytest.raises(ValidationError):
            Settings(**{**values, **change})
