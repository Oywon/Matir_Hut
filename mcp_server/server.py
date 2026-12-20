"""The authenticated SwachchhoHat MCP server: one server, four read-only tools.

Tools exposed (masterplan Section 7.3):

| Tool               | Purpose                                             | Allowed roles                                  |
|--------------------|-----------------------------------------------------|------------------------------------------------|
| ``get_fair_price`` | cost-plus-margin guidance band for a crop/location  | farmer, buyer, moderator, authority, admin     |
| ``get_lot_status`` | read-only view of an inventory lot                  | buyer, moderator, admin (farmer: own lots only) |
| ``list_alerts``    | screening flags for the moderator queue             | moderator, admin                                |
| ``get_evidence_pack`` | review bundle with source evidence and audit chain | moderator, admin                                |

There are no write tools: nothing on this server creates, edits or deletes a
record. Every call is authenticated (API key), role-checked and logged.
"""

from __future__ import annotations

import functools
import hashlib
import json
import logging
from collections.abc import Callable
from datetime import datetime
from decimal import Decimal
from typing import Any

from mcp.server import MCPServer
from mcp.server.mcpserver import Context
from mcp.types import CallToolResult, TextContent, ToolAnnotations
from pydantic import BaseModel
from sqlalchemy import select

from app.api import (
    radar_flags,
)
from app.core.db import SessionLocal
from app.core.config import settings
from app.models import (
    CaseAppeal,
    CaseEvidence,
    CaseEvidenceFile,
    InventoryLot,
    MarketObservation,
    ModerationCase,
    ProductionCost,
    SaleTransaction,
)
from app.services.audit import verify_entity_chain

from mcp_server.auth import CallerIdentity, authenticate, new_request_id, require_role
from mcp_server.errors import McpToolError
from mcp_server.models import (
    AlertInput,
    AlertItem,
    AlertListOutput,
    EvidencePackInput,
    EvidencePackOutput,
    FairPriceInput,
    FairPriceOutput,
    LotStatusInput,
    LotStatusOutput,
    MarketObservationModel,
)

logger = logging.getLogger("mcp_server")

_READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, openWorldHint=False)

# Role matrix (masterplan Section 5.1). `list_alerts` is moderator + admin only:
# Section 5.1 lets an authority read *aggregated* indicators, and this tool
# returns per-entity flags, so the authority role is deliberately excluded.
FAIR_PRICE_ROLES = ("farmer", "buyer", "moderator", "authority", "admin")
LOT_STATUS_ROLES = ("buyer", "moderator", "admin")
LOT_STATUS_FARMER_ROLES = ("farmer",)
ALERT_ROLES = ("moderator", "admin")
EVIDENCE_PACK_ROLES = ("moderator", "admin")

_DISCLAIMER = (
    "Read-only guidance for review support. Screening flags are unusual patterns that "
    "need human review; they are not findings and not an accusation."
)

server = MCPServer(
    f"{settings.brand_name_en} staff tools",
    description=(
        f"Authenticated, read-only tools for {settings.brand_name_en} staff: price guidance, lot "
        "status, screening alerts and moderation evidence packs."
    ),
    instructions=(
        "Every tool is read-only and every result is labeled. Screening flags say "
        "'unusual pattern, please review' and never accuse anyone. A wrong role or a "
        "missing API key is rejected with a structured error."
    ),
)


# --------------------------------------------------------------------------
# Shared helpers
# --------------------------------------------------------------------------


def _headers(context: Context[Any, Any] | None) -> Any:
    """Request headers from the transport, when the transport carries them."""
    if context is None:
        return None
    try:
        return context.headers
    except Exception:  # pragma: no cover - context outside a request
        return None


def _authenticate(context: Context[Any, Any] | None, tool_name: str) -> CallerIdentity:
    """Authenticate the caller. Raises :class:`McpToolError` on rejection."""
    caller = authenticate(_headers(context), new_request_id())
    return CallerIdentity(
        role=caller.role,
        user_id=caller.user_id,
        request_id=caller.request_id,
        tool_name=tool_name,
    )


def _rejection(exc: McpToolError, tool_name: str, caller: CallerIdentity | None = None) -> CallToolResult:
    """Log a rejected call and return it as a structured error result.

    The SDK flattens a raised ``ToolError`` into a text block and leaves
    ``structuredContent`` empty, so a rejected call is *returned* instead of
    raised: the wire then carries both the machine-readable envelope and a
    human-readable line.
    """
    if not exc.request_id:
        exc.request_id = new_request_id()
    identity = caller or CallerIdentity(
        role="unknown", user_id=None, request_id=exc.request_id, tool_name=tool_name
    )
    _log_failure(tool_name, identity, exc.code, exc.message)
    return exc.structured_result()


