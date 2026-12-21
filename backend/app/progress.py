"""Role-specific guidance and participant-safe event summaries."""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.identity import now, utc
from app.models import (
    AuditEvent,
    CommunityEntry,
    InventoryLot,
    ModerationCase,
    ProductionCost,
    SaleTransaction,
    User,
)
from app.security import current_user
from app.services.audit import verify_entity_chain
from app.services.band import band
from app.services.flags import get_flags

router = APIRouter()


def next_action(user, snapshot, at):
    def action(key, route="/app", urgency="normal", **params):
        return {"key": key, "route": route, "urgency": urgency, "params": params}

    if snapshot.get("expired"):
        return action("sign_in", "/login")
    if user.role == "farmer":
        pending = snapshot.get("pending")
        if pending and utc(pending.created_at) < at - timedelta(hours=24):
            return action("nudge_buyer", urgency="high", id=pending.id)
        if snapshot.get("below"):
            return action("review_price", "/market")
        if not snapshot.get("viewed"):
            return action("view_price", "/market")
        return action("record_sale")
    if user.role == "buyer":
        if user.buyer_status != "approved":
            return action("await_approval")
        if snapshot.get("pending"):
            return action("confirm_sale", urgency="high", id=snapshot["pending"].id)
        if snapshot.get("undeclared"):
            return action("declare_stock", id=snapshot["undeclared"].id)
        if snapshot.get("due"):
            return action("review_stock", id=snapshot["due"].id)
    if user.role in {"moderator", "admin"}:
        if snapshot.get("cases"):
            return action("review_cases", urgency="high", count=snapshot["cases"])
        if snapshot.get("approvals"):
            return action("review_approvals", count=snapshot["approvals"])
        if snapshot.get("posts"):
            return action("review_posts", "/community", count=snapshot["posts"])
    if user.role == "consumer":
        return action("view_district_prices", "/market")
    if user.role == "authority":
        return action("view_summary")
    return action("clear")


@router.get("/me/next-action")
def suggest(viewed: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    at = now()
    s = {"viewed": viewed}
    if user.role in {"farmer", "buyer"}:
        owner = SaleTransaction.farmer_id if user.role == "farmer" else SaleTransaction.buyer_id
        s["pending"] = db.scalar(
            select(SaleTransaction)
            .where(owner == user.id, SaleTransaction.status == "pending")
            .order_by(SaleTransaction.created_at, SaleTransaction.id)
            .limit(1)
        )
    if user.role == "farmer":
        pair = db.execute(
            select(SaleTransaction, ProductionCost)
            .join(
                ProductionCost,
                (SaleTransaction.crop == ProductionCost.crop)
                & (SaleTransaction.district == ProductionCost.district)
                & (SaleTransaction.upazila == ProductionCost.upazila),
            )
            .where(SaleTransaction.farmer_id == user.id, SaleTransaction.status == "confirmed")
            .order_by(SaleTransaction.created_at.desc())
            .limit(1)
        ).first()
        if pair:
            s["below"] = pair[0].price_per_kg < band(pair[1])[0]
    if user.role == "buyer" and user.buyer_status == "approved":
        q = select(InventoryLot).where(
            InventoryLot.buyer_id == user.id, InventoryLot.remaining_quantity_kg > 0
        )
        s["undeclared"] = db.scalar(
            q.where(InventoryLot.purpose.is_(None)).order_by(InventoryLot.created_at).limit(1)
        )
        s["due"] = db.scalar(
            q.where(InventoryLot.expected_release_date <= at)
            .order_by(InventoryLot.expected_release_date)
            .limit(1)
        )
    if user.role in {"moderator", "admin"}:
        s["cases"] = db.scalar(
            select(func.count()).select_from(ModerationCase).where(ModerationCase.status == "open")
        )
        s["approvals"] = db.scalar(
            select(func.count())
            .select_from(User)
            .where(
                User.role == "buyer",
                User.buyer_status == "pending",
                User.phone_verified.is_(True),
                User.deleted_at.is_(None),
            )
        )
        if get_flags(db)["COMMUNITY_ENABLED"]:
            s["posts"] = db.scalar(
                select(func.count())
                .select_from(CommunityEntry)
                .where(CommunityEntry.state.in_(["held", "appealed"]))
            )
    return next_action(user, s, at)


@router.get("/transactions/{tid}/progress")
def progress(tid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    sale = db.get(SaleTransaction, tid)
    if not sale or (
        user.id not in (sale.farmer_id, sale.buyer_id) and user.role not in {"moderator", "admin"}
    ):
        raise HTTPException(404)
    lot = db.scalar(select(InventoryLot).where(InventoryLot.transaction_id == tid))
    steps = {}

    def collect(kind, key, allowed):
        rows = db.scalars(
            select(AuditEvent)
            .where(AuditEvent.entity_type == kind, AuditEvent.entity_id == key)
            .order_by(AuditEvent.occurred_at)
        )
        for event in rows:
            if event.event_type in allowed:
                steps[event.event_type] = {"role": event.actor_role, "at": event.occurred_at}
        return verify_entity_chain(db, kind, key)

    valid = collect("transaction", tid, {"submitted", "buyer_confirmed", "buyer_disputed"})
    if lot:
        valid = collect("lot", lot.id, {"inventory_declared", "stock_release"}) and valid
    required = {"submitted"}
    if sale.status == "confirmed":
        required.add("buyer_confirmed")
        valid = valid and lot is not None
    if sale.status == "disputed":
        required.add("buyer_disputed")
    if lot and lot.purpose:
        required.add("inventory_declared")
    return {
        "steps": steps,
        "verified": valid and required.issubset(steps),
        "status": sale.status,
        "remaining": lot.remaining_quantity_kg if lot else None,
    }
