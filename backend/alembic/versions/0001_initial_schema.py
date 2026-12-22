"""Initial Twiggy Genie schema with Postgres full-text search indexes.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-22
"""

from alembic import op

from app.db import Base
from app.models import tables as _models  # noqa: F401

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    Base.metadata.create_all(bind=bind)

    if bind.dialect.name == "postgresql":
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_dishes_name_fts "
            "ON dishes USING GIN (to_tsvector('english', name))"
        )
        op.execute(
            "CREATE INDEX IF NOT EXISTS ix_restaurants_name_cuisine_fts "
            "ON restaurants USING GIN (to_tsvector('english', name || ' ' || cuisine))"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP INDEX IF EXISTS ix_restaurants_name_cuisine_fts")
        op.execute("DROP INDEX IF EXISTS ix_dishes_name_fts")
    Base.metadata.drop_all(bind=bind)