def _success(payload: BaseModel) -> CallToolResult:
    """Wrap a tool payload so the structured result carries the payload itself.

    The SDK only publishes an ``outputSchema`` for a tool whose return type is
    a pydantic model, and this server's tools return a ``CallToolResult``
    instead (so a rejected call can carry the error envelope). The structured
    payload is therefore built here, by hand, from the same model.
    """
    return CallToolResult(
        content=[
            TextContent(
                type="text",
                text=payload.model_dump_json(indent=2),
            )
        ],
        structured_content=payload.model_dump(mode="json"),
    )


def _log_success(tool_name: str, caller: CallerIdentity, detail: str = "") -> None:
    logger.info(
        "mcp tool_call tool=%s request_id=%s role=%s outcome=success%s",
        tool_name,
        caller.request_id,
        caller.role,
        f" detail={detail}" if detail else "",
    )


def _log_failure(tool_name: str, caller: CallerIdentity, code: str, message: str) -> None:
    logger.warning(
        "mcp tool_call tool=%s request_id=%s role=%s outcome=failure code=%s detail=%s",
        tool_name,
        caller.request_id,
        caller.role,
        code,
        message,
    )


def _decimal_to_float(value: Decimal | None) -> float | None:
    return None if value is None else float(value)


def _isoformat(value: datetime | None) -> str | None:
    return None if value is None else value.isoformat()


def _require_farmer_ownership(caller: CallerIdentity, lot: InventoryLot, transaction: SaleTransaction) -> None:
    """A farmer may only read a lot that their own sale created."""
    if caller.user_id and caller.user_id not in {lot.buyer_id, transaction.farmer_id}:
        raise McpToolError(
            "forbidden",
            "A farmer may only read the lots of their own sales.",
        )


# --------------------------------------------------------------------------
# Tool 1: get_fair_price
# --------------------------------------------------------------------------


@server.tool(
    name="get_fair_price",
    title="Get fair price guidance",
    description=(
        "Return the platform's cost-plus-margin guidance band for one crop and "
        "location, together with any labeled market observations. The arithmetic "
        "matches the platform's fair-range endpoint."
    ),
    annotations=_READ_ONLY,
)
def get_fair_price(
    request: FairPriceInput,
    context: Context[Any, Any] | None = None,
) -> CallToolResult:
    """Cost-plus-margin price guidance for a crop and location."""
    try:
        caller = _authenticate(context, "get_fair_price")
    except McpToolError as exc:
        return _rejection(exc, "get_fair_price")
    try:
        require_role(caller, FAIR_PRICE_ROLES)
    except McpToolError as exc:
        return _rejection(exc, "get_fair_price", caller)

    try:
        with SessionLocal() as db:
            config = db.scalar(
                select(ProductionCost).where(
                    ProductionCost.crop == request.crop,
                    ProductionCost.district == request.district,
                    ProductionCost.upazila == request.upazila,
                )
            )
            if config is None:
                raise McpToolError(
                    "not_found",
                    "No price calculation inputs are available for this crop and location.",
                )
            # Same arithmetic as the fair-range endpoint: cost x (1 + margin),
            # then a symmetric range around that base.
            base = config.cost_per_kg * (Decimal("1") + config.margin_rate)
            minimum = (base * (Decimal("1") - config.range_rate)).quantize(Decimal("0.01"))
            maximum = (base * (Decimal("1") + config.range_rate)).quantize(Decimal("0.01"))
            observations = db.scalars(
                select(MarketObservation)
                .where(
                    MarketObservation.crop == request.crop,
                    MarketObservation.district == request.district,
                    MarketObservation.upazila == request.upazila,
                )
                .order_by(MarketObservation.observed_at.desc())
                .limit(10)
            ).all()
            payload = FairPriceOutput(
                request_id=caller.request_id,
                crop=request.crop,
                district=request.district,
                upazila=request.upazila,
                minimum=float(minimum),
                maximum=float(maximum),
                production_cost_per_kg=float(config.cost_per_kg),
                methodology=(
                    "Production cost x (1 + configured margin), with a configured symmetric "
                    "range. This is guidance, not a validated or mandatory price."
                ),
                market_observations=[
                    MarketObservationModel(
                        market=item.market,
                        price_per_kg=float(item.price_per_kg),
                        source_label=item.source_label,
                        observed_at=item.observed_at.isoformat(),
                        simulated=bool(item.simulated),
                    )
                    for item in observations
                ],
                source_label=config.source_label,
                simulated=bool(config.simulated or any(item.simulated for item in observations)),
                disclaimer=_DISCLAIMER,
            )
    except McpToolError as exc:
        return _rejection(exc, "get_fair_price", caller)
    except Exception as exc:  # noqa: BLE001 - never leak internal detail
        logger.exception(
            "mcp tool_error tool=get_fair_price request_id=%s role=%s",
            caller.request_id,
            caller.role,
        )
        return _rejection(
            McpToolError(
                "internal",
                "The price guidance could not be read. The failure was logged server-side.",
                caller.request_id,
            ),
            "get_fair_price",
            caller,
        )

    _log_success("get_fair_price", caller, f"crop={request.crop}")
    return _success(payload)


