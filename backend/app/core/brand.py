from pydantic import BaseModel

from app.core.config import settings


class PublicBrand(BaseModel):
    name_bn: str
    name_en: str
    tagline_bn: str
    tagline_en: str
    support_email: str


class PublicConfig(BaseModel):
    brand: PublicBrand
    flags: dict[str, bool]
    demo_mode: bool


def public_brand() -> dict[str, str]:
    return {
        "name_bn": settings.brand_name_bn,
        "name_en": settings.brand_name_en,
        "tagline_bn": settings.brand_tagline_bn,
        "tagline_en": settings.brand_tagline_en,
        "support_email": settings.support_email,
    }
