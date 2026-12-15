"""Durable user profile avatar, normalized to a small WebP."""
from alembic import op
import sqlalchemy as sa

revision = 'c583ea4067bf'
down_revision = 'b742ca3096de'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('avatar_data', sa.LargeBinary(), nullable=True))
    op.add_column('users', sa.Column('avatar_revision', sa.String(36), nullable=True))


def downgrade():
    op.drop_column('users', 'avatar_revision')
    op.drop_column('users', 'avatar_data')
