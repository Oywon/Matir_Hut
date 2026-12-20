from sqlalchemy import select

from app.core.config import settings
from app.core.db import Base, SessionLocal
from app.core.errors import Problem


def reject_simulation(simulated: bool) -> None:
    if simulated and settings.app_env == "production":
        raise Problem(422, "SIMULATION_FORBIDDEN")


def check_production_data() -> None:
    if settings.app_env != "production":
        return
    with SessionLocal() as db:
        for table in Base.metadata.sorted_tables:
            for field in ("simulated", "synthetic"):
                if field in table.c:
                    query = select(table.c[field]).where(table.c[field].is_(True)).limit(1)
                    if db.scalar(query):
                        raise RuntimeError(f"Production blocked by simulated data in {table.name}")