# --------------------------------------------------------------------------
# Tool 2: get_lot_status
# --------------------------------------------------------------------------


@server.tool(
    name="get_lot_status",
    title="Get inventory lot status",
    description=(
        "Return the read-only status of one inventory lot: crop, declared and "
        "remaining quantity, purpose, storage location and expected release date."
    ),
    annotations=_READ_ONLY,
)
def get_lot_status(
    request: LotStatusInput,
    context: Context[Any, Any] | None = None,
) -> CallToolResult:
    """Read-only status of one inventory lot."""
    try:
        caller = _authenticate(context, "get_lot_status")
    except McpToolError as exc:
        return _rejection(exc, "get_lot_status")
    try:
        if caller.role in LOT_STATUS_ROLES:
            pass
        elif caller.role in LOT_STATUS_FARMER_ROLES:
            # A farmer is allowed only for their own sale; checked after load.
            pass
        else:
            raise McpToolError(
                "forbidden",
                f"Role '{caller.role}' may not read lot status. Allowed roles: "
                f"{', '.join(LOT_STATUS_ROLES)} (a farmer may read their own lots).",
            )
    except McpToolError as exc:
        return _rejection(exc, "get_lot_status", caller)

    try:
        with SessionLocal() as db:
            lot = db.get(InventoryLot, request.lot_id)
            if lot is None:
                raise McpToolError("not_found", "No inventory lot exists with that id.")
            transaction = db.get(SaleTransaction, lot.transaction_id)
            if caller.role in LOT_STATUS_FARMER_ROLES:
                if transaction is None:
                    raise McpToolError("not_found", "The sale behind this lot no longer exists.")
                _require_farmer_ownership(caller, lot, transaction)
            elif caller.role == "buyer" and caller.user_id and caller.user_id != lot.buyer_id:
                raise McpToolError(
                    "forbidden",
                    "A buyer may only read their own lots.",
                )
            payload = LotStatusOutput(
                request_id=caller.request_id,
                lot_id=lot.id,
                transaction_id=lot.transaction_id,
                crop=lot.crop,
                original_quantity_kg=float(lot.original_quantity_kg),
                remaining_quantity_kg=float(lot.remaining_quantity_kg),
                purpose=lot.purpose,
                storage_location=lot.storage_location,
                expected_release_date=_isoformat(lot.expected_release_date),
                created_at=lot.created_at.isoformat(),
                buyer_id=lot.buyer_id,
                transaction_status=transaction.status if transaction else "unknown",
                disclaimer=_DISCLAIMER,
            )
    except McpToolError as exc:
        return _rejection(exc, "get_lot_status", caller)
    except Exception as exc:  # noqa: BLE001 - never leak internal detail
        logger.exception(
            "mcp tool_error tool=get_lot_status request_id=%s role=%s",
            caller.request_id,
            caller.role,
        )
        return _rejection(
            McpToolError(
                "internal",
                "The lot status could not be read. The failure was logged server-side.",
                caller.request_id,
            ),
            "get_lot_status",
            caller,
        )

    _log_success("get_lot_status", caller, f"lot_id={request.lot_id}")
    return _success(payload)


# --------------------------------------------------------------------------
# Tool 3: list_alerts
# --------------------------------------------------------------------------


def _alert_details(flag: dict[str, Any]) -> dict[str, Any]:
    """Keep the flagged values but drop the raw identity fields from the detail map."""
    reserved = {"type", "entity_type", "entity_id", "explanation", "requires_human_review"}
    return {key: value for key, value in flag.items() if key not in reserved}


