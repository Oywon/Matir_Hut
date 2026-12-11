"""Authenticated, read-only MCP server for SwachchhoHat staff tools.

The package lives at the repository root (masterplan Section 3 assigns
``mcp_server/`` to Md Kabir Hossain). The backend is not pip-installed: it is
imported as ``app.*`` with ``backend/`` on ``sys.path``. The path bootstrap
below makes that import work no matter which directory the interpreter was
started from.
"""

from __future__ import annotations

import sys
from pathlib import Path

_REPO_ROOT = Path(__file__).resolve().parent.parent
_BACKEND_DIR = _REPO_ROOT / "backend"


def _bootstrap_backend_path() -> None:
    """Put ``backend/`` on ``sys.path`` so ``import app...`` resolves."""
    backend_path = str(_BACKEND_DIR)
    if backend_path not in sys.path:
        sys.path.insert(0, backend_path)


_bootstrap_backend_path()

__all__ = ["_REPO_ROOT", "_BACKEND_DIR"]
