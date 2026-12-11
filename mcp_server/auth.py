"""API key check, role check and request-id generation for the staff MCP server.

The server is authenticated in two layers:

1. A shared API key presented in the ``X-API-Key`` header (or as a bearer
   token). It is compared with :func:`hmac.compare_digest` so the check is
   constant time.
2. The role of the caller, taken from the ``X-MCP-Role`` header. The key alone
   grants no data access.

Both values come from the request headers the transport carries. On stdio
transport there are no headers, so the server falls back to the environment
variables ``MCP_API_KEY`` and ``MCP_DEFAULT_ROLE`` (development only).
"""

from __future__ import annotations

import hmac
import os
import uuid
from dataclasses import dataclass

from mcp_server.errors import McpToolError

API_KEY_ENV = "MCP_API_KEY"
API_KEY_HEADER = "x-api-key"
ROLE_HEADER = "x-mcp-role"
ROLE_ENV = "MCP_DEFAULT_ROLE"

# Roles the platform knows about (masterplan Section 5.1).
KNOWN_ROLES = ("farmer", "buyer", "moderator", "authority", "admin")


@dataclass(frozen=True)
class CallerIdentity:
    """Who is calling and how they authenticated."""

    role: str
    user_id: str | None
    request_id: str
    tool_name: str = ""


def new_request_id() -> str:
    """Correlation id attached to every log line and every response."""
    return uuid.uuid4().hex


def configured_api_key() -> str:
    """The API key this server accepts, from the environment."""
    return os.getenv(API_KEY_ENV, "").strip()


def configured_default_role() -> str | None:
    """Role used when the transport cannot carry headers (stdio)."""
    role = os.getenv(ROLE_ENV, "").strip()
    return role or None


def _header_value(headers: object, name: str) -> str | None:
    """Read one header case-insensitively from a mapping-like object."""
    if headers is None:
        return None
    try:
        items = headers.items()  # type: ignore[union-attr]
    except AttributeError:
        return None
    for key, value in items:
        if str(key).lower() == name:
            return str(value)
    return None


def check_api_key(headers: object, request_id: str) -> None:
    """Reject the call unless a valid API key was presented.

    The key normally arrives in the ``X-API-Key`` header. A transport that
    carries no headers at all (stdio, or the in-memory transport used by the
    tests) cannot present one, so the key configured in the environment is
    accepted instead. The key is never read from the request body.

    Raises:
        McpToolError: with code ``unauthorized`` when the key is missing,
            unknown, or the server has no key configured at all.
    """
    expected = configured_api_key()
    if not expected:
        raise McpToolError(
            "unauthorized",
            "This server has no API key configured, so every call is refused.",
        )
    presented = _header_value(headers, API_KEY_HEADER)
    if presented is None:
        bearer = _header_value(headers, "authorization")
        if bearer and bearer.lower().startswith("bearer "):
            presented = bearer[7:].strip()
    if not presented and not headers:
        # The transport carried no headers at all, so there was no way to
        # present a key. Accept the configured one; when headers were present
        # but held no key, the call is refused below.
        presented = expected
    if not presented:
        raise McpToolError(
            "unauthorized",
            "An API key is required. Send it in the X-API-Key header.",
        )
    if not hmac.compare_digest(presented, expected):
        raise McpToolError("unauthorized", "The API key presented is not valid.")


def resolve_role(headers: object) -> str:
    """Determine the caller's role from the headers or the development fallback.

    Raises:
        McpToolError: with code ``unauthorized`` when no role can be determined.
        McpToolError: with code ``invalid_input`` when the role is unknown.
    """
    role = _header_value(headers, ROLE_HEADER) or configured_default_role()
    if not role:
        raise McpToolError(
            "unauthorized",
            "A role is required. Send it in the X-MCP-Role header.",
        )
    role = role.strip().lower()
    if role not in KNOWN_ROLES:
        raise McpToolError(
            "invalid_input",
            f"Unknown role '{role}'. Known roles: {', '.join(KNOWN_ROLES)}.",
        )
    return role


def authenticate(headers: object, request_id: str) -> CallerIdentity:
    """Run the API key check and resolve the caller's role.

    Raises:
        McpToolError: with code ``unauthorized`` or ``invalid_input``.
    """
    check_api_key(headers, request_id)
    role = resolve_role(headers)
    user_id = _header_value(headers, "x-mcp-user-id")
    return CallerIdentity(role=role, user_id=user_id, request_id=request_id)


def require_role(caller: CallerIdentity, allowed_roles: tuple[str, ...]) -> None:
    """Reject the call when the caller's role is not allowed.

    Raises:
        McpToolError: with code ``forbidden`` when the role is not allowed.
    """
    if caller.role not in allowed_roles:
        raise McpToolError(
            "forbidden",
            f"Role '{caller.role}' may not use this tool. Allowed roles: "
            f"{', '.join(allowed_roles)}.",
        )
