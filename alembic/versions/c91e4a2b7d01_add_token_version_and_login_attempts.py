"""add token_version and login_attempts

Revision ID: c91e4a2b7d01
Revises: 744b8f9df850
Create Date: 2026-12-22 22:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c91e4a2b7d01"
down_revision: Union[str, Sequence[str], None] = "744b8f9df850"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    member_columns = {col["name"] for col in inspector.get_columns("members")}
    if "token_version" not in member_columns:
        op.add_column(
            "members",
            sa.Column(
                "token_version",
                sa.Integer(),
                server_default=sa.text("0"),
                nullable=False,
            ),
        )

    existing_tables = set(inspector.get_table_names())
    if "login_attempts" not in existing_tables:
        op.create_table(
            "login_attempts",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("identifier", sa.String(length=255), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=False),
            sa.Column(
                "attempted_at",
                sa.DateTime(),
                server_default=sa.func.now(),
                nullable=False,
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            op.f("ix_login_attempts_identifier"),
            "login_attempts",
            ["identifier"],
            unique=False,
        )
        op.create_index(
            op.f("ix_login_attempts_ip_address"),
            "login_attempts",
            ["ip_address"],
            unique=False,
        )
        op.create_index(
            op.f("ix_login_attempts_attempted_at"),
            "login_attempts",
            ["attempted_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    existing_tables = set(inspector.get_table_names())
    if "login_attempts" in existing_tables:
        op.drop_index(op.f("ix_login_attempts_attempted_at"), table_name="login_attempts")
        op.drop_index(op.f("ix_login_attempts_ip_address"), table_name="login_attempts")
        op.drop_index(op.f("ix_login_attempts_identifier"), table_name="login_attempts")
        op.drop_table("login_attempts")

    member_columns = {col["name"] for col in inspector.get_columns("members")}
    if "token_version" in member_columns:
        with op.batch_alter_table("members") as batch_op:
            batch_op.drop_column("token_version")