@server.tool(
    name="list_alerts",
    title="List screening alerts",
    description=(
        "Return the screening flags for the moderator queue. Each flag describes an "
        "unusual pattern that needs human review; no flag is a finding or an "
        "accusation."
    ),
    annotations=_READ_ONLY,
)
def list_alerts(
    request: AlertInput,
    context: Context[Any, Any] | None = None,
) -> CallToolResult:
    """Screening flags for human review."""
    try:
        caller = _authenticate(context, "list_alerts")
    except McpToolError as exc:
        return _rejection(exc, "list_alerts")
    try:
        require_role(caller, ALERT_ROLES)
    except McpToolError as exc:
        return _rejection(exc, "list_alerts", caller)

    try:
        with SessionLocal() as db:
            screening = radar_flags(db, caller)
            flags = screening.get("flags", [])
            if request.flag_type:
                flags = [flag for flag in flags if flag.get("type") == request.flag_type]
            flags = flags[: request.limit]
            items = [
                AlertItem(
                    type=str(flag.get("type", "unknown")),
                    entity_type=str(flag.get("entity_type", "unknown")),
                    entity_id=str(flag.get("entity_id", "")),
                    explanation=str(flag.get("explanation", "Unusual pattern, please review.")),
                    requires_human_review=bool(flag.get("requires_human_review", True)),
                    details=_alert_details(flag),
                )
                for flag in flags
            ]
            payload = AlertListOutput(
                request_id=caller.request_id,
                method=str(screening.get("method", "")),
                calibration_status=str(screening.get("calibration_status", "")),
                alerts=items,
                count=len(items),
                automated_decision=False,
                disclaimer=(
                    "Each alert is an unusual pattern flagged for human review, not a "
                    "finding. The screening thresholds are heuristic and not statistically "
                    "validated."
                ),
            )
    except McpToolError as exc:
        return _rejection(exc, "list_alerts", caller)
    except Exception as exc:  # noqa: BLE001 - never leak internal detail
        logger.exception(
            "mcp tool_error tool=list_alerts request_id=%s role=%s",
            caller.request_id,
            caller.role,
        )
        return _rejection(
            McpToolError(
                "internal",
                "The screening list could not be read. The failure was logged server-side.",
                caller.request_id,
            ),
            "list_alerts",
            caller,
        )

    _log_success("list_alerts", caller, f"count={payload.count}")
    return _success(payload)


# --------------------------------------------------------------------------
# Tool 4: get_evidence_pack
# --------------------------------------------------------------------------


def _audit_events(db: Any, entity_type: str, entity_id: str) -> list[dict[str, Any]]:
    """Serialized audit events for one entity, in chain order."""
    from app.models import AuditEvent

    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == entity_type, AuditEvent.entity_id == entity_id)
        .order_by(AuditEvent.occurred_at, AuditEvent.id)
    ).all()
    serialized = []
    for event in events:
        try:
            payload = json.loads(event.payload_json)
            payload_valid = True
        except json.JSONDecodeError:
            payload = {"unparsed_payload_json": event.payload_json}
            payload_valid = False
        serialized.append({
            "id": event.id,
            "actor_id": event.actor_id,
            "event_type": event.event_type,
            "occurred_at": event.occurred_at.isoformat(),
            "payload": payload,
            "payload_valid_json": payload_valid,
            "previous_hash": event.previous_hash,
            "event_hash": event.event_hash,
        })
    return serialized


