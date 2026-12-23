"""Add group_orders and group_order_items tables for shared-link group ordering.

Revision ID: 0003_group_orders
Revises: 0002_conversations
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op

revision = "0003_group_orders"
down_revision = "0002_conversations"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "group_orders",
        sa.Column("code", sa.String(length=16), primary_key=True),
        sa.Column(
            "host_user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "restaurant_id",
            sa.String(length=16),
            sa.ForeignKey("restaurants.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("is_closed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "group_order_items",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "group_code",
            sa.String(length=16),
            sa.ForeignKey("group_orders.code", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("participant_name", sa.String(length=80), nullable=False),
        sa.Column(
            "dish_id",
            sa.String(length=16),
            sa.ForeignKey("dishes.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("group_order_items")
    op.drop_table("group_orders")
