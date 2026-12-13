"""Pydantic input and output models for the four read-only MCP tools.

The MCP SDK derives each tool's JSON schema from these annotations, so the
models are the contract: what a caller may send and what it gets back.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from mcp_server.errors import McpErrorBody


class FairPriceInput(BaseModel):
    """Location and crop for a cost-plus-margin guidance lookup."""

    district: str = Field(min_length=2, max_length=80)
    upazila: str = Field(min_length=2, max_length=80)
    crop: str = Field(default="onion", min_length=2, max_length=80)


class MarketObservationModel(BaseModel):
    market: str
    price_per_kg: float
    source_label: str
    observed_at: str
    simulated: bool


class FairPriceOutput(BaseModel):
    """Guidance band for one crop and location."""

    ok: bool = True
    request_id: str
    crop: str
    district: str
    upazila: str
    minimum: float
    maximum: float
    production_cost_per_kg: float
    methodology: str
    market_observations: list[MarketObservationModel] = Field(default_factory=list)
    source_label: str
    simulated: bool
    disclaimer: str
    components: dict[str, Any] = Field(default_factory=dict)
    provenance: dict[str, Any] = Field(default_factory=dict)


class LotStatusInput(BaseModel):
    """Which lot to read."""

    lot_id: str = Field(min_length=1, max_length=64)


class LotStatusOutput(BaseModel):
    """Read-only view of one inventory lot."""

    ok: bool = True
    request_id: str
    lot_id: str
    transaction_id: str
    crop: str
    original_quantity_kg: float
    remaining_quantity_kg: float
    purpose: str | None = None
    storage_location: str | None = None
    expected_release_date: str | None = None
    created_at: str
    buyer_id: str
    transaction_status: str
    disclaimer: str
    passport: dict[str, Any] | None = None


class AlertInput(BaseModel):
    """Optional filters for the screening list."""

    limit: int = Field(default=50, ge=1, le=200)
    flag_type: str | None = Field(default=None, max_length=64)


class AlertItem(BaseModel):
    """One screening flag. A flag is a prompt to review, never a finding."""

    type: str
    entity_type: str
    entity_id: str
    explanation: str
    requires_human_review: bool = True
    details: dict[str, Any] = Field(default_factory=dict)


class AlertListOutput(BaseModel):
    """Screening flags for the moderator queue."""

    ok: bool = True
    request_id: str
    method: str
    calibration_status: str
    alerts: list[AlertItem] = Field(default_factory=list)
    count: int = 0
    automated_decision: bool = False
    disclaimer: str


class EvidencePackInput(BaseModel):
    """Which moderation case to open an evidence pack for."""

    case_id: str = Field(min_length=1, max_length=64)


class EvidencePackOutput(BaseModel):
    """Review bundle with source evidence and verifiable audit history."""

    ok: bool = True
    request_id: str
    package_version: int = 1
    case: dict[str, Any]
    transaction: dict[str, Any]
    evidence: list[dict[str, Any]] = Field(default_factory=list)
    evidence_files: list[dict[str, Any]] = Field(default_factory=list)
    appeal: dict[str, Any] | None = None
    audit: dict[str, Any] = Field(default_factory=dict)
    package_sha256: str
    disclaimer: str


class ToolFailureOutput(BaseModel):
    """Failure envelope shape returned by every tool."""

    ok: Literal[False] = False
    error: McpErrorBody
