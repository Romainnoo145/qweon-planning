"""Land bij opdrachtadressen en vaste adressen; bestaande adressen blijven NL."""
import sqlalchemy as sa
from alembic import op

revision = 'a8311bf2041c'
down_revision = '9a2c4e6f8b10'
branch_labels = None
depends_on = None


def upgrade():
    for table in ('order_stops', 'places'):
        op.add_column(table, sa.Column('country_code', sa.String(2), nullable=False, server_default='NL'))
        op.create_check_constraint(op.f(f'ck_{table}_country_code'), table, "country_code IN ('NL', 'BE')")


def downgrade():
    for table in ('order_stops', 'places'):
        op.drop_constraint(op.f(f'ck_{table}_country_code'), table, type_='check')
        op.drop_column(table, 'country_code')
