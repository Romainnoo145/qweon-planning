"""Own profile and a small, normalized avatar. Images are durable in the database."""
import io
import uuid
import warnings
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from PIL import Image, ImageOps, UnidentifiedImageError
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select

from qweon.core.db import DbSession
from qweon.core.errors import DomainError
from qweon.core.roles import Principal, Role
from qweon.features.auth.access import require
from qweon.features.auth.models import User

router = APIRouter(prefix='/api/auth', tags=['profile'])
WebUser = Annotated[Principal, Depends(require(Role.PLATFORM_ADMIN, Role.ORG_ADMIN, Role.PLANNER))]
MAX_UPLOAD = 2 * 1024 * 1024


class ProfileIn(BaseModel):
    model_config = ConfigDict(extra='forbid')
    name: str = Field(min_length=1, max_length=200)

    @field_validator('name')
    @classmethod
    def trim(cls, value: str) -> str:
        if not value.strip():
            raise ValueError('Vul je naam in.')
        return value.strip()


async def locked_user(db, principal):
    user = (await db.execute(select(User).where(User.id == principal.user_id)
        .with_for_update().execution_options(populate_existing=True))).scalar_one()
    if not user.is_active:
        raise DomainError(401, 'session_expired', 'Log opnieuw in.')
    return user


@router.patch('/profile', status_code=204)
async def update_profile(body: ProfileIn, principal: WebUser, request: Request, db: DbSession):
    user = await locked_user(db, principal)
    user.name = body.name
    user.updated_at = request.app.state.clock.now()
    await db.commit()


def normalize_avatar(data: bytes) -> bytes:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as original:
                if original.format not in {'PNG', 'JPEG', 'WEBP'} or original.width * original.height > 16_000_000:
                    raise ValueError('unsupported image')
                original.load()
                image = ImageOps.fit(ImageOps.exif_transpose(original).convert('RGB'), (256, 256))
                result = io.BytesIO()
                image.save(result, format='WEBP', quality=85)
                return result.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise DomainError(422, 'invalid_avatar', 'Kies een geldige JPG, PNG of WebP-foto van maximaal 16 megapixels.') from None


@router.put('/avatar', status_code=204)
async def upload_avatar(principal: WebUser, request: Request, db: DbSession):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > MAX_UPLOAD:
            raise DomainError(413, 'avatar_too_large', 'Kies een foto van maximaal 2 MB.')
    avatar = normalize_avatar(bytes(data))
    user = await locked_user(db, principal)
    user.avatar_data = avatar
    user.avatar_revision = str(uuid.uuid4())
    user.updated_at = request.app.state.clock.now()
    await db.commit()


@router.get('/avatar')
async def get_avatar(principal: WebUser, db: DbSession):
    data = (await db.execute(select(User.avatar_data).where(User.id == principal.user_id))).scalar_one_or_none()
    if not data:
        raise DomainError(404, 'avatar_missing', 'Geen profielfoto ingesteld.')
    return Response(data, media_type='image/webp', headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})


@router.delete('/avatar', status_code=204)
async def delete_avatar(principal: WebUser, request: Request, db: DbSession):
    user = await locked_user(db, principal)
    user.avatar_data = None
    user.avatar_revision = None
    user.updated_at = request.app.state.clock.now()
    await db.commit()
