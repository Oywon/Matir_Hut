"""Add staff enrollment fields."""

import sqlalchemy as sa
from alembic import op

revision = "b1173e80aa09"
down_revision = "a4066dd84f3c"
branch_labels = None
depends_on = None


def upgrade():
    for field, kind in (
        ("staff_totp", sa.Text()),
        ("staff_step", sa.Integer()),
        ("recovery_hashes", sa.JSON()),
    ):
        op.add_column("users", sa.Column(field, kind, nullable=True))


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM users WHERE staff_totp IS NOT NULL LIMIT 1")).first():
        raise RuntimeError("Refusing to remove enrolled staff factors")
    for name in ("staff_totp", "staff_step", "recovery_hashes"):
        op.drop_column("users", name)
