"""Team actions revoke access immediately and keep historical user references intact."""
from sqlalchemy import select
from qweon.core.roles import Role
from qweon.features.auth.models import Membership
from tests.factories import PASSWORD, bearer, login, make_org, make_session, make_user, signed_in

async def test_change_password_verifies_current_password_and_revokes_every_session(client, db, clock):
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)
    other = bearer(await make_session(db, clock, user))
    body = {'currentPassword': 'wrong-password', 'password': 'nieuw-veilig-wachtwoord'}
    assert (await client.post('/api/auth/password/change', headers=headers, json=body)).status_code == 422
    assert (await client.get('/api/auth/me', headers=other)).status_code == 200
    body['currentPassword'] = PASSWORD
    assert (await client.post('/api/auth/password/change', headers=headers, json=body)).status_code == 204
    assert (await client.get('/api/auth/me', headers=headers)).status_code == 401
    assert (await client.get('/api/auth/me', headers=other)).status_code == 401
    assert (await login(client, user.email)).status_code == 401
    assert (await login(client, user.email, 'nieuw-veilig-wachtwoord')).status_code == 200

async def test_change_password_requires_login_csrf_and_strong_password(client, db, clock):
    body = {'currentPassword': PASSWORD, 'password': 'short'}
    assert (await client.post('/api/auth/password/change', json=body)).status_code == 401
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)
    assert (await client.post('/api/auth/password/change', headers=headers, json=body)).status_code == 422
    await login(client, user.email)
    body['password'] = 'nieuw-veilig-wachtwoord'
    assert (await client.post('/api/auth/password/change', json=body)).status_code == 403

async def test_remove_member_keeps_history_identity_but_revokes_login_and_frees_email(client, db, clock):
    org = await make_org(db, clock)
    _, admin = await signed_in(db, clock, Role.ORG_ADMIN, org)
    member, session = await signed_in(db, clock, Role.PLANNER, org)
    old_email, old_name = member.email, member.name
    assert (await client.delete(f'/api/organisation/members/{member.id}', headers=admin)).status_code == 204
    assert (await client.get('/api/auth/me', headers=session)).status_code == 401
    assert (await login(client, old_email)).status_code == 401
    assert all(m['userId'] != str(member.id) for m in (await client.get('/api/organisation/members', headers=admin)).json())
    await db.refresh(member)
    assert member.name == old_name and not member.is_active and member.password_hash is None
    assert member.email != old_email
    assert (await db.execute(select(Membership).where(Membership.user_id == member.id))).scalar_one_or_none() is None
    invited = await client.post('/api/organisation/members', headers=admin, json={'email': old_email, 'name': old_name, 'role': 'planner'})
    assert invited.status_code == 201 and invited.json()['userId'] != str(member.id)

async def test_member_actions_are_tenant_scoped_admin_only_and_cannot_remove_self(client, db, clock):
    org = await make_org(db, clock)
    admin_user, admin = await signed_in(db, clock, Role.ORG_ADMIN, org)
    _, planner = await signed_in(db, clock, Role.PLANNER, org)
    other_org = await make_org(db, clock, 'Other')
    other = await make_user(db, clock, email='foreign@example.com', role=Role.PLANNER, organisation=other_org)
    for method, suffix in [('DELETE', ''), ('POST', '/password-reset')]:
        url = f'/api/organisation/members/{other.id}{suffix}'
        assert (await client.request(method, url, headers=admin)).status_code == 404
        assert (await client.request(method, url, headers=planner)).status_code == 403
    assert (await client.delete(f'/api/organisation/members/{admin_user.id}', headers=admin)).status_code == 409

async def test_admin_reset_rejects_pending_and_disabled_members(client, db, clock, mail):
    org = await make_org(db, clock)
    _, admin = await signed_in(db, clock, Role.ORG_ADMIN, org)
    member = await make_user(db, clock, email='member@example.com', role=Role.PLANNER, organisation=org)
    assert (await client.post(f'/api/organisation/members/{member.id}/password-reset', headers=admin)).status_code == 202
    assert mail.sent[-1].to == member.email and 'wachtwoord-herstellen#token=' in mail.sent[-1].text
    pending = await make_user(db, clock, email='pending@example.com', role=Role.PLANNER, organisation=org, password=None)
    assert (await client.post(f'/api/organisation/members/{pending.id}/password-reset', headers=admin)).status_code == 409
    await client.patch(f'/api/organisation/members/{member.id}', headers=admin, json={'active': False})
    assert (await client.post(f'/api/organisation/members/{member.id}/password-reset', headers=admin)).status_code == 409

async def test_admin_edits_member_name_but_not_own_role_or_blank_name(client, db, clock):
    org = await make_org(db, clock)
    me, admin = await signed_in(db, clock, Role.ORG_ADMIN, org)
    member = await make_user(db, clock, email='member@example.com', role=Role.PLANNER, organisation=org)
    result = await client.patch(f'/api/organisation/members/{member.id}', headers=admin, json={'name': 'Nieuwe naam', 'role': 'org_admin'})
    assert result.status_code == 200 and result.json()['name'] == 'Nieuwe naam'
    assert (await client.patch(f'/api/organisation/members/{member.id}', headers=admin, json={'name': ' '})).status_code == 422
    assert (await client.patch(f'/api/organisation/members/{me.id}', headers=admin, json={'role': 'planner'})).status_code == 409

async def test_changing_password_invalidates_outstanding_reset_link(client, db, clock, mail):
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)
    await client.post('/api/auth/password/forgot', json={'email': user.email})
    token = mail.sent[-1].text.split('#token=')[1].split()[0]
    response = await client.post('/api/auth/password/change', headers=headers, json={'currentPassword': PASSWORD, 'password': 'nieuw-veilig-wachtwoord'})
    assert response.status_code == 204
    reset = await client.post('/api/auth/password/reset', json={'token': token, 'password': 'ander-veilig-wachtwoord'})
    assert reset.status_code == 400
    assert (await login(client, user.email, 'nieuw-veilig-wachtwoord')).status_code == 200

async def test_change_password_throttles_incorrect_current_password(client, db, clock, settings):
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)
    for _ in range(settings.login_max_failures_per_email):
        assert (await client.post('/api/auth/password/change', headers=headers, json={'currentPassword': 'wrong-password', 'password': 'nieuw-veilig-wachtwoord'})).status_code == 422
    assert (await client.post('/api/auth/password/change', headers=headers, json={'currentPassword': PASSWORD, 'password': 'nieuw-veilig-wachtwoord'})).status_code == 429
    assert (await login(client, user.email)).status_code == 200
