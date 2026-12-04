"""convert source_type back to enum

Revision ID: 56cccd481cba
Revises: a9ff97be6d43
Create Date: 2026-08-30 09:38:05.439991

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '56cccd481cba'
down_revision: Union[str, Sequence[str], None] = 'a9ff97be6d43'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        "ALTER TABLE videos ALTER COLUMN source_type TYPE videosourcetype "
        "USING source_type::videosourcetype"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.execute(
        "ALTER TABLE videos ALTER COLUMN source_type TYPE VARCHAR "
        "USING source_type::text"
    )
