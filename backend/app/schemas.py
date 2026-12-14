from datetime import date, datetime
from decimal import Decimal
from typing import Literal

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

    model_config = ConfigDict(from_attributes=True)


class BuyerOption(BaseModel):
    id: str
    name: str
    role: str

    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class SaleCreate(BaseModel):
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
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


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
    movement_type: Literal["release", "loss"]
    quantity_kg: Decimal = Field(gt=0, max_digits=12, decimal_places=3)
    note: str | None = Field(default=None, max_length=1000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "movement_type": "release",
        "quantity_kg": "20.000",
        "note": "Market dispatch",
    }]})


class MarketBandResponse(BaseModel):
    """Settled market range for one location, derived from confirmed sales.

    The band is suppressed rather than estimated when fewer than
    ``privacy_threshold`` distinct farmers contributed.
    """

    suppressed: bool
    minimum: Decimal | None = None
    maximum: Decimal | None = None
    average_price_per_kg: Decimal | None = None
    farmer_count_band: str | None = None
    method: str
    source: str
    window_days: int
    sufficient_history: bool
    privacy_threshold: int

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "suppressed": False,
        "minimum": "42",
        "maximum": "55",
        "average_price_per_kg": "48",
        "farmer_count_band": "5-9",
        "method": "Earliest confirmed sale per farmer and upazila within the last 30 days; quantity capped at 1000 kg per farmer",
        "source": "Prices actually settled by farmers and confirmed by buyers in this location; not an official market survey",
        "window_days": 30,
        "sufficient_history": True,
        "privacy_threshold": 5,
    }]})


class PriceRangeResponse(BaseModel):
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
    # Side-by-side guidance: the cost floor above, the settled market beside it.
    cost_floor: Decimal | None = None
    market_band: MarketBandResponse | None = None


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
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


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



class DiscussionPostCreate(BaseModel):
    """A new community thread. Every participant may open one."""

    title: str = Field(min_length=3, max_length=160)
    body: str = Field(min_length=3, max_length=4000)
    category: Literal["general", "price", "harvest", "transport", "policy"] = "general"
    district: str | None = Field(default=None, max_length=80)
    upazila: str | None = Field(default=None, max_length=80)
    crop: str | None = Field(default=None, max_length=80)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "title": "Faridpur Sadar onion price fell this week",
        "body": "Our local buyers offered less than last week. Has anyone else seen this?",
        "category": "price",
        "district": "Faridpur",
        "upazila": "Faridpur Sadar",
        "crop": "onion",
    }]})

    @field_validator("title", "body")
    @classmethod
    def strip_whitespace(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Text must not be only whitespace")
        return stripped


class DiscussionCommentCreate(BaseModel):
    """A reply on an existing thread."""

    body: str = Field(min_length=1, max_length=2000)

    model_config = ConfigDict(json_schema_extra={"examples": [{
        "body": "We saw the same thing in Nagarkanda last week.",
    }]})

    @field_validator("body")
    @classmethod
    def strip_whitespace(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Comment must not be only whitespace")
        return stripped


class DiscussionAuthor(BaseModel):
    """Public-safe author identity for a community post or comment."""

    id: str
    name: str
    role: str

    model_config = ConfigDict(from_attributes=True)


class DiscussionCommentResponse(BaseModel):
    id: str
    post_id: str
    body: str
    author: DiscussionAuthor
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DiscussionPostResponse(BaseModel):
    id: str
    title: str
    body: str
    category: str
    district: str | None = None
    upazila: str | None = None
    crop: str | None = None
    author: DiscussionAuthor
    comment_count: int = 0
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class DiscussionThreadResponse(BaseModel):
    """A thread with its replies included."""

    post: DiscussionPostResponse
    comments: list[DiscussionCommentResponse] = []
