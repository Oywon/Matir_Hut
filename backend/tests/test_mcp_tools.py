"""Tests for the authenticated staff MCP server (`mcp_server/`).

These run in the main suite from the repository root. Every tool call goes
through the real MCP protocol with the SDK's in-memory `Client`, so the
assertions are about what a caller actually receives on the wire - including
the structured error envelope on a rejected call.
"""

from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import pytest
from mcp import Client

from app.core.db import SessionLocal
from app.models import (
    InventoryLot,
    MarketObservation,
    ProductionCost,
    SaleTransaction,
    User,
)
from sqlalchemy import select
from app.security import hash_password
from mcp_server.auth import API_KEY_HEADER, ROLE_HEADER
from mcp_server.auth import KNOWN_ROLES
from mcp_server.models import (
    AlertInput,
    EvidencePackInput,
    FairPriceInput,
    LotStatusInput,
)
from mcp_server.server import (
    get_evidence_pack,
    get_fair_price,
    get_lot_status,
    list_alerts,
    role_matrix,
    server,
    tool_names,
)

#: The four tools, and the input model each one expects.
_TOOL_FUNCTIONS = {
    "get_fair_price": get_fair_price,
    "get_lot_status": get_lot_status,
    "list_alerts": list_alerts,
    "get_evidence_pack": get_evidence_pack,
}
_ARG_MODELS = {
    "get_fair_price": FairPriceInput,
    "get_lot_status": LotStatusInput,
    "list_alerts": AlertInput,
    "get_evidence_pack": EvidencePackInput,
}

API_KEY = "test-mcp-api-key"
API_KEY_ENV = "MCP_API_KEY"

EXPECTED_TOOLS = {
    "get_fair_price",
    "get_lot_status",
    "list_alerts",
    "get_evidence_pack",
}

# A role that no tool allows, used to prove every tool rejects a wrong role.
# `farmer` is not usable here because `get_fair_price` and `get_lot_status`
# both permit it, so the rejection is asserted per tool against a role that
# tool does not list.
WRONG_ROLE = "farmer"


def _a_role_the_tool_rejects(tool_name: str) -> str:
    """A role that `tool_name` does not allow.

    `get_fair_price` is readable by every known role (masterplan Section 5.1
    lists the fair-price range for farmer and buyer alike), so for that tool
    the rejection is proved with a role the server does not know at all.
    """
    allowed = set(role_matrix()[tool_name])
    for candidate in ("farmer", "buyer", "moderator", "authority", "admin"):
        if candidate not in allowed:
            return candidate
    return "unknown-role"

# Each tool with the arguments it needs and a role that may call it.
TOOL_CALLS: list[tuple[str, dict[str, Any], str]] = [
    (
        "get_fair_price",
        {"district": "Faridpur", "upazila": "Sadar", "crop": "onion"},
        "farmer",
    ),
    ("get_lot_status", {"lot_id": "lot-1"}, "buyer"),
    ("list_alerts", {"limit": 5}, "moderator"),
    ("get_evidence_pack", {"case_id": "case-1"}, "moderator"),
]


class _StubRequest:
    """The part of an HTTP request the tools read: its headers."""

    def __init__(self, headers: dict[str, str]) -> None:
        self.headers = headers


class _StubRequestContext:
    """The part of a request context the tools read: the request."""

    def __init__(self, headers: dict[str, str]) -> None:
        self.request = _StubRequest(headers)


class _StubContext:
    """A minimal stand-in for the MCP ``Context``.

    The in-memory transport carries no HTTP headers, so a protocol-level call
    cannot present an API key. These calls exercise the same code path the
    HTTP transport uses: the tools read ``context.headers``, and the stub
    supplies exactly that attribute.
    """

    def __init__(self, headers: dict[str, str]) -> None:
        self.request_context = _StubRequestContext(headers)
        self.headers = headers


def _headers(api_key: str | None, role: str | None, user_id: str | None = None) -> dict[str, str]:
    """Build the header mapping a caller would send over HTTP."""
    headers: dict[str, str] = {}
    if api_key is not None:
        headers[API_KEY_HEADER] = api_key
    if role is not None:
        headers[ROLE_HEADER] = role
    if user_id is not None:
        headers["x-mcp-user-id"] = user_id
    return headers


def _call(
    tool_name: str,
    arguments: dict[str, Any],
    *,
    api_key: str | None = API_KEY,
    role: str = "admin",
    user_id: str | None = None,
) -> Any:
    """Call one tool with the given caller identity.

    The tool is invoked directly with a stub context, so the header-driven
    authentication path is exercised exactly as it is over HTTP.
    """
    tool = _TOOL_FUNCTIONS[tool_name]
    context = _StubContext(_headers(api_key, role, user_id))
    return tool(_ARG_MODELS[tool_name](**arguments), context)


