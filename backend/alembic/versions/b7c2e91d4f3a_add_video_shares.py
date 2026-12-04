"""add video shares

Revision ID: b7c2e91d4f3a
Revises: af5b6d4a9d94
Create Date: 2026-12-04 02:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = 'b7c2e91d4f3a'
down_revision: Union[str, Sequence[str], None] = 'af5b6d4a9d94'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('video_shares',
    sa.Column('id', postgresql.UUID(as_uuid=True), nullable=False),
    sa.Column('video_id', postgresql.UUID(as_uuid=True), nullable=False),
    sa.Column('shared_by_id', postgresql.UUID(as_uuid=True), nullable=False),
    sa.Column('recipient_id', postgresql.UUID(as_uuid=True), nullable=False),
    sa.Column('note', sa.String(length=500), nullable=True),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.Column('viewed_at', sa.DateTime(), nullable=True),
    sa.ForeignKeyConstraint(['recipient_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['shared_by_id'], ['users.id'], ),
    sa.ForeignKeyConstraint(['video_id'], ['videos.id'], ),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('video_id', 'recipient_id', name='uq_video_share_recipient')
    )
    op.create_index(op.f('ix_video_shares_recipient_id'), 'video_shares', ['recipient_id'], unique=False)
    op.create_index(op.f('ix_video_shares_shared_by_id'), 'video_shares', ['shared_by_id'], unique=False)
    op.create_index(op.f('ix_video_shares_video_id'), 'video_shares', ['video_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_video_shares_video_id'), table_name='video_shares')
    op.drop_index(op.f('ix_video_shares_shared_by_id'), table_name='video_shares')
    op.drop_index(op.f('ix_video_shares_recipient_id'), table_name='video_shares')
    op.drop_table('video_shares')
