from datetime import datetime, timezone
from decimal import Decimal
import os
import secrets

from sqlalchemy import select

from app.core.db import Base, SessionLocal, engine
from app.core.config import settings
from app.models import MarketObservation, ProductionCost, User
from app.security import hash_password
from app.identity import lookup, protect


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
        users: dict[str, User] = {}
        newly_created: list[str] = []
        for name, phone, role in demo_accounts:
            user = lookup(db, phone)
            if user is None:
                user = User(name=name, phone=phone, role=role, password_hash=hash_password(demo_password))
                protect(user, phone)
                user.phone_verified = True
                if role == "buyer":
                    user.buyer_status = "approved"
                db.add(user)
                db.flush()
                newly_created.append(phone)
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

