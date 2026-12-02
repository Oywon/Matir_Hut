"""add metadata for private object-stored case evidence"""

from alembic import op
import sqlalchemy as sa


revision = "3f9a1d6c8b2e"
down_revision = "1c4e7a9b2d6f"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "case_evidence_files",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("evidence_id", sa.String(length=36), nullable=False),
        sa.Column("object_key", sa.String(length=512), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["evidence_id"], ["case_evidence.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("evidence_id"),
        sa.UniqueConstraint("object_key"),
    )
    op.create_index("ix_case_evidence_file_evidence", "case_evidence_files", ["evidence_id"])


def downgrade():
    op.drop_index("ix_case_evidence_file_evidence", table_name="case_evidence_files")
    op.drop_table("case_evidence_files")
