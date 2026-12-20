import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.security import create_access_token
from app.core.db import SessionLocal
from app.models import User


@pytest.mark.parametrize("resource,expected", [
    ("aggregates", "RRRRRRRR"), ("price", "RRRRRRRR"),
    ("lot", "-WRW-RER"), ("confirm", "---C----"), ("stock", "---W-RRR"),
    ("radar", "-----MER"), ("evidence", "-----MER"),
    ("published", "RRRRRRRR"), ("own_post", "-WWWWWWW"),
    ("held", "-OOOOMOM"), ("approvals", "--OO-M-M"),
    ("roles", "-------M"), ("settings", "-----RRM"), ("audit", "-----RRR"),
])
def test_role_matrix(resource, expected):
    from app.core.policy import access
    roles = ("visitor", "farmer", "buyer", "buyer", "consumer", "moderator", "authority", "admin")
    for index, (role, permission) in enumerate(zip(roles, expected, strict=True)):
        actual = access(resource, role, approved=index == 3)
        assert actual == {"-": "", "R": "R", "C": "C", "W": "CRU",
                          "M": "RM", "O": "own", "E": "escalated"}[permission]
    assert not access(resource, "invalid")


def test_mcp_denies_writes_at_database(client):
    from app.core.mcp_db import ReadSession
    with ReadSession() as db:
        assert db.scalar(text("SELECT count(*) FROM production_costs")) == 0
        with pytest.raises(DBAPIError, match="(?i)read.only|readonly|permission denied"):
            db.execute(text("INSERT INTO feature_flags (key, enabled, updated_at) "
                            "VALUES ('SMS_ENABLED', false, CURRENT_TIMESTAMP)"))


@pytest.mark.parametrize("role,expected", [
    ("farmer", 403), ("buyer", 403), ("consumer", 403),
    ("moderator", 200), ("authority", 403), ("admin", 200),
])
def test_unfiltered_radar_access(client, role, expected):
    with SessionLocal() as db:
        user = User(name="Role test", phone="+8801700000025", password_hash="disabled", role=role)
        db.add(user)
        db.commit()
        token = create_access_token(user)
    result = client.get("/api/v1/moderation/radar", headers={"Authorization": f"Bearer {token}"})
    assert result.status_code == expected
