"""add index on chunks.filing_id

Revision ID: c81d5e0f7a42
Revises: 43f43771c4d7
Create Date: 2026-12-22

"""
from typing import Sequence, Union

from alembic import op


revision: str = 'c81d5e0f7a42'
down_revision: Union[str, Sequence[str], None] = '43f43771c4d7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index('ix_chunks_filing_id', 'chunks', ['filing_id'], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_index('ix_chunks_filing_id', table_name='chunks', if_exists=True)
