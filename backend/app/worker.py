"""WP-0 outbox probe. No deliveries or changes to queue state."""
from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models import Outbox


def pending_count() -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(Outbox).where(Outbox.status == "pending"))


if __name__ == "__main__":
    pending_count()
