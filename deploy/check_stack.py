"""Run only in disposable full-stack CI."""
import os
from hashlib import sha256

from app.core.db import engine
from app.services.evidence_storage import delete_evidence_object, store_evidence_object

assert os.getuid() != 0
assert "DATABASE_URL_MIGRATE" not in os.environ
with engine.connect() as conn:
    assert conn.exec_driver_sql("SELECT current_user").scalar() == "mh_app"
    for role, table, privilege, expected in (
        ("mh_app", "audit_events", "INSERT", True),
        ("mh_app", "audit_events", "UPDATE", False),
        ("mh_app", "audit_events", "DELETE", False),
        ("mh_app", "alembic_version", "UPDATE", False),
        ("mh_mcp_ro", "users", "SELECT", False),
        ("mh_mcp_ro", "sales_transactions", "SELECT", False),
        ("mh_mcp_ro", "mh_reports.market_summary", "SELECT", True),
        ("mh_backup", "users", "SELECT", True),
        ("mh_backup", "users", "UPDATE", False),
    ):
        schema, _, name = table.rpartition(".")
        assert conn.exec_driver_sql(
            "SELECT has_table_privilege(%s, c.oid, %s) FROM pg_class c "
            "JOIN pg_namespace s ON c.relnamespace = s.oid WHERE c.relname = %s AND s.nspname = %s",
            (role, privilege, name, schema or "public")).scalar() is expected

body = b"fixture"
store_evidence_object(key="ci/test", body=body, content_type="text/plain", sha256=sha256(body).hexdigest())
delete_evidence_object("ci/test")
