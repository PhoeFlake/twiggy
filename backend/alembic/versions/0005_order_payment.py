"""Add payment_mode, payment_method, and payment_status columns to orders.

Revision ID: 0005_order_payment
Revises: 0004_search_history
Create Date: 2026-12-25 12:35:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_order_payment"
down_revision = "0004_search_history"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column(
            "payment_mode",
            sa.String(length=24),
            nullable=False,
            server_default="pay_on_delivery",
        ),
    )
    op.add_column(
        "orders",
        sa.Column("payment_method", sa.String(length=64), nullable=True),
    )
    op.add_column(
        "orders",
        sa.Column(
            "payment_status",
            sa.String(length=24),
            nullable=False,
            server_default="pay_later",
        ),
    )


def downgrade() -> None:
    op.drop_column("orders", "payment_status")
    op.drop_column("orders", "payment_method")
    op.drop_column("orders", "payment_mode")
