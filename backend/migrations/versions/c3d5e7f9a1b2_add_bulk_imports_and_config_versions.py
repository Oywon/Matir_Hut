"""Add persisted bulk import previews and versioned price/config inputs.

Revision ID: c3d5e7f9a1b2
Revises: b2c4d6e8f0a1
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "c3d5e7f9a1b2"
down_revision = ("b2c4d6e8f0a1", "6c9f4e2b8a15")
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("sales_transactions") as batch:
        batch.add_column(sa.Column("source", sa.String(length=20), nullable=False, server_default="app"))
        batch.add_column(sa.Column("idempotency_key_hash", sa.String(length=64), nullable=True))
        batch.create_unique_constraint(
            "uq_transaction_farmer_idempotency", ["farmer_id", "idempotency_key_hash"]
        )
    with op.batch_alter_table("production_costs") as batch:
        batch.add_column(sa.Column("version", sa.Integer(), nullable=False, server_default="1"))
    op.create_table(
        "bulk_import_previews",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("farmer_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("rows_json", sa.Text(), nullable=False),
        sa.Column("row_count", sa.Integer(), nullable=False),
        sa.Column("valid_count", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_bulk_import_previews_farmer_id", "bulk_import_previews", ["farmer_id"])
    op.create_index("ix_bulk_import_previews_expires_at", "bulk_import_previews", ["expires_at"])
    op.create_index("ix_bulk_preview_farmer_expiry", "bulk_import_previews", ["farmer_id", "expires_at"])
    op.create_table(
        "runtime_config_revisions",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("config_key", sa.String(length=80), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("value_json", sa.Text(), nullable=False),
        sa.Column("source_label", sa.String(length=240), nullable=False),
        sa.Column("placeholder", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("updated_by", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("config_key", "version", name="uq_runtime_config_key_version"),
    )
    op.create_index("ix_runtime_config_revisions_config_key", "runtime_config_revisions", ["config_key"])


def downgrade():
    op.drop_index("ix_runtime_config_revisions_config_key", table_name="runtime_config_revisions")
    op.drop_table("runtime_config_revisions")
    op.drop_index("ix_bulk_preview_farmer_expiry", table_name="bulk_import_previews")
    op.drop_index("ix_bulk_import_previews_expires_at", table_name="bulk_import_previews")
    op.drop_index("ix_bulk_import_previews_farmer_id", table_name="bulk_import_previews")
    op.drop_table("bulk_import_previews")
    with op.batch_alter_table("production_costs") as batch:
        batch.drop_column("version")
    with op.batch_alter_table("sales_transactions") as batch:
        batch.drop_constraint("uq_transaction_farmer_idempotency", type_="unique")
        batch.drop_column("idempotency_key_hash")
        batch.drop_column("source")
