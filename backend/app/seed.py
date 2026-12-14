from datetime import datetime, timezone
from decimal import Decimal
import os
import secrets

from sqlalchemy import select

from app.core.db import Base, SessionLocal, engine
from app.core.config import settings
from app.models import MarketObservation, ProductionCost, SaleTransaction, User
from app.security import hash_password

# The farmer-facing market band is derived from confirmed sales. Synthetic
# demo sales let a fresh setup show that band without waiting for real
# traffic, and they are labelled as simulated wherever they surface.
DEMO_SALE_PRICES = ("41", "43", "44", "46", "48", "50")


def _seed_demo_sales(db, buyer_id: str, farmer_ids: list[str]) -> None:
    """Add synthetic confirmed sales across several farmers.

    The privacy threshold requires five distinct farmers before a market
    band is published, so the demo data must span at least five farmers.
    """
    existing = db.scalar(
        select(SaleTransaction).where(SaleTransaction.district == "Faridpur")
    )
    if existing is not None:
        return
    now = datetime.now(timezone.utc)
    for index, farmer_id in enumerate(farmer_ids):
        db.add(SaleTransaction(
            farmer_id=farmer_id,
            buyer_id=buyer_id,
            crop="onion",
            quantity_kg=Decimal("120"),
            price_per_kg=Decimal(DEMO_SALE_PRICES[index % len(DEMO_SALE_PRICES)]),
            district="Faridpur",
            upazila="Faridpur Sadar",
            sale_date=now.date(),
            status="confirmed",
            created_at=now,
        ))


def seed() -> None:
    if settings.app_env != "development":
        raise RuntimeError("Synthetic demo seeding is allowed only when APP_ENV=development")
    demo_password = os.getenv("DEMO_PASSWORD") or secrets.token_urlsafe(18)
    if len(demo_password) < 10:
        raise ValueError("DEMO_PASSWORD must contain at least 10 characters")
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        demo_accounts = [
            ("Farmer Demo", "+8801700000001", "farmer"),
            ("Buyer Demo", "+8801700000002", "buyer"),
            ("Moderator Demo", "+8801700000003", "moderator"),
            ("Authority Demo", "+8801700000004", "authority"),
            ("Admin Demo", "+8801700000005", "admin"),
        ]
        # Additional farmers exist so the market band clears its five-farmer
        # privacy threshold on a fresh setup.
        demo_accounts += [
            (f"Farmer Demo {index}", f"+88017000001{index:02d}", "farmer")
            for index in range(1, 6)
        ]
        users: dict[str, User] = {}
        newly_created: list[str] = []
        farmer_ids: list[str] = []
        for name, phone, role in demo_accounts:
            user = db.scalar(select(User).where(User.phone == phone))
            if user is None:
                user = User(name=name, phone=phone, role=role, password_hash=hash_password(demo_password))
                db.add(user)
                db.flush()
                newly_created.append(phone)
            users[role] = user
            if role == "farmer":
                farmer_ids.append(user.id)

        config = db.scalar(
            select(ProductionCost).where(
                ProductionCost.crop == "onion",
                ProductionCost.district == "Faridpur",
                ProductionCost.upazila == "Faridpur Sadar",
            )
        )
        if config is None:
            db.add(
                ProductionCost(
                    crop="onion",
                    district="Faridpur",
                    upazila="Faridpur Sadar",
                    cost_per_kg=Decimal("35.00"),
                    margin_rate=Decimal("0.15"),
                    range_rate=Decimal("0.05"),
                    source_label="Simulated development example; not verified market or government data",
                    simulated=True,
                )
            )
            db.add_all(
                [
                    MarketObservation(
                        crop="onion",
                        district="Faridpur",
                        upazila="Faridpur Sadar",
                        market=market,
                        price_per_kg=Decimal(price),
                        source_label="Simulated development example",
                        simulated=True,
                        observed_at=datetime.now(timezone.utc),
                    )
                    for market, price in (("Faridpur Demo Market", "44.00"), ("Sadar Demo Market", "46.00"))
                ]
            )
        db.commit()
        _seed_demo_sales(db, users["buyer"].id, farmer_ids)
        db.commit()
    if newly_created:
        print("Development-only synthetic demo accounts created:")
        for phone in newly_created:
            print(f"  phone: {phone}")
        print(f"  password: {demo_password}")
        print("Do not reuse these credentials or run the seeder in production.")
    else:
        print("Synthetic demo accounts already exist; their credentials were not changed.")


if __name__ == "__main__":
    seed()

