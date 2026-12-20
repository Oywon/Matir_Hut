"""Read-only MCP tools for public SwachchhoHat market information."""

import os
from typing import Any

from sqlalchemy import text

from mcp.server import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations

from app.api import fair_range, market_summary_response, public_market_summary
from app.core.mcp_db import ReadSession
from app.core.config import settings
from app.services.rag import retrieve_public_evidence


server = MCPServer(
    f"{settings.brand_name_en} public market data",
    description="Read-only tools for public price guidance, privacy-filtered market summaries, and verified source excerpts.",
    instructions="All figures may be synthetic and are labeled in tool results. Do not treat screening or guidance as official advice.",
)
_READ_ONLY = ToolAnnotations(readOnlyHint=True, destructiveHint=False, openWorldHint=False)


@server.tool(annotations=_READ_ONLY)
def get_fair_price_range(crop: str, district: str, upazila: str) -> dict[str, Any]:
    """Return the platform's configured cost-plus-margin guidance and labeled observations."""
    with ReadSession() as db:
        result = fair_range(district=district, upazila=upazila, crop=crop, db=db)
        return result.model_dump(mode="json")


@server.tool(annotations=_READ_ONLY)
def get_public_market_summary(district: str, crop: str = "onion") -> dict[str, Any]:
    """Return confirmed-sale aggregates only for groups meeting the five-farmer privacy threshold."""
    with ReadSession() as db:
        if settings.mcp_database_url and db.get_bind().dialect.name == "postgresql":
            groups = db.execute(text(
                "SELECT upazila, transaction_count_band, average_price_per_kg, total_quantity_band "
                "FROM mh_reports.market_summary WHERE district = :district AND crop = :crop ORDER BY upazila"
            ), {"district": district, "crop": crop}).mappings()
            return market_summary_response(district, crop, [dict(row) for row in groups])
        return public_market_summary(district=district, crop=crop, db=db)


@server.tool(annotations=_READ_ONLY)
def search_verified_sources(question: str, top_k: int = 5) -> dict[str, Any]:
    """Retrieve exact excerpts only from admin-published, source-linked knowledge documents."""
    if not 1 <= top_k <= 5:
        raise ValueError("top_k must be between 1 and 5")
    with ReadSession() as db:
        citations = retrieve_public_evidence(db, question, limit=top_k)
    return {
        "mode": "retrieval_only",
        "answer": None,
        "citations": citations,
        "message": "No language model generated a response; these are exact retrieved passages.",
    }


def main() -> None:
    host = os.getenv("MCP_HOST", "127.0.0.1")
    port = int(os.getenv("MCP_PORT", "8766"))
    allowed_hosts = [
        item.strip() for item in os.getenv(
            "MCP_ALLOWED_HOSTS", f"localhost:{port},127.0.0.1:{port},[::1]:{port}"
        ).split(",") if item.strip()
    ]
    allowed_origins = [
        item.strip() for item in os.getenv(
            "MCP_ALLOWED_ORIGINS", f"http://localhost:{port},http://127.0.0.1:{port}"
        ).split(",") if item.strip()
    ]
    security = TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=allowed_hosts,
        allowed_origins=allowed_origins,
    )
    server.run(
        transport="streamable-http",
        host=host,
        port=port,
        streamable_http_path="/mcp",
        json_response=True,
        transport_security=security,
    )


if __name__ == "__main__":
    main()
