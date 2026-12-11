"""Structured error envelope shared by every tool on the authenticated server.

Every tool returns a payload shaped like ``{"ok": true, ...}`` on success and
``{"ok": false, "error": {"code": ..., "message": ..., "request_id": ...}}`` on
failure.

:class:`McpToolError` subclasses the MCP SDK's ``ToolError`` so the SDK treats
the failure as anticipated: the call comes back as ``is_error=True`` instead of
a stack trace. The envelope itself is carried on the exception
(:meth:`McpToolError.envelope`).

Why the tools *return* the envelope instead of raising it: the SDK turns a
raised ``ToolError`` into a plain text block with ``structuredContent`` unset,
so a client that reads the structured payload would see nothing. A tool that
returns a :class:`CallToolResult` keeps ``structuredContent`` on the wire
(verified over the real protocol), so a rejected call carries both the
machine-readable envelope and a human-readable text line.
"""

from __future__ import annotations

from typing import Any, Literal

from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import CallToolResult, TextContent
from pydantic import BaseModel, Field

ErrorCode = Literal[
    "unauthorized",
    "forbidden",
    "not_found",
    "invalid_input",
    "internal",
]


class McpErrorBody(BaseModel):
    """Error detail carried inside the ``error`` key of the envelope."""

    code: ErrorCode = Field(description="Stable machine-readable error code.")
    message: str = Field(description="Human-readable explanation safe to show a caller.")
    request_id: str = Field(description="Correlation id for the rejected call.")


class McpToolError(ToolError):
    """An anticipated tool failure carrying the structured envelope.

    The message is safe to return to the caller; the detail of an unexpected
    exception is never part of it.
    """

    def __init__(
        self,
        code: ErrorCode,
        message: str,
        request_id: str = "",
    ) -> None:
        super().__init__(message)
        self.code: ErrorCode = code
        self.message = message
        self.request_id = request_id

    def envelope(self) -> dict[str, Any]:
        """The failure envelope as a plain dict."""
        return error_payload(self.code, self.message, self.request_id)

    def structured_result(self) -> CallToolResult:
        """The failure as an MCP result carrying the structured envelope.

        ``structuredContent`` holds the envelope and the text block repeats the
        code and message, so a client that only reads text still sees a
        machine-readable code.
        """
        envelope = self.envelope()
        return CallToolResult(
            content=[
                TextContent(
                    type="text",
                    text=_error_text(self.code, self.message, self.request_id),
                )
            ],
            structured_content=envelope,
            is_error=True,
        )


class ErrorEnvelope(BaseModel):
    """Failure payload returned by every tool on this server."""

    ok: bool = False
    error: McpErrorBody


def _error_text(code: ErrorCode, message: str, request_id: str) -> str:
    """One human-readable line describing a rejected call.

    The code comes first so a text-only reader (a model, a log scraper) still
    sees the machine-readable code without parsing JSON.
    """
    suffix = f" (request_id={request_id})" if request_id else ""
    return f"{code}: {message}{suffix}"


def error_payload(code: ErrorCode, message: str, request_id: str) -> dict[str, Any]:
    """Build the failure envelope as a plain dict for tool return values."""
    return ErrorEnvelope(
        ok=False,
        error=McpErrorBody(code=code, message=message, request_id=request_id),
    ).model_dump(mode="json")
