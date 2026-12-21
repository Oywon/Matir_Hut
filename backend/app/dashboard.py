"""Private dashboard data. The signed-in account determines every query."""
from datetime import date, datetime, time, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.models import FarmPurchase, InventoryLot, Notification, SaleTransaction, StockMovement, User
from app.radar.prices import local_date, market_day
from app.security import require_roles
from app.services.workflows import expire_pending_transactions

router = APIRouter(prefix="/dashboard")
farmer_only = require_roles("farmer")


class Purchase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    item: str = Field(min_length=1, max_length=80)
    seller: str = Field(min_length=1, max_length=120)
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)
    day: date


@router.post("/purchases", status_code=201)
def add_purchase(data: Purchase, db: Session = Depends(get_db), user: User = Depends(farmer_only)):
    if data.day > market_day():
        raise HTTPException(422, "A purchase must not be dated in the future")
    purchase = FarmPurchase(
        farmer_id=user.id, item=data.item, seller=data.seller, amount=data.amount,
        purchased_at=datetime.combine(data.day, time.min, tzinfo=timezone.utc),
    )
    db.add(purchase)
    db.commit()
    return {"id": purchase.id}


class Cost(BaseModel):
    cost: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


@router.put("/sales/{sale_id}/cost")
def set_cost(sale_id: str, data: Cost, db: Session = Depends(get_db), user: User = Depends(farmer_only)):
    sale = db.scalar(select(SaleTransaction).where(
        SaleTransaction.id == sale_id, SaleTransaction.farmer_id == user.id,
    ).with_for_update())
    if not sale:
        raise HTTPException(404, "Sale not found")
    sale.cost_per_kg = data.cost
    db.commit()
    return {"id": sale.id}


@router.get("")
def dashboard(response: Response, db: Session = Depends(get_db),
              user: User = Depends(require_roles("farmer", "buyer"))):
    response.headers["Cache-Control"] = "private, no-store"
    if expire_pending_transactions(db, user=user):
        db.commit()
    farmer = user.role == "farmer"
    owner = SaleTransaction.farmer_id if farmer else SaleTransaction.buyer_id
    other = SaleTransaction.buyer_id if farmer else SaleTransaction.farmer_id
    query = (select(SaleTransaction, User.name, InventoryLot)
             .join(User, User.id == other)
             .outerjoin(InventoryLot, InventoryLot.transaction_id == SaleTransaction.id)
             .where(owner == user.id).order_by(SaleTransaction.created_at.desc()))
    trades = []
    for sale, name, lot in db.execute(query):
        trades.append({
            "id": sale.id, "partner": name, "partnerId": sale.buyer_id if farmer else sale.farmer_id,
            "day": sale.sale_date.date(), "crop": sale.crop, "status": sale.status,
            "kg": str(sale.quantity_kg), "rate": str(sale.price_per_kg), "simulated": sale.simulated,
            "cost": str(sale.cost_per_kg) if farmer and sale.cost_per_kg is not None else None,
            "lot": lot.id if lot else None,
            "remaining": str(lot.remaining_quantity_kg) if not farmer and lot else None,
            "declared": bool(not farmer and lot and lot.purpose),
        })
    purchases, movements = [], []
    if farmer:
        purchases = [{"id": p.id, "day": p.purchased_at.date(), "seller": p.seller,
                      "item": p.item, "amount": str(p.amount)} for p in db.scalars(
            select(FarmPurchase).where(FarmPurchase.farmer_id == user.id))]
    else:
        movements = [{"id": m.id, "lot": m.lot_id, "day": local_date(m.created_at),
                      "kg": str(m.quantity_kg), "kind": m.movement_type,
                      "rate": str(m.resale_per_kg) if m.resale_per_kg is not None else None}
                     for m in db.scalars(select(StockMovement)
                         .join(InventoryLot, InventoryLot.id == StockMovement.lot_id)
                         .where(InventoryLot.buyer_id == user.id))]
    notices = [{"id": n.id, "trade": n.transaction_id, "read": n.read_at is not None}
               for n in db.scalars(select(Notification).where(
                   Notification.user_id == user.id, Notification.transaction_id.is_not(None)
               ).order_by(Notification.created_at.desc()))]
    return {"trades": trades, "purchases": purchases, "movements": movements, "notices": notices}
