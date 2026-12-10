"""Command-line verification for every append-only audit chain."""

import json
import sys

from app.core.db import SessionLocal
from app.services.audit import verify_audit_log


def main() -> int:
    with SessionLocal() as db:
        report = verify_audit_log(db)
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if report["valid"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
