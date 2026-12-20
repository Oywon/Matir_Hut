"""Only execute as a one-off job against a dedicated, bootstrapped database."""
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine

from app.core.db import normalize_database_url


def main() -> None:
    url = normalize_database_url(os.environ["DATABASE_URL_MIGRATE"])
    with create_engine(url).begin() as connection:
        if connection.exec_driver_sql("SELECT current_user").scalar_one() != "mh_owner":
            raise RuntimeError("Run migrations with mh_owner")
        connection.exec_driver_sql("SELECT pg_advisory_xact_lock(6800321)")
        config = Config("alembic.ini")
        config.attributes["connection"] = connection
        command.upgrade(config, "head")
        connection.exec_driver_sql(Path(__file__).with_name("grants.sql").read_text())


if __name__ == "__main__":
    main()
