"""Persist explicit demo scenarios and retry receipts; no demo data is auto-seeded."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = 'b742ca3096de'
down_revision = 'd9042ce3152d'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('demo_scenarios',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('organisation_id', sa.Uuid(), sa.ForeignKey('organisations.id', ondelete='RESTRICT'), nullable=False, index=True),
        sa.Column('version', sa.String(60), nullable=False),
        sa.Column('anchor_date', sa.Date(), nullable=False),
        sa.Column('revision', sa.Integer(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('organisation_id'),
    )
    op.create_table('demo_actions',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('organisation_id', sa.Uuid(), sa.ForeignKey('organisations.id', ondelete='RESTRICT'), nullable=False, index=True),
        sa.Column('idempotency_key', sa.Uuid(), nullable=False),
        sa.Column('trip_id', sa.Uuid(), sa.ForeignKey('trips.id', ondelete='CASCADE'), nullable=False),
        sa.Column('input_revision', sa.Integer(), nullable=False),
        sa.Column('response', postgresql.JSONB(), nullable=False),
        sa.Column('actor_id', sa.Uuid(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('organisation_id', 'idempotency_key'),
    )
    op.create_table('demo_mail',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('recipient', sa.String(254), nullable=False),
        sa.Column('subject', sa.String(255), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table('demo_mail')
    op.drop_table('demo_actions')
    op.drop_table('demo_scenarios')
