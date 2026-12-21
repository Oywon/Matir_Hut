"""Probe the outbox and optionally poll the existing signed webhook dispatcher."""

import argparse
import signal
from datetime import timedelta
from pathlib import Path
from threading import Event

from sqlalchemy import delete, func, select

from app.accounts import erase_due
from app.core.db import SessionLocal
from app.identity import now
from app.models import CommunityPhoto, Outbox
from app.services.notifications import dispatch_pending_notifications
from app.services.otp import dispatch


def pending_count() -> int:
    with SessionLocal() as db:
        return db.scalar(select(func.count()).select_from(Outbox).where(Outbox.status == "pending"))


def watch(stop: Event, heartbeat: Path) -> None:
    while not stop.is_set():
        pending_count()
        with SessionLocal() as db:
            db.execute(
                delete(CommunityPhoto).where(
                    CommunityPhoto.post.is_(None), CommunityPhoto.created < now() - timedelta(days=1)
                )
            )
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
