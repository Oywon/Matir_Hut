"""Prove the four MCP tools respond over the real MCP protocol.

This is the automated equivalent of opening MCP Inspector and calling each
tool by hand. It drives the server through the SDK's in-memory ``Client``, so
the requests and responses go through the same protocol layer a remote caller
uses, and it prints what each tool actually returned.

Run it from the repository root:

    python -m mcp_server.scripts.smoke_test
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
BACKEND_ROOT = REPO_ROOT / "backend"
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Point at a throwaway SQLite file and create the schema, so the script proves
# the tools against real rows without touching a development database.
os.environ.setdefault(
    "DATABASE_URL",
    f"sqlite:///{(REPO_ROOT / 'mcp_smoke_test.db').as_posix()}",
)
os.environ.setdefault("SECRET_KEY", "smoke-test-key-not-for-production-1234567890")

from mcp import Client  # noqa: E402

from app.core.db import Base, SessionLocal, engine  # noqa: E402
from app.seed import seed  # noqa: E402
from mcp_server.server import server  # noqa: E402
from sqlalchemy import select  # noqa: E402


API_KEY = os.getenv("MCP_API_KEY", "local-smoke-test-key")
ROLE = os.getenv("MCP_DEFAULT_ROLE", "admin")


def _prepare_database() -> None:
    """Create the schema and load the simulated demonstration data."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    seed()


def _seeded_ids() -> tuple[str | None, str | None]:
    """The lot id and case id the seeded data actually created.

    The tools answer with `not_found` for an id that does not exist, so the
    smoke test asks the database for real ids rather than guessing them.
    """
    from app.models import InventoryLot, ModerationCase

    with SessionLocal() as db:
        lot = db.scalars(select(InventoryLot).limit(1)).first()
        case = db.scalars(select(ModerationCase).limit(1)).first()
    return (lot.id if lot else None, case.id if case else None)


def _create_lot_and_case() -> tuple[str, str]:
    """Create one simulated lot and one moderation case for the tools to read.

    The shared seeder only builds users and price data, so the smoke test adds
    the two records the lot and evidence tools need. Everything here is
    synthetic and labelled as such.
    """
    from datetime import datetime, timedelta, timezone
    from decimal import Decimal

    from app.models import (
        InventoryLot,
        ModerationCase,
        SaleTransaction,
        User,
    )

    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        farmer = db.scalars(select(User).where(User.role == "farmer").limit(1)).first()
        buyer = db.scalars(select(User).where(User.role == "buyer").limit(1)).first()
        moderator = db.scalars(
            select(User).where(User.role == "moderator").limit(1)
        ).first()
        if farmer is None or buyer is None or moderator is None:
            raise RuntimeError("the seeder did not create the roles this script needs")

        transaction = SaleTransaction(
            farmer_id=farmer.id,
            buyer_id=buyer.id,
            crop="onion",
            quantity_kg=Decimal("250"),
            price_per_kg=Decimal("40"),
            district="Faridpur",
            upazila="Faridpur Sadar",
            sale_date=now - timedelta(days=3),
            status="confirmed",
            notes="Simulated smoke-test sale.",
        )
        db.add(transaction)
        db.flush()

        lot = InventoryLot(
            transaction_id=transaction.id,
            buyer_id=buyer.id,
            crop="onion",
            original_quantity_kg=Decimal("250"),
            remaining_quantity_kg=Decimal("250"),
            purpose="storage",
            storage_location="Simulated cold storage",
            expected_release_date=now + timedelta(days=7),
        )
        db.add(lot)
        db.flush()

        case = ModerationCase(
            transaction_id=transaction.id,
            opened_by=moderator.id,
            title="Simulated screening case",
            summary="Simulated case created by the MCP smoke test.",
            source="dispute",
            status="open",
        )
        db.add(case)
        db.commit()
        return lot.id, case.id


async def _call(client: Client, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
    """Call one tool and summarise the result."""
    result = await client.call_tool(name, arguments)
    structured = result.structured_content
    text = "\n".join(block.text for block in result.content if hasattr(block, "text"))
    return {
        "tool": name,
        "is_error": result.is_error,
        "structured_content": structured,
        "text": text[:400],
    }


async def main() -> int:
    """Call every tool and print the result."""
    os.environ["MCP_API_KEY"] = API_KEY
    os.environ["MCP_DEFAULT_ROLE"] = ROLE
    _prepare_database()

    print("=" * 72)
    print("SwachchhoHat MCP smoke test")
    print("=" * 72)

    async with Client(server) as client:
        listing = await client.list_tools()
        print(f"\nTools registered: {len(listing.tools)}")
        for tool in listing.tools:
            read_only = bool(tool.annotations and tool.annotations.read_only_hint)
            print(f"  - {tool.name}: read_only={read_only}")

        print("\n--- calling each tool ---")
        # The SDK exposes a single Pydantic-model parameter under the key
        # `request`, so the wire format is {"request": {...}}.
        lot_id, case_id = _create_lot_and_case()
        calls = [
            ("get_fair_price", {
                "request": {
                    "district": "Faridpur",
                    "upazila": "Faridpur Sadar",
                    "crop": "onion",
                }
            }),
            ("get_lot_status", {"request": {"lot_id": lot_id}}),
            ("list_alerts", {"request": {"limit": 5}}),
            ("get_evidence_pack", {"request": {"case_id": case_id}}),
        ]
        for name, arguments in calls:
            outcome = await _call(client, name, arguments)
            print(f"\n### {name}")
            print(json.dumps(outcome, indent=2, ensure_ascii=False, default=str))

    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
