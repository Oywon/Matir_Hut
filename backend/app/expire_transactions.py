from app.core.db import SessionLocal
from app.services.workflows import expire_pending_transactions


def main() -> None:
    with SessionLocal() as db:
        expired = expire_pending_transactions(db)
        db.commit()
    print(f"Expired pending transactions: {expired}")


if __name__ == "__main__":
    main()
