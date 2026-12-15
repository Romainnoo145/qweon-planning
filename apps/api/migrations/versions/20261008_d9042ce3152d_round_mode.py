"""Persist routing mode and warnings; legacy proposals remain paired."""
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
from alembic import op

revision = 'd9042ce3152d'
down_revision = 'a8311bf2041c'
branch_labels = None
depends_on = None

def upgrade():
    op.add_column('proposals', sa.Column('round_mode', sa.String(24), nullable=False, server_default='paired'))
    op.add_column('proposals', sa.Column('warnings', postgresql.JSONB(), nullable=False, server_default='[]'))
    op.create_check_constraint(op.f('ck_proposals_round_mode'), 'proposals', "round_mode IN ('paired', 'single_depot_round')")

def downgrade():
    op.drop_constraint(op.f('ck_proposals_round_mode'), 'proposals', type_='check')
    op.drop_column('proposals', 'warnings')
    op.drop_column('proposals', 'round_mode')
