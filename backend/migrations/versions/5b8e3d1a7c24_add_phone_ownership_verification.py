"""Add production phone ownership verification."""

from alembic import op
import sqlalchemy as sa

revision = "5b8e3d1a7c24"
down_revision = "4a7d2c9e1f63"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing phone numbers were never verified; require confirmation before production login.
    op.add_column("users", sa.Column("phone_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.create_table(
        "phone_verification_challenges",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("phone_hash", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_phone_verification_challenges_phone_hash", "phone_verification_challenges", ["phone_hash"])
    op.create_index("ix_phone_verification_challenges_user_id", "phone_verification_challenges", ["user_id"])
    op.create_index("ix_phone_verification_challenges_expires_at", "phone_verification_challenges", ["expires_at"])
    op.create_index("ix_phone_verify_user_created", "phone_verification_challenges", ["user_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_phone_verify_user_created", table_name="phone_verification_challenges")
    op.drop_index("ix_phone_verification_challenges_expires_at", table_name="phone_verification_challenges")
    op.drop_index("ix_phone_verification_challenges_user_id", table_name="phone_verification_challenges")
    op.drop_index("ix_phone_verification_challenges_phone_hash", table_name="phone_verification_challenges")
    op.drop_table("phone_verification_challenges")
    op.drop_column("users", "phone_verified")
