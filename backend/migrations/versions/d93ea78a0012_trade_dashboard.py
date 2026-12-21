"""Private production costs, farm input purchases and resale prices."""
import sqlalchemy as sa
from alembic import op

revision = "d93ea78a0012"
down_revision = "c3d5e7f9a1b2"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("sales_transactions", sa.Column("cost_per_kg", sa.Numeric(12, 2)))
    op.add_column("stock_movements", sa.Column("resale_per_kg", sa.Numeric(12, 2)))
    op.add_column("notifications", sa.Column("transaction_id", sa.String(36)))
    op.create_table(
        "farm_purchases",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("farmer_id", sa.String(36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("item", sa.String(80), nullable=False),
        sa.Column("seller", sa.String(120), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_farm_purchases_farmer_id", "farm_purchases", ["farmer_id"])


def downgrade():
    op.drop_table("farm_purchases")
    op.drop_column("notifications", "transaction_id")
    op.drop_column("stock_movements", "resale_per_kg")
    op.drop_column("sales_transactions", "cost_per_kg")
