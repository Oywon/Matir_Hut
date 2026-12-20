from app.core.config import settings


def public_brand() -> dict[str, str]:
    return {
        "name_bn": settings.brand_name_bn,
        "name_en": settings.brand_name_en,
        "tagline_bn": settings.brand_tagline_bn,
        "tagline_en": settings.brand_tagline_en,
        "support_email": settings.support_email,
    }
