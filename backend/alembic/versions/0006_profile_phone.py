"""Add nullable phone column to profiles for masked delivery partner calls.

Revision ID: 0006_profile_phone
Revises: 0005_order_payment
Create Date: 2026-12-25 23:00:00
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_profile_phone"
down_revision = "0005_order_payment"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("profiles", sa.Column("phone", sa.String(length=24), nullable=True))


def downgrade() -> None:
    op.drop_column("profiles", "phone")
