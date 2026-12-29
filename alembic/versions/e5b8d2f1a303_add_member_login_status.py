"""add member login status

Revision ID: e5b8d2f1a303
Revises: d4a7c1e9f202
Create Date: 2026-12-29 14:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5b8d2f1a303"
down_revision: Union[str, Sequence[str], None] = "d4a7c1e9f202"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    member_columns = {col["name"] for col in inspector.get_columns("members")}

    if "is_logged_in" not in member_columns:
        op.add_column(
            "members",
            sa.Column(
                "is_logged_in",
                sa.Boolean(),
                server_default=sa.false(),
                nullable=False,
            ),
        )
    if "session_expires_at" not in member_columns:
        op.add_column(
            "members",
            sa.Column(
                "session_expires_at",
                sa.DateTime(),
                nullable=True,
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    member_columns = {col["name"] for col in inspector.get_columns("members")}

    with op.batch_alter_table("members") as batch_op:
        if "session_expires_at" in member_columns:
            batch_op.drop_column("session_expires_at")
        if "is_logged_in" in member_columns:
            batch_op.drop_column("is_logged_in")
