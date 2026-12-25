"""Add search_history table and enable pg_trgm extension on Postgres.

Revision ID: 0004_search_history
Revises: 0003_group_orders
Create Date: 2026-12-25
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_search_history"
down_revision = "0003_group_orders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    op.create_table(
        "search_history",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(length=36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column("query", sa.String(length=160), nullable=False),
        sa.Column("type", sa.String(length=24), nullable=False, server_default="text"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_search_history_user_created", "search_history", ["user_id", "created_at"]
    )
    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_dishes_name_trgm "
            "ON dishes USING GIN (name gin_trgm_ops)"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_restaurants_name_trgm "
            "ON restaurants USING GIN (name gin_trgm_ops)"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_restaurants_name_trgm")
        op.execute("DROP INDEX IF EXISTS ix_dishes_name_trgm")
    op.drop_index("ix_search_history_user_created", table_name="search_history")
    op.drop_table("search_history")
