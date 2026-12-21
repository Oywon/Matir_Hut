from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class RegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=32)
    password: str = Field(min_length=10, max_length=128)
    role: Literal["farmer", "buyer"]

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "name": "Example farmer",
        "phone": "+8801700000001",
        "password": "<choose-a-password>",
        "role": "farmer",
    }]})


class LoginRequest(BaseModel):
    phone: str = Field(min_length=7, max_length=32)
    password: str = Field(min_length=1, max_length=128)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "phone": "+8801700000001",
        "password": "<account-password>",
    }]})


class PhoneVerificationRequest(BaseModel):
    phone: str = Field(min_length=7, max_length=32)


class PhoneVerificationConfirm(BaseModel):
    phone: str = Field(min_length=7, max_length=32)
    code: str = Field(pattern=r"^[0-9]{6}$")


class RegistrationPendingResponse(BaseModel):
    verification_required: bool = True
    phone: str
    message: str = "Verify this phone number before signing in."


class PasswordResetRequest(BaseModel):
    phone: str = Field(min_length=7, max_length=32)


class PasswordResetConfirm(BaseModel):
    phone: str = Field(min_length=7, max_length=32)
    code: str = Field(pattern=r"^[0-9]{6}$")
    new_password: str = Field(min_length=10, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(min_length=32, max_length=512)


class UserResponse(BaseModel):
    id: str
    name: str
    phone: str
    role: str
    phone_verified: bool = False
    simulated: bool = False

    model_config = ConfigDict(from_attributes=True)


class BuyerOption(BaseModel):
    id: str
    name: str
    role: str
    simulated: bool = False

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class SaleCreate(BaseModel):
    cost_per_kg: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    buyer_id: str
    crop: str = Field(default="onion", min_length=2, max_length=80)
    quantity_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    price_per_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    district: str = Field(min_length=2, max_length=80)
    upazila: str = Field(min_length=2, max_length=80)
    sale_date: date
    notes: str | None = Field(default=None, max_length=2000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "buyer_id": "<buyer-user-id>",
        "crop": "onion",
        "quantity_kg": "120.500",
        "price_per_kg": "45.00",
        "district": "Faridpur",
        "upazila": "Faridpur Sadar",
        "sale_date": "2026-01-15",
        "notes": "Optional note",
    }]})


class SaleResponse(BaseModel):
    id: str
    farmer_id: str
    buyer_id: str
    crop: str
    quantity_kg: Decimal
    price_per_kg: Decimal
    district: str
    upazila: str
    sale_date: datetime
    status: str
    source: str
    simulated: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class BulkConfirmRequest(BaseModel):
    batch_id: str = Field(min_length=36, max_length=36)


class ConfirmationRequest(BaseModel):
    confirm: bool
    reason: str | None = Field(default=None, max_length=2000)

    model_config = ConfigDict(json_schema_extra={"examples": [
        {"confirm": True},
        {"confirm": False, "reason": "The reported quantity differs from the receipt."},
    ]})

    @field_validator("reason")
    @classmethod
    def dispute_requires_reason(cls, value: str | None, info):
        if info.data.get("confirm") is False and not (value and value.strip()):
            raise ValueError("A reason is required when disputing a transaction")
        return value


class DisputeRequest(BaseModel):
    reason: str = Field(min_length=3, max_length=2000)

    @field_validator("reason")
    @classmethod
    def strip_dispute_reason(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("A dispute reason is required")
        return value


class DeclarationCreate(BaseModel):
    purpose: Literal["storage", "resale", "wholesale", "processing", "other"]
    storage_location: str = Field(min_length=2, max_length=160)
    expected_release_date: date

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "purpose": "storage",
        "storage_location": "Faridpur warehouse",
        "expected_release_date": "2026-12-10",
    }]})


class MovementCreate(BaseModel):
    resale_per_kg: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    movement_type: Literal["release", "loss"]
    quantity_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    note: str | None = Field(default=None, max_length=1000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "movement_type": "release",
        "quantity_kg": "20.000",
        "note": "Market dispatch",
    }]})


class PriceRangeResponse(BaseModel):
    midpoint: Decimal
    as_of: date
    uncertainty_note: str
    inputs: dict[str, dict[str, Any]]
    crop: str
    district: str
    upazila: str
    minimum: Decimal
    maximum: Decimal
    currency: str = "BDT"
    unit: str = "kg"
    methodology: str
    production_cost_per_kg: Decimal
    market_observations: list[dict]
    source_label: str
    simulated: bool
    updated_at: datetime
    components: dict[str, Decimal | None] = Field(default_factory=dict)
    provenance: dict[str, str | date | bool] = Field(default_factory=dict)
    offer_comparison: dict[str, Decimal | str] | None = None
    weighted_contributions: dict[str, Decimal] = Field(default_factory=dict)


class OnionTrendPoint(BaseModel):
    date: date
    price_per_kg: Decimal


class OnionTrendResponse(BaseModel):
    start_date: date
    end_date: date
    price_level: Literal["farm_gate", "market"] | None = None
    simulated: bool = False
    points: list[OnionTrendPoint]


