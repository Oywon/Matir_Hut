"""Entrypoint for the authenticated staff MCP server.

Run it over streamable HTTP (the transport MCP Inspector expects)::

    MCP_API_KEY=<key> python -m mcp_server

Then point MCP Inspector at ``http://127.0.0.1:8767/mcp``.
"""

from __future__ import annotations

import logging
import os

from mcp.server.transport_security import TransportSecuritySettings

from mcp_server.server import server


def _allowed_hosts(port: int) -> list[str]:
    raw = os.getenv(
        "MCP_ALLOWED_HOSTS",
        f"localhost:{port},127.0.0.1:{port},[::1]:{port}",
    )
    return [item.strip() for item in raw.split(",") if item.strip()]


def _allowed_origins(port: int) -> list[str]:
    raw = os.getenv(
        "MCP_ALLOWED_ORIGINS",
        f"http://localhost:{port},http://127.0.0.1:{port}",
    )
    return [item.strip() for item in raw.split(",") if item.strip()]


def main() -> None:
    """Start the server on the configured host and port."""
    logging.basicConfig(
        level=os.getenv("MCP_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    host = os.getenv("MCP_HOST", "127.0.0.1")
    port = int(os.getenv("MCP_PORT", "8767"))
    security = TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=_allowed_hosts(port),
        allowed_origins=_allowed_origins(port),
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
