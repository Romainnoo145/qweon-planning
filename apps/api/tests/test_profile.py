import io
from PIL import Image
from qweon.core.roles import Role
from tests.factories import signed_in, make_org, login


def picture():
    output = io.BytesIO()
    Image.new('RGB', (400, 300), '#2a503a').save(output, 'PNG')
    return output.getvalue()


async def test_profile_name_and_avatar_persist_and_are_private(client, db, clock):
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.ORG_ADMIN, org)
    _, other = await signed_in(db, clock, Role.PLANNER, org)
    assert (await client.patch('/api/auth/profile', headers=headers, json={'name': '  Nieuwe naam  '})).status_code == 204
    assert (await client.get('/api/auth/me', headers=headers)).json()['name'] == 'Nieuwe naam'
    assert (await client.put('/api/auth/avatar', headers=headers, content=picture())).status_code == 204
    me = (await client.get('/api/auth/me', headers=headers)).json()
    assert me['avatarUrl'].startswith('/api/auth/avatar?v=')
    avatar = await client.get(me['avatarUrl'], headers=headers)
    assert avatar.status_code == 200 and avatar.headers['content-type'] == 'image/webp'
    assert avatar.headers['cache-control'] == 'private, no-store'
    image = Image.open(io.BytesIO(avatar.content))
    assert image.size == (256, 256)
    assert (await client.get(me['avatarUrl'], headers=other)).status_code == 404
    assert (await client.get(me['avatarUrl'])).status_code == 401
    assert (await client.delete('/api/auth/avatar', headers=headers)).status_code == 204
    assert (await client.get('/api/auth/me', headers=headers)).json()['avatarUrl'] is None
    assert (await client.get('/api/auth/avatar', headers=headers)).status_code == 404


async def test_profile_validates_content_size_name_and_cookie_csrf(client, db, clock):
    org = await make_org(db, clock)
    user, headers = await signed_in(db, clock, Role.PLANNER, org)
    assert (await client.patch('/api/auth/profile', headers=headers, json={'name': ' '})).status_code == 422
    assert (await client.patch('/api/auth/profile', headers=headers, json={'name': 'Naam', 'email': 'other@example.com'})).status_code == 422
    for content in [b'<svg><script>alert(1)</script></svg>', b'not-an-image']:
        assert (await client.put('/api/auth/avatar', headers=headers, content=content)).status_code == 422
    assert (await client.put('/api/auth/avatar', headers=headers, content=b'x'*(2*1024*1024+1))).status_code == 413
    await login(client, user.email)
    assert (await client.put('/api/auth/avatar', content=picture())).status_code == 403
    assert (await client.delete('/api/auth/avatar')).status_code == 403
