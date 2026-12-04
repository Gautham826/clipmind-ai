"""add token_version to users

Revision ID: 75842fa23686
Revises: ec91b239f99f
Create Date: 2026-08-27 00:00:01.000000

Also documents a change already applied by hand to the live database
(supports JWT-based "log out all devices" revocation). Added here so the
migration history matches reality going forward.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = '75842fa23686'
down_revision: Union[str, Sequence[str], None] = 'ec91b239f99f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'users',
        sa.Column('token_version', sa.Integer(), nullable=False, server_default='0'),
    )
    # Drop the server_default after backfilling existing rows — the app
    # always supplies a value going forward, matching the model's
    # `default=0` (Python-side default, not a DB-level server_default).
    op.alter_column('users', 'token_version', server_default=None)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('users', 'token_version')
