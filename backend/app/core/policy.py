"""Role grants from section 6.3. Ownership and escalation require a row-level check."""

_ALL = ("visitor", "farmer", "buyer", "approved_buyer", "consumer", "moderator", "authority", "admin")
_STAFF = {"moderator": "R", "authority": "R", "admin": "R"}
_REVIEW = {"moderator": "RM", "authority": "escalated", "admin": "R"}
_PUBLIC = dict.fromkeys(_ALL, "R")

GRANTS = {
    "aggregates": _PUBLIC,
    "price": _PUBLIC,
    "lot": {"farmer": "CRU", "buyer": "R", "approved_buyer": "CRU",
            "moderator": "R", "authority": "escalated", "admin": "R"},
    "confirm": {"approved_buyer": "C"},
    "stock": {"approved_buyer": "CRU", **_STAFF},
    "radar": _REVIEW,
    "evidence": _REVIEW,
    "published": _PUBLIC,
    "own_post": dict.fromkeys(_ALL[1:], "CRU"),
    "held": {**dict.fromkeys(_ALL[1:], "own"), "moderator": "RM", "admin": "RM"},
    "approvals": {"buyer": "own", "approved_buyer": "own", "moderator": "RM", "admin": "RM"},
    "roles": {"admin": "RM"},
    "settings": {**_STAFF, "admin": "RM"},
    "audit": _STAFF,
}


def access(resource: str, role: str, *, approved: bool = False) -> str:
    if role == "approved_buyer":
        return ""
    key = "approved_buyer" if role == "buyer" and approved else role
    return GRANTS.get(resource, {}).get(key, "")


def roles_for(resource: str, action: str) -> tuple[str, ...]:
    if action not in {"R", "C", "U", "M"}:
        raise ValueError("Unknown action")
    return tuple(role for role in _ALL if action in access(resource, role))