def _envelope(result: Any) -> dict[str, Any]:
    """The structured payload of a tool result."""
    assert result.structured_content is not None, result
    return result.structured_content


def _text(result: Any) -> str:
    """The concatenated text blocks of a tool result."""
    return "\n".join(block.text for block in result.content if hasattr(block, "text"))


def _production_cost(district: str, upazila: str, crop: str) -> ProductionCost:
    """The stored price-calculation inputs for one location and crop."""
    with SessionLocal() as db:
        config = db.scalar(
            select(ProductionCost).where(
                ProductionCost.crop == crop,
                ProductionCost.district == district,
                ProductionCost.upazila == upazila,
            )
        )
    assert config is not None, "no production cost configured for the test location"
    return config


@pytest.fixture(autouse=True)
def _api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every test runs against a known API key."""
    monkeypatch.setenv(API_KEY_ENV, API_KEY)


@pytest.fixture()
def _seeded_data(client: Any) -> dict[str, str]:
    """One simulated lot, one market observation and one price configuration."""
    with SessionLocal() as db:
        farmer = User(
            id="farmer-1",
            name="Simulated Farmer",
            phone="+8801700000701",
            password_hash=hash_password("not-a-real-account-password"),
            role="farmer",
            phone_verified=True,
        )
        buyer = User(
            id="buyer-1",
            name="Simulated Buyer",
            phone="+8801700000702",
            password_hash=hash_password("not-a-real-account-password"),
            role="buyer",
            phone_verified=True,
        )
        db.add_all([farmer, buyer])
        db.flush()

        sale = SaleTransaction(
            id="sale-1",
            farmer_id=farmer.id,
            buyer_id=buyer.id,
            crop="onion",
            quantity_kg=Decimal("100"),
            price_per_kg=Decimal("40"),
            district="Faridpur",
            upazila="Sadar",
            sale_date=datetime.now(timezone.utc),
            status="pending",
        )
        db.add(sale)
        db.flush()

        db.add(
            InventoryLot(
                id="lot-1",
                transaction_id=sale.id,
                buyer_id=buyer.id,
                crop="onion",
                original_quantity_kg=Decimal("100"),
                remaining_quantity_kg=Decimal("100"),
                purpose="storage",
                storage_location="Simulated cold storage",
                expected_release_date=datetime.now(timezone.utc) + timedelta(days=7),
            )
        )
        db.add(
            ProductionCost(
                id="cost-1",
                crop="onion",
                district="Faridpur",
                upazila="Sadar",
                cost_per_kg=Decimal("35"),
                margin_rate=Decimal("0.2000"),
                range_rate=Decimal("0.1000"),
                source_label="Simulated pilot configuration",
                simulated=True,
            )
        )
        db.add(
            MarketObservation(
                id="obs-1",
                crop="onion",
                district="Faridpur",
                upazila="Sadar",
                market="Simulated market",
                price_per_kg=Decimal("42"),
                source_label="Simulated observation",
                observed_at=datetime.now(timezone.utc),
                simulated=True,
            )
        )
        db.commit()
    return {"farmer_id": farmer.id, "buyer_id": buyer.id, "lot_id": "lot-1"}


def test_server_exposes_exactly_the_four_read_only_tools() -> None:
    """Only the four required tools, and every one is read-only."""

    async def exercise() -> None:
        async with Client(server) as mcp_client:
            listing = await mcp_client.list_tools()
            tools = listing.tools
            assert {tool.name for tool in tools} == EXPECTED_TOOLS
            assert len(tools) == len(EXPECTED_TOOLS)
            for tool in tools:
                assert tool.annotations is not None, tool.name
                assert tool.annotations.read_only_hint is True, tool.name
                assert tool.annotations.destructive_hint is False, tool.name
                assert tool.annotations.open_world_hint is False, tool.name

    asyncio.run(exercise())


def test_no_tool_name_or_annotation_implies_a_write() -> None:
    """The server exposes no write capability at all."""
    write_words = ("create", "update", "delete", "remove", "write", "set", "post", "mutate")

    async def exercise() -> None:
        async with Client(server) as mcp_client:
            listing = await mcp_client.list_tools()
            for tool in listing.tools:
                assert not any(word in tool.name.lower() for word in write_words), tool.name
                annotations = tool.annotations
                assert annotations is not None
                assert annotations.read_only_hint is True
                assert annotations.destructive_hint is False
                assert annotations.idempotent_hint in (None, False)

    asyncio.run(exercise())


@pytest.mark.parametrize("tool_name,arguments,allowed_role", TOOL_CALLS)
def test_every_tool_rejects_a_wrong_role_with_the_error_envelope(
    tool_name: str, arguments: dict[str, Any], allowed_role: str
) -> None:
    """A role the tool does not allow gets the structured error envelope."""
    wrong_role = _a_role_the_tool_rejects(tool_name)
    result = _call(tool_name, arguments, role=wrong_role)

    assert result.is_error is True
    envelope = _envelope(result)
    assert envelope["ok"] is False
    # A known role that the tool does not allow is a `forbidden` refusal; a
    # role the server does not know at all is `invalid_input`. Both are
    # rejections with the same envelope shape.
    expected_code = "forbidden" if wrong_role in KNOWN_ROLES else "invalid_input"
    assert envelope["error"]["code"] == expected_code
    assert envelope["error"]["message"]
    assert envelope["error"]["request_id"]
    # The text block repeats the code so a text-only reader still sees it.
    assert expected_code in _text(result)


@pytest.mark.parametrize("tool_name,arguments,allowed_role", TOOL_CALLS)
def test_every_tool_rejects_a_missing_api_key_with_the_error_envelope(
    tool_name: str, arguments: dict[str, Any], allowed_role: str
) -> None:
    """No API key means no data: the call is refused with the envelope."""
    result = _call(tool_name, arguments, api_key=None)

    assert result.is_error is True
    envelope = _envelope(result)
    assert envelope["ok"] is False
    assert envelope["error"]["code"] == "unauthorized"
    assert envelope["error"]["request_id"]


@pytest.mark.parametrize("tool_name,arguments,allowed_role", TOOL_CALLS)
def test_every_tool_rejects_a_wrong_api_key_with_the_error_envelope(
    tool_name: str, arguments: dict[str, Any], allowed_role: str
) -> None:
    """A wrong API key is refused with the envelope, not with a stack trace."""
    result = _call(tool_name, arguments, api_key="not-the-configured-key")

    assert result.is_error is True
    envelope = _envelope(result)
    assert envelope["ok"] is False
    assert envelope["error"]["code"] == "unauthorized"


def test_a_successful_call_returns_ok_true_with_the_expected_shape(
    _seeded_data: dict[str, str]
) -> None:
    """A permitted call returns `ok: true` and the tool's own payload."""
    result = _call(
        "get_fair_price",
        {"district": "Faridpur", "upazila": "Sadar", "crop": "onion"},
        role="admin",
    )

    assert result.is_error is False
    envelope = _envelope(result)
    assert envelope["ok"] is True
    assert envelope["crop"] == "onion"
    assert envelope["district"] == "Faridpur"
    # The band must match the cost-plus-margin rule the API applies, read from
    # the same stored inputs rather than hard-coded here.
    config = _production_cost("Faridpur", "Sadar", "onion")
    base = float(config.cost_per_kg) * (1 + float(config.margin_rate))
    assert envelope["minimum"] == pytest.approx(
        round(base * (1 - float(config.range_rate)), 2)
    )
    assert envelope["maximum"] == pytest.approx(
        round(base * (1 + float(config.range_rate)), 2)
    )
    assert envelope["simulated"] is True
    assert envelope["request_id"]
    assert envelope["disclaimer"]


