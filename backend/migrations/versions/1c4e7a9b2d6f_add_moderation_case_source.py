"""record how a moderation case was referred"""

from alembic import op
import sqlalchemy as sa


revision = "1c4e7a9b2d6f"
down_revision = "9a2d1b0c3e4f"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "moderation_cases",
        sa.Column("source", sa.String(length=20), nullable=False, server_default="dispute"),
    )


def downgrade():
    op.drop_column("moderation_cases", "source")
