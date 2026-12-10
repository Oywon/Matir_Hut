"""Reproducible, development-only onion market fixtures."""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
import random
import secrets

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AuditEvent, InventoryLot, ProductionCost, RuntimeConfigRevision, SaleTransaction, StockMovement, User
from app.radar.prices import PricePoint, beginning, persist_points, stable_id
from app.security import hash_password
from app.services.audit import record_event

SEED = 20261211
FIXTURE_LOGIN_PREFIX = "sim:"
LOCATIONS = (("Faridpur", "Faridpur Sadar"), ("Pabna", "Pabna Sadar"), ("Rajbari", "Rajbari Sadar"))
SOURCE = "Simulated onion pilot fixture"
# Unitless seasonal profile reflecting the broad rise after harvest in DAM/BARC Table 8.
SEASON = (100, 95, 82, 75, 81, 87, 94, 105, 109, 112, 119, 115)
MARKER = stable_id("synthetic-onion-pilot-v1")


@dataclass(frozen=True)
class SimulatedLot:
    index: int
    district: str
    upazila: str
    farmer: int
    buyer: int
    sale_day: date
    expected: date
    released: date | None
    quantity_kg: Decimal
    price_per_kg: Decimal
    purpose: str = "resale"


def generate(as_of: date) -> tuple[list[PricePoint], list[SimulatedLot]]:
    randomizer = random.Random(SEED)
    points = []
    lots = []
    for offset in range(729, -1, -1):
        day = as_of - timedelta(days=offset)
        for location, (district, upazila) in enumerate(LOCATIONS):
            base = Decimal(SEASON[day.month - 1] * (38 + location * 2 + int(offset < 365)) + randomizer.randint(-150, 150)) / 100
            farm = base
            if location == 1 and offset <= 4:
                farm = (base * Decimal("0.52")).quantize(Decimal("0.01"))
            for level, price in (("farm_gate", farm), ("wholesale", base + 5), ("retail", base + 10)):
                points.append(PricePoint(day, "onion", district, upazila, f"{district} simulated market",
                                         level, price - 1, price + 1, SOURCE, True))
            if offset % 2 == 0:
                sellers = randomizer.sample(range(20), 3 if day.month in (3, 4, 5) else 2)
                for farmer in sellers:
                    expected = day + timedelta(days=randomizer.randint(9, 18))
                    released = expected + timedelta(days=randomizer.randint(-3, 2))
                    lots.append(SimulatedLot(
                        len(lots), district, upazila, location * 20 + farmer, location * 4 + randomizer.randrange(4),
                        day, expected, released if released <= as_of else None,
                        Decimal(randomizer.randint(60, 850)), farm,
                    ))

    def plant(location, farmer, buyer, age, due, quantity, purpose="resale"):
        district, upazila = LOCATIONS[location]
        lots.append(SimulatedLot(len(lots), district, upazila, farmer, buyer, as_of - timedelta(days=age),
                                 as_of + timedelta(days=due), None, Decimal(quantity), Decimal("42"), purpose))

    # Both stock signals remain observable throughout the demo.
    plant(0, 0, 0, 105, -28, 3200, "storage")
    plant(2, 40, 8, 22, -12, 1300)
    return points, lots


