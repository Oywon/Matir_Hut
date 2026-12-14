"""Add community discussion posts and comments.

Revision ID: a1b2c3d4e5f6
Revises: 6c9f4e2b8a15
Create Date: 2026-12-14 10:05:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "a1b2c3d4e5f6"
down_revision = "c3d5e7f9a1b2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "discussion_posts",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("author_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="general"),
        sa.Column("district", sa.String(length=80), nullable=True),
        sa.Column("upazila", sa.String(length=80), nullable=True),
        sa.Column("crop", sa.String(length=80), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("length(trim(title)) > 0", name="ck_discussion_post_title_present"),
    )
    op.create_index("ix_discussion_posts_author_id", "discussion_posts", ["author_id"])
    op.create_index("ix_discussion_posts_category", "discussion_posts", ["category"])
    op.create_index("ix_discussion_posts_district", "discussion_posts", ["district"])
    op.create_index("ix_discussion_post_created", "discussion_posts", ["created_at"])

    op.create_table(
        "discussion_comments",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("post_id", sa.String(length=36), sa.ForeignKey("discussion_posts.id"), nullable=False),
        sa.Column("author_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_discussion_comments_post_id", "discussion_comments", ["post_id"])
    op.create_index("ix_discussion_comments_author_id", "discussion_comments", ["author_id"])
    op.create_index("ix_discussion_comment_post_created", "discussion_comments", ["post_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_discussion_comment_post_created", table_name="discussion_comments")
    op.drop_index("ix_discussion_comments_author_id", table_name="discussion_comments")
    op.drop_index("ix_discussion_comments_post_id", table_name="discussion_comments")
    op.drop_table("discussion_comments")
    op.drop_index("ix_discussion_post_created", table_name="discussion_posts")
    op.drop_index("ix_discussion_posts_district", table_name="discussion_posts")
    op.drop_index("ix_discussion_posts_category", table_name="discussion_posts")
    op.drop_index("ix_discussion_posts_author_id", table_name="discussion_posts")
    op.drop_table("discussion_posts")