@server.tool(
    name="get_evidence_pack",
    title="Get moderation evidence pack",
    description=(
        "Return the review bundle for one moderation case: the case record, the sale "
        "behind it, submitted evidence, any appeal and the verifiable audit history."
    ),
    annotations=_READ_ONLY,
)
def get_evidence_pack(
    request: EvidencePackInput,
    context: Context[Any, Any] | None = None,
) -> CallToolResult:
    """Review bundle with source evidence and audit history."""
    try:
        caller = _authenticate(context, "get_evidence_pack")
    except McpToolError as exc:
        return _rejection(exc, "get_evidence_pack")
    try:
        require_role(caller, EVIDENCE_PACK_ROLES)
    except McpToolError as exc:
        return _rejection(exc, "get_evidence_pack", caller)

    try:
        with SessionLocal() as db:
            case = db.get(ModerationCase, request.case_id)
            if case is None:
                raise McpToolError("not_found", "No moderation case exists with that id.")
            transaction = db.get(SaleTransaction, case.transaction_id)
            if transaction is None:
                raise McpToolError("not_found", "The sale behind this case no longer exists.")
            evidence = db.scalars(
                select(CaseEvidence)
                .where(CaseEvidence.case_id == case.id)
                .order_by(CaseEvidence.created_at, CaseEvidence.id)
            ).all()
            evidence_files = (
                db.scalars(
                    select(CaseEvidenceFile)
                    .where(CaseEvidenceFile.evidence_id.in_([item.id for item in evidence]))
                    .order_by(CaseEvidenceFile.created_at, CaseEvidenceFile.id)
                ).all()
                if evidence
                else []
            )
            appeal = db.scalar(select(CaseAppeal).where(CaseAppeal.case_id == case.id))

            case_payload: dict[str, Any] = {
                "id": case.id,
                "transaction_id": case.transaction_id,
                "title": case.title,
                "summary": case.summary,
                "source": case.source,
                "status": case.status,
                "decision": case.decision,
                "decision_reason": case.decision_reason,
                "reviewed_by": case.reviewed_by,
                "reviewed_at": _isoformat(case.reviewed_at),
                "created_at": case.created_at.isoformat(),
            }
            transaction_payload: dict[str, Any] = {
                "id": transaction.id,
                "farmer_id": transaction.farmer_id,
                "buyer_id": transaction.buyer_id,
                "crop": transaction.crop,
                "quantity_kg": float(transaction.quantity_kg),
                "price_per_kg": float(transaction.price_per_kg),
                "district": transaction.district,
                "upazila": transaction.upazila,
                "sale_date": transaction.sale_date.isoformat(),
                "status": transaction.status,
                "created_at": transaction.created_at.isoformat(),
            }
            evidence_payload = [
                {
                    "id": item.id,
                    "submitted_by": item.submitted_by,
                    "evidence_type": item.evidence_type,
                    "description": item.description,
                    "created_at": item.created_at.isoformat(),
                }
                for item in evidence
            ]
            evidence_file_payload = [
                {
                    "id": item.id,
                    "evidence_id": item.evidence_id,
                    "original_filename": item.original_filename,
                    "content_type": item.content_type,
                    "size_bytes": item.size_bytes,
                    "sha256": item.sha256,
                    "created_at": item.created_at.isoformat(),
                }
                for item in evidence_files
            ]
            appeal_payload = (
                {
                    "id": appeal.id,
                    "case_id": appeal.case_id,
                    "appellant_id": appeal.appellant_id,
                    "reason": appeal.reason,
                    "status": appeal.status,
                    "decision_reason": appeal.decision_reason,
                    "reviewed_by": appeal.reviewed_by,
                    "reviewed_at": _isoformat(appeal.reviewed_at),
                    "created_at": appeal.created_at.isoformat(),
                }
                if appeal is not None
                else None
            )
            audit_payload = {
                "case_events": _audit_events(db, "case", case.id),
                "case_chain_valid": verify_entity_chain(db, "case", case.id),
                "transaction_events": _audit_events(db, "transaction", transaction.id),
                "transaction_chain_valid": verify_entity_chain(db, "transaction", transaction.id),
            }

            package: dict[str, Any] = {
                "package_version": 1,
                "case": case_payload,
                "transaction": transaction_payload,
                "evidence": evidence_payload,
                "evidence_files": evidence_file_payload,
                "appeal": appeal_payload,
                "audit": audit_payload,
            }
            canonical = json.dumps(package, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
            package_sha256 = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

            payload = EvidencePackOutput(
                request_id=caller.request_id,
                package_sha256=package_sha256,
                case=case_payload,
                transaction=transaction_payload,
                evidence=evidence_payload,
                evidence_files=evidence_file_payload,
                appeal=appeal_payload,
                audit=audit_payload,
                disclaimer=(
                    "A review bundle for a human decision. The audit chain flags tampering; "
                    "it does not decide the case."
                ),
            )
    except McpToolError as exc:
        return _rejection(exc, "get_evidence_pack", caller)
    except Exception as exc:  # noqa: BLE001 - never leak internal detail
        logger.exception(
            "mcp tool_error tool=get_evidence_pack request_id=%s role=%s",
            caller.request_id,
            caller.role,
        )
        return _rejection(
            McpToolError(
                "internal",
                "The evidence pack could not be read. The failure was logged server-side.",
                caller.request_id,
            ),
            "get_evidence_pack",
            caller,
        )

    _log_success("get_evidence_pack", caller, f"case_id={request.case_id}")
    return _success(payload)


# --------------------------------------------------------------------------
# Public helpers used by the tests and the smoke script
# --------------------------------------------------------------------------


def tool_names() -> list[str]:
    """Names of every tool registered on this server."""
    return [tool.name for tool in server._tool_manager._tools.values()]  # noqa: SLF001


def role_matrix() -> dict[str, tuple[str, ...]]:
    """The role matrix this server enforces, for documentation and tests."""
    return {
        "get_fair_price": FAIR_PRICE_ROLES,
        "get_lot_status": LOT_STATUS_ROLES + LOT_STATUS_FARMER_ROLES,
        "list_alerts": ALERT_ROLES,
        "get_evidence_pack": EVIDENCE_PACK_ROLES,
    }