class PriceInputUpsert(BaseModel):
    crop: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    upazila: str = Field(min_length=2, max_length=80)
    cost_per_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    margin_rate: Decimal = Field(ge=0, le=1, max_digits=6, decimal_places=4)
    range_rate: Decimal = Field(ge=0, le=1, max_digits=6, decimal_places=4)
    source_label: str = Field(min_length=3, max_length=160)
    simulated: bool = True

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "crop": "onion",
        "district": "Faridpur",
        "upazila": "Sadar",
        "cost_per_kg": "40.00",
        "margin_rate": "0.1000",
        "range_rate": "0.0500",
        "source_label": "<source label>",
        "simulated": True,
    }]})

    @field_validator("crop", "district", "upazila", "source_label")
    @classmethod
    def strip_price_input_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Value cannot be blank")
        return stripped


class PriceInputResponse(BaseModel):
    id: str
    crop: str
    district: str
    upazila: str
    cost_per_kg: Decimal
    margin_rate: Decimal
    range_rate: Decimal
    source_label: str
    simulated: bool
    version: int
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AdminConfigUpdate(BaseModel):
    key: Literal[
        "price_outlier_low_ratio",
        "price_outlier_high_ratio",
        "farmer_velocity_limit",
        "repeated_terms_limit",
        "normal_storage_days",
        "fair_price_cost_weight",
        "fair_price_amber_gap",
        "spread_ratio_limit",
        "holding_age_multiplier",
        "holding_buyer_share",
        "holding_retail_ratio",
        "declared_storage_extra_days",
        "release_gap_days",
        "buyer_hhi_limit",
        "price_velocity_limit",
    ]
    value: Decimal | int
    source_label: str = Field(min_length=3, max_length=240)
    placeholder: bool = False

    @field_validator("source_label")
    @classmethod
    def strip_config_source(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Source label cannot be blank")
        return value


class AdminConfigSnapshot(BaseModel):
    thresholds: list[dict[str, Any]]
    cost_inputs: list[PriceInputResponse]


class MarketObservationCreate(BaseModel):
    crop: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    upazila: str = Field(min_length=2, max_length=80)
    market: str = Field(min_length=2, max_length=120)
    price_per_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    source_label: str = Field(min_length=3, max_length=160)
    simulated: bool = True

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "crop": "onion",
        "district": "Faridpur",
        "upazila": "Sadar",
        "market": "<market name>",
        "price_per_kg": "45.00",
        "source_label": "<source label>",
        "simulated": True,
    }]})

    @field_validator("crop", "district", "upazila", "market", "source_label")
    @classmethod
    def strip_market_input_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Value cannot be blank")
        return stripped


class MarketObservationResponse(BaseModel):
    id: str
    crop: str
    district: str
    upazila: str
    market: str
    price_per_kg: Decimal
    source_label: str
    simulated: bool
    observed_at: datetime

    model_config = ConfigDict(from_attributes=True)


class CaseCreate(BaseModel):
    transaction_id: str
    source: Literal["dispute", "radar", "manual"] = "dispute"
    title: str = Field(min_length=3, max_length=160)
    summary: str = Field(min_length=10, max_length=4000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "transaction_id": "<transaction-id>",
        "source": "radar",
        "title": "Price anomaly review",
        "summary": "Review the reported transaction price in its market context.",
    }]})


class EvidenceCreate(BaseModel):
    evidence_type: Literal["text", "reference"] = "text"
    description: str = Field(min_length=3, max_length=4000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "evidence_type": "reference",
        "description": "Receipt reference: <document reference>",
    }]})


class CaseDecision(BaseModel):
    decision: Literal["upheld", "dismissed", "needs_more_information"]
    reason: str = Field(min_length=10, max_length=4000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "decision": "needs_more_information",
        "reason": "Please add a source document for the reported quantity.",
    }]})


class AppealCreate(BaseModel):
    reason: str = Field(min_length=10, max_length=4000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "reason": "I request a second review because the submitted receipt was not considered.",
    }]})


class AppealDecision(BaseModel):
    upheld: bool
    reason: str = Field(min_length=10, max_length=4000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "upheld": True,
        "reason": "The appeal evidence supports reconsidering the original decision.",
    }]})


class KnowledgeDocumentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=240)
    language: Literal["bn", "en"] = "bn"
    content: str = Field(min_length=20, max_length=40000)
    source_label: str = Field(min_length=3, max_length=240)
    source_uri: str | None = Field(default=None, max_length=1000)
    synthetic: bool = False

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "title": "<document title>",
        "language": "en",
        "content": "<verified source excerpt; provide the exact source text>",
        "source_label": "<publisher or source name>",
        "source_uri": "https://source.invalid/replace-with-verified-url",
        "synthetic": True,
    }]})

    @field_validator("source_uri")
    @classmethod
    def validate_source_uri(cls, value: str | None) -> str | None:
        if value is not None and not value.lower().startswith(("https://", "http://")):
            raise ValueError("Source URI must use HTTP or HTTPS")
        return value