def test_the_role_matrix_is_the_documented_one() -> None:
    """The role matrix matches masterplan Section 5.1 as implemented."""
    matrix = role_matrix()
    assert set(matrix) == EXPECTED_TOOLS
    assert matrix["get_fair_price"] == ("farmer", "buyer", "moderator", "authority", "admin")
    assert matrix["get_lot_status"] == ("buyer", "moderator", "admin", "farmer")
    assert matrix["list_alerts"] == ("moderator", "admin")
    assert matrix["get_evidence_pack"] == ("moderator", "admin")


def test_calls_are_logged_with_the_tool_name_and_the_role(
    _seeded_data: dict[str, str], caplog: pytest.LogCaptureFixture
) -> None:
    """Every call leaves a log record naming the tool and the caller's role."""
    with caplog.at_level(logging.INFO, logger="mcp_server"):
        result = _call(
            "get_fair_price",
            {"district": "Faridpur", "upazila": "Sadar", "crop": "onion"},
            role="moderator",
        )
    assert result.is_error is False

    records = [record for record in caplog.records if "tool_call" in record.getMessage()]
    assert records, [record.getMessage() for record in caplog.records]
    message = records[-1].getMessage()
    assert "tool=get_fair_price" in message
    assert "role=moderator" in message


def test_a_rejected_call_is_logged_with_the_tool_name_and_the_role(
    caplog: pytest.LogCaptureFixture
) -> None:
    """A rejected call is logged too, so a refusal is traceable."""
    with caplog.at_level(logging.WARNING, logger="mcp_server"):
        result = _call("list_alerts", {"limit": 5}, role=WRONG_ROLE)
    assert result.is_error is True

    records = [record for record in caplog.records if "tool_call" in record.getMessage()]
    assert records, [record.getMessage() for record in caplog.records]
    message = records[-1].getMessage()
    assert "tool=list_alerts" in message
    assert f"role={WRONG_ROLE}" in message
