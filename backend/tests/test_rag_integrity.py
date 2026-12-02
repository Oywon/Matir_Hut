from datetime import datetime, timezone

from app.core.db import SessionLocal
from app.models import KnowledgeDocument, User
from app.security import hash_password
from app.services.rag import retrieve_public_evidence


def test_retrieval_excludes_published_document_with_content_hash_mismatch(client):
    with SessionLocal() as db:
        author = User(name="Integrity author", phone="+8801700000931", role="admin",
                      password_hash=hash_password("IntegrityTest!123"))
        db.add(author)
        db.flush()
        db.add(KnowledgeDocument(
            title="Corrupted storage guidance",
            language="en",
            content="Onion storage must stay dry and ventilated.",
            content_sha256="0" * 64,
            source_label="Integrity test fixture",
            source_uri="https://example.org/guidance",
            synthetic=True,
            is_verified=True,
            is_public=True,
            created_by=author.id,
            verified_by=author.id,
            verified_at=datetime.now(timezone.utc),
        ))
        db.commit()
        assert retrieve_public_evidence(db, "onion storage") == []
