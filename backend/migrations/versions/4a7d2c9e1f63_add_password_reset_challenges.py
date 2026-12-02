"""Add expiring password recovery challenges."""

from alembic import op
import sqlalchemy as sa

revision = "4a7d2c9e1f63"
down_revision = "3f9a1d6c8b2e"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "password_reset_challenges",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("phone_hash", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_password_reset_challenges_phone_hash", "password_reset_challenges", ["phone_hash"])
    op.create_index("ix_password_reset_challenges_user_id", "password_reset_challenges", ["user_id"])
    op.create_index("ix_password_reset_challenges_expires_at", "password_reset_challenges", ["expires_at"])
    op.create_index("ix_password_reset_phone_created", "password_reset_challenges", ["phone_hash", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_password_reset_phone_created", table_name="password_reset_challenges")
    op.drop_index("ix_password_reset_challenges_expires_at", table_name="password_reset_challenges")
    op.drop_index("ix_password_reset_challenges_user_id", table_name="password_reset_challenges")
    op.drop_index("ix_password_reset_challenges_phone_hash", table_name="password_reset_challenges")
    op.drop_table("password_reset_challenges")
