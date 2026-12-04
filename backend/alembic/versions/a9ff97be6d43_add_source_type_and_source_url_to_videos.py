"""add source_type and source_url to videos

Revision ID: a9ff97be6d43
Revises: 75842fa23686
Create Date: 2026-08-29 22:11:47.037624

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'a9ff97be6d43'
down_revision: Union[str, Sequence[str], None] = '75842fa23686'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "ALTER TABLE videos ALTER COLUMN source_type TYPE videosourcetype "
        "USING source_type::videosourcetype"
    )
def downgrade() -> None:
    op.execute(
        "ALTER TABLE videos ALTER COLUMN source_type TYPE VARCHAR "
        "USING source_type::text"
    )
