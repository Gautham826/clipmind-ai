"""add summary_short to videos

Revision ID: ec91b239f99f
Revises: c48eed9feacf
Create Date: 2026-08-27 00:00:00.000000

This documents a change that was already applied to the live database by
hand (a manual ALTER TABLE, back when the app was still using
Base.metadata.create_all() instead of Alembic). It's added here purely so
the migration history matches reality and a fresh database created by
running this chain from scratch ends up with the same schema.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'ec91b239f99f'
down_revision: Union[str, Sequence[str], None] = 'c48eed9feacf'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('videos', sa.Column('summary_short', sa.Text(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('videos', 'summary_short')
