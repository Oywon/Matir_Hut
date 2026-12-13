from datetime import datetime, timezone
from decimal import Decimal
import os
import secrets

from sqlalchemy import select

from app.core.db import Base, SessionLocal, engine
from app.core.config import settings
from app.demo_config import DEMO_ACCOUNTS, is_demo_account
from app.models import MarketObservation, ProductionCost, User
from app.radar.config import lock_job
from app.radar.engine import recompute
from app.radar.prices import market_day
from app.radar.synthetic import seed_market
from app.security import hash_password


def seed() -> None:
    if settings.app_env != "development":
        raise RuntimeError("Synthetic demo seeding is allowed only when APP_ENV=development")
    if not settings.demo_enabled:
        raise RuntimeError("Set DEMO_MODE=true to create synthetic demo accounts and market records")
    demo_password = os.getenv("DEMO_PASSWORD") or secrets.token_urlsafe(18)
    if len(demo_password) < 10:
        raise ValueError("DEMO_PASSWORD must contain at least 10 characters")
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        lock_job(db)
        users: dict[str, User] = {}
        newly_created: list[str] = []
        for role, phone in DEMO_ACCOUNTS.items():
            name = f"{role.title()} Demo"
            user = db.scalar(select(User).where(User.phone == phone))
            if user is None:
                user = User(name=name, phone=phone, role=role, password_hash=hash_password(demo_password))
                db.add(user)
                db.flush()
                newly_created.append(phone)
            elif not is_demo_account(user):
                raise RuntimeError("A demo phone number belongs to a different account. Use a dedicated demo database.")
            users[role] = user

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
        db.flush()
        day = market_day()
        market = seed_market(db, day, users["admin"].id)
        if market:
            recompute(db, day)
        db.commit()
    if market:
        print(f"Simulated onion pilot loaded: {market}")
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

