"""Probe the outbox and optionally poll the existing signed webhook dispatcher."""
import argparse
from pathlib import Path
import signal
from threading import Event

from app.accounts import erase_due
from app.services.otp import dispatch
from app.services.notifications import dispatch_pending_notifications
from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.models import Outbox


def pending_count() -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(Outbox).where(Outbox.status == "pending"))


def watch(stop: Event, heartbeat: Path) -> None:
    while not stop.is_set():
        pending_count()
        with SessionLocal() as db:
            erase_due(db)
            for _ in range(10):
                if stop.is_set() or not dispatch(db):
                    break
                heartbeat.touch()
        dispatch_pending_notifications()
        heartbeat.touch()
        stop.wait(5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--watch", action="store_true")
    if parser.parse_args().watch:
        stop = Event()
        signal.signal(signal.SIGTERM, lambda *_: stop.set())
        watch(stop, Path("/tmp/heartbeat"))
    else:
        pending_count()