def seed_market(db: Session, as_of: date, admin_id: str) -> dict | None:
    if settings.app_env != "development":
        raise RuntimeError("Synthetic demo seeding is allowed only when APP_ENV=development")
    if db.scalar(select(AuditEvent.id).where(
        AuditEvent.entity_type == "synthetic_seed", AuditEvent.entity_id == MARKER,
    )):
        return None
    points, lots = generate(as_of)
    # Reserved fixture identifiers have no callable phone number or known password.
    password_hash = hash_password(secrets.token_urlsafe(32))
    farmers = [stable_id("simulated-farmer", index) for index in range(60)]
    buyers = [stable_id("simulated-buyer", index) for index in range(12)]
    for role, ids in (("farmer", farmers), ("buyer", buyers)):
        db.add_all(User(id=user_id, role=role, name=f"Simulated {role} {index + 1:02d}",
                        phone=f"{FIXTURE_LOGIN_PREFIX}{role}:{index + 1:02d}", password_hash=password_hash)
                   for index, user_id in enumerate(ids))
    db.flush()
    existing = set(db.execute(select(ProductionCost.district, ProductionCost.upazila)
                              .where(ProductionCost.crop == "onion")).all())
    for index, (district, upazila) in enumerate(LOCATIONS):
        if (district, upazila) not in existing:
            db.add(ProductionCost(crop="onion", district=district, upazila=upazila, cost_per_kg=Decimal(28 + index),
                                  margin_rate=Decimal("0.15"), range_rate=Decimal("0.05"), source_label=SOURCE,
                                  updated_at=beginning(as_of), simulated=True))
    if db.scalar(select(RuntimeConfigRevision.id).where(RuntimeConfigRevision.config_key == "normal_storage_days").limit(1)) is None:
        revision_id = stable_id("simulated-storage-placeholder")
        description = "Simulated scenario setting. Awaiting a reviewed DAE/BARI reference."
        db.add(RuntimeConfigRevision(id=revision_id, config_key="normal_storage_days", version=1, value_json="30",
                                     source_label=description, placeholder=True, updated_by=admin_id))
        record_event(db, entity_type="runtime_config_revision", entity_id=revision_id, actor_id=admin_id,
                     event_type="admin_config_updated", payload={"key": "normal_storage_days", "version": 1,
                                                                  "value": 30, "source_label": description,
                                                                  "placeholder": True})
    observations = persist_points(db, points)
    for fixture in lots:
        transaction_id = stable_id("simulated-sale", fixture.index)
        lot_id = stable_id("simulated-lot", fixture.index)
        farmer_id, buyer_id = farmers[fixture.farmer], buyers[fixture.buyer]
        sold_at = beginning(fixture.sale_day)
        db.add(SaleTransaction(
            id=transaction_id, farmer_id=farmer_id, buyer_id=buyer_id, crop="onion", district=fixture.district,
            upazila=fixture.upazila, quantity_kg=fixture.quantity_kg, price_per_kg=fixture.price_per_kg,
            sale_date=sold_at, created_at=sold_at, status="confirmed", source="simulated", notes=SOURCE,
        ))
        db.flush()
        db.add(InventoryLot(
            id=lot_id, transaction_id=transaction_id, buyer_id=buyer_id, crop="onion", created_at=sold_at,
            original_quantity_kg=fixture.quantity_kg,
            remaining_quantity_kg=0 if fixture.released else fixture.quantity_kg,
            purpose=fixture.purpose, storage_location="Simulated storage facility",
            expected_release_date=beginning(fixture.expected),
        ))
        db.flush()
        for entity, identifier, actor, event, day in (
            ("transaction", transaction_id, farmer_id, "sale_recorded", fixture.sale_day),
            ("transaction", transaction_id, buyer_id, "buyer_confirmed", fixture.sale_day),
            ("lot", lot_id, buyer_id, "verified_lot_created", fixture.sale_day),
            ("lot", lot_id, buyer_id, "inventory_declared", fixture.sale_day),
        ):
            record_event(db, entity_type=entity, entity_id=identifier, actor_id=actor, event_type=event,
                         payload={"source": "simulated", "simulated": True, "fixture_date": day.isoformat()})
        if fixture.released:
            db.add(StockMovement(
                id=stable_id("simulated-release", fixture.index), lot_id=lot_id, actor_id=buyer_id,
                movement_type="release", quantity_kg=fixture.quantity_kg, note=SOURCE,
                created_at=beginning(fixture.released),
            ))
            record_event(db, entity_type="lot", entity_id=lot_id, actor_id=buyer_id, event_type="stock_released",
                         payload={"source": "simulated", "simulated": True,
                                  "fixture_date": fixture.released.isoformat(), "quantity_kg": str(fixture.quantity_kg)})
    result = {"farmers": len(farmers), "buyers": len(buyers), "lots": len(lots), "price_observations": observations}
    record_event(db, entity_type="synthetic_seed", entity_id=MARKER, actor_id=admin_id,
                 event_type="synthetic_market_seeded", payload={**result, "as_of": as_of.isoformat(), "seed": SEED})
    return result
