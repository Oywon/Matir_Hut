"""community submissions and review

Revision ID: a4066dd84f3c
Revises: 97ad13ea281b
Create Date: 2026-12-21 09:39:37.663078
"""

import sqlalchemy as sa
from alembic import op

revision = "a4066dd84f3c"
down_revision = "97ad13ea281b"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "community_entries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("author", sa.String(length=36), nullable=False),
        sa.Column("post", sa.String(length=36), nullable=True),
        sa.Column("parent", sa.String(length=36), nullable=True),
        sa.Column("title", sa.String(length=140), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=24), nullable=False),
        sa.Column("district", sa.String(length=60), nullable=True),
        sa.Column("chip", sa.JSON(), nullable=True),
        sa.Column("state", sa.String(length=24), nullable=False),
        sa.Column("reason", sa.String(length=80), nullable=False),
        sa.Column("appealed", sa.Boolean(), nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["author"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["post"],
            ["community_entries.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_community_entries_author"), "community_entries", ["author"], unique=False)
    op.create_index(op.f("ix_community_entries_created"), "community_entries", ["created"], unique=False)
    op.create_index(op.f("ix_community_entries_post"), "community_entries", ["post"], unique=False)
    op.create_index(op.f("ix_community_entries_state"), "community_entries", ["state"], unique=False)
    op.create_table(
        "community_actions",
        sa.Column("entry", sa.String(length=36), nullable=False),
        sa.Column("actor", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=20), nullable=False),
        sa.Column("reason", sa.String(length=40), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["actor"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["entry"],
            ["community_entries.id"],
        ),
        sa.PrimaryKeyConstraint("entry", "actor", "kind"),
    )
    op.create_table(
        "community_photos",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("owner", sa.String(length=36), nullable=False),
        sa.Column("post", sa.String(length=36), nullable=True),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column("thumb", sa.LargeBinary(), nullable=False),
        sa.Column("created", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["owner"],
            ["users.id"],
        ),
        sa.ForeignKeyConstraint(
            ["post"],
            ["community_entries.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_community_photos_owner"), "community_photos", ["owner"], unique=False)
    op.create_index(op.f("ix_community_photos_post"), "community_photos", ["post"], unique=False)


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM community_entries LIMIT 1")).first():
        raise RuntimeError("Refusing to drop community content")
    op.drop_index(op.f("ix_community_photos_post"), table_name="community_photos")
    op.drop_index(op.f("ix_community_photos_owner"), table_name="community_photos")
    op.drop_table("community_photos")
    op.drop_table("community_actions")
    op.drop_index(op.f("ix_community_entries_state"), table_name="community_entries")
    op.drop_index(op.f("ix_community_entries_post"), table_name="community_entries")
    op.drop_index(op.f("ix_community_entries_created"), table_name="community_entries")
    op.drop_index(op.f("ix_community_entries_author"), table_name="community_entries")
    op.drop_table("community_entries")
