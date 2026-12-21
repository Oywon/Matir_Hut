"""Expand v1 identity storage without rewriting existing credentials or audit hashes."""
import sqlalchemy as sa
from alembic import op

revision = "97ad13ea281b"
down_revision = "78b4f0c963ea"
branch_labels = None
depends_on = None

fields = {
    "users": {
        "identity_cipher": sa.Text(), "identity_hash": sa.String(64),
        "pseudonym": sa.String(36), "handle": sa.String(24),
        "handle_changed_at": sa.DateTime(timezone=True), "district_id": sa.String(60),
        "language": sa.String(2), "show_district": sa.Boolean(), "show_role": sa.Boolean(),
        "verified_replies": sa.Boolean(), "avatar": sa.LargeBinary(),
        "buyer_status": sa.String(20), "first_reviewer": sa.String(36), "appealed": sa.Boolean(),
        "delete_after": sa.DateTime(timezone=True), "deleted_at": sa.DateTime(timezone=True),
    },
    "audit_events": {"actor_pseudonym": sa.String(36), "actor_role": sa.String(20)},
    "refresh_sessions": {"device": sa.String(32), "last_seen_at": sa.DateTime(timezone=True)},
}
indexes = ("identity_hash", "pseudonym", "handle", "delete_after")


def upgrade():
    for table, columns in fields.items():
        for name, kind in columns.items():
            op.add_column(table, sa.Column(name, kind, nullable=True))
    for name in indexes:
        op.create_index("ix_users_" + name, "users", [name], unique=name != "delete_after")


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM users WHERE identity_hash IS NOT NULL LIMIT 1")).first() or (
        op.get_bind().execute(sa.text("SELECT 1 FROM audit_events WHERE actor_pseudonym IS NOT NULL LIMIT 1")).first()
    ):
        raise RuntimeError("Refusing to discard encrypted identities or signed audit fields")
    for name in indexes:
        op.drop_index("ix_users_" + name, table_name="users")
    for table, columns in fields.items():
        for name in reversed(columns):
            op.drop_column(table, name)
