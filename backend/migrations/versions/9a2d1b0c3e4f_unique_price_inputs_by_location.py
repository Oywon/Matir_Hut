"""ensure one fair-price input record per crop and location"""

from alembic import op


revision = "9a2d1b0c3e4f"
down_revision = "e4e3d9611f3a"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("production_costs") as batch_op:
        batch_op.create_unique_constraint(
            "uq_production_cost_location_crop", ["crop", "district", "upazila"]
        )


def downgrade():
    with op.batch_alter_table("production_costs") as batch_op:
        batch_op.drop_constraint("uq_production_cost_location_crop", type_="unique")
