from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Notification, SaleTransaction, User
from app.services.audit import record_event


def expire_pending_transactions(db: Session, *, user: User | None = None, now: datetime | None = None) -> int:
    """Mark unanswered sales unconfirmed after 48 hours and notify both parties."""
    now = now or datetime.now(timezone.utc)
    query = select(SaleTransaction).where(
        SaleTransaction.status == "pending",
        SaleTransaction.created_at <= now - timedelta(hours=48),
    ).with_for_update()
    if user is not None:
        if user.role == "farmer":
            query = query.where(SaleTransaction.farmer_id == user.id)
        elif user.role == "buyer":
            query = query.where(SaleTransaction.buyer_id == user.id)
        else:
            return 0

    expired = 0
    for transaction in db.scalars(query).all():
        transaction.status = "unconfirmed"
        record_event(
            db,
            entity_type="transaction",
            entity_id=transaction.id,
            actor_id=None,
            event_type="expired_unconfirmed",
            payload={"status": "unconfirmed", "reason": "No buyer response within 48 hours"},
        )
        db.add_all((
            Notification(
                user_id=transaction.farmer_id,
                transaction_id=transaction.id,
                title="Transaction unconfirmed",
                message=f"Sale {transaction.id} was not confirmed within 48 hours.",
            ),
            Notification(
                user_id=transaction.buyer_id,
                title="Transaction response overdue",
                message=f"Sale {transaction.id} is now marked unconfirmed.",
            ),
        ))
        expired += 1
    return expired
