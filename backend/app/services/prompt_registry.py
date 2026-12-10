"""Versioned prompt registry.

Prompts live as Markdown files under ``prompts/`` at the repository root, named
``<name>_v<N>.md``. This module resolves the highest version for a prompt name,
parses its header, and hands the body to the caller.

Every language-model call must go through :func:`get_prompt` so the prompt name
and version are recorded in the logs. That makes any generated answer traceable
back to the exact prompt text that produced it.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

logger = logging.getLogger(__name__)

#: Root of the repository (the parent of the ``backend`` package directory).
REPO_ROOT = Path(__file__).resolve().parents[3]
PROMPTS_DIR = REPO_ROOT / "prompts"

_FILE_PATTERN = re.compile(r"^(?P<name>.+)_v(?P<version>\d+)\.md$")
_HEADER_PATTERN = re.compile(r"\A---\s*\n(.*?)\n---\s*\n", re.DOTALL)
_FRONTMATTER_KEY = re.compile(r"^(?P<key>[a-z_]+):\s*(?P<value>.*)$")


class PromptNotFoundError(LookupError):
    """Raised when a prompt name cannot be resolved in the registry."""


@dataclass(frozen=True)
class Prompt:
    """A resolved prompt version."""

    name: str
    version: int
    body: str
    metadata: dict[str, str]

    @property
    def reference(self) -> str:
        """Stable identifier used in logs and evaluation results."""
        return f"{self.name}_v{self.version}"

    def render(self, **variables: str) -> str:
        """Return the prompt body with ``{placeholder}`` variables substituted.

        Unknown placeholders are left untouched so a typo never silently drops
        a section of the prompt.
        """
        rendered = self.body
        for key, value in variables.items():
            rendered = rendered.replace(f"{{{key}}}", value)
        return rendered


def _parse_header(text: str) -> tuple[dict[str, str], str]:
    """Split the YAML-ish header from the Markdown body."""
    match = _HEADER_PATTERN.match(text)
    if not match:
        return {}, text
    metadata: dict[str, str] = {}
    for line in match.group(1).splitlines():
        entry = _FRONTMATTER_KEY.match(line.strip())
        if entry:
            metadata[entry.group("key")] = entry.group("value").strip()
    return metadata, text[match.end():]


def _available_versions() -> dict[str, list[int]]:
    """Map each prompt name to the list of versions found on disk."""
    versions: dict[str, list[int]] = {}
    if not PROMPTS_DIR.is_dir():
        return versions
    for path in PROMPTS_DIR.glob("*.md"):
        entry = _FILE_PATTERN.match(path.name)
        if not entry:
            continue
        name = entry.group("name")
        versions.setdefault(name, []).append(int(entry.group("version")))
    for found in versions.values():
        found.sort()
    return versions


@lru_cache(maxsize=None)
def _load_prompt(name: str, version: int) -> Prompt:
    path = PROMPTS_DIR / f"{name}_v{version}.md"
    if not path.is_file():
        raise PromptNotFoundError(f"Prompt file not found: {path}")
    metadata, body = _parse_header(path.read_text(encoding="utf-8"))
    return Prompt(
        name=name,
        version=version,
        body=body.strip(),
        metadata=metadata,
    )


def get_prompt(name: str, version: int | None = None) -> Prompt:
    """Resolve a prompt from the registry.

    Args:
        name: Prompt name, for example ``grounded_answer``.
        version: Specific version to load. When omitted the highest version
            available on disk is used.

    Raises:
        PromptNotFoundError: When the name is unknown, or the requested version
            does not exist.
    """
    versions = _available_versions()
    if name not in versions:
        known = ", ".join(sorted(versions)) or "none"
        raise PromptNotFoundError(f"Unknown prompt {name!r}. Registered prompts: {known}")
    if version is None:
        version = versions[name][-1]
    elif version not in versions[name]:
        raise PromptNotFoundError(
            f"Prompt {name!r} has no version {version}. Available: {versions[name]}"
        )
    return _load_prompt(name, version)


def log_prompt_usage(prompt: Prompt, caller: str) -> None:
    """Record which prompt version produced a language-model call."""
    logger.info(
        "llm_prompt_used prompt=%s version=%d caller=%s",
        prompt.name,
        prompt.version,
        caller,
    )


def registry_snapshot() -> list[dict[str, object]]:
    """Describe every registered prompt, for diagnostics and the docs page."""
    snapshot: list[dict[str, object]] = []
    for name, versions in sorted(_available_versions().items()):
        latest = get_prompt(name, versions[-1])
        snapshot.append({
            "name": name,
            "version": latest.version,
            "status": latest.metadata.get("status", "unknown"),
            "description": latest.metadata.get("description", ""),
            "available_versions": versions,
        })
    return snapshot
