"""Add conversations table for multi-turn Genie agent state.

Revision ID: 0002_conversations
Revises: 0001_initial_schema
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op

revision = "0002_conversations"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "conversations",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("messages", sa.JSON(), nullable=False),
        sa.Column("pending_preview", sa.JSON(), nullable=True),
        sa.Column(
            "high_value_prompted",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("conversations")
