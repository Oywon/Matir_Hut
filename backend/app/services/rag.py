import math
import re
import hashlib
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import KnowledgeDocument


_SENTENCE_BREAK = re.compile(r"(?<=[.!?।])\s+|\n+")
_TOKEN = re.compile(r"[\w]+", re.UNICODE)


def _tokens(text: str) -> list[str]:
    return [token.casefold() for token in _TOKEN.findall(text)]


def retrieve_public_evidence(db: Session, query: str, limit: int = 5) -> list[dict]:
    terms = set(_tokens(query))
    if not terms:
        return []
    documents = db.scalars(
        select(KnowledgeDocument)
        .where(KnowledgeDocument.is_public.is_(True), KnowledgeDocument.is_verified.is_(True))
        .order_by(KnowledgeDocument.verified_at.desc())
        .limit(200)
    ).all()
    passages: list[tuple[KnowledgeDocument, str, Counter[str]]] = []
    for document in documents:
        actual_digest = hashlib.sha256(document.content.encode("utf-8")).hexdigest()
        if actual_digest != document.content_sha256:
            continue
        for passage in _SENTENCE_BREAK.split(document.content):
            passage = passage.strip()
            passage_tokens = Counter(_tokens(passage))
            if passage and terms.intersection(passage_tokens):
                passages.append((document, passage, passage_tokens))
    if not passages:
        return []

    document_frequency = Counter(
        term for term in terms
        for _doc, _passage, counts in passages
        if counts.get(term, 0) > 0
    )
    average_length = sum(sum(counts.values()) for _doc, _passage, counts in passages) / len(passages)
    ranked: list[tuple[float, KnowledgeDocument, str]] = []
    for document, passage, counts in passages:
        length = max(sum(counts.values()), 1)
        score = 0.0
        for term in terms:
            frequency = counts.get(term, 0)
            if not frequency:
                continue
            df = document_frequency[term]
            inverse_frequency = math.log(1 + (len(passages) - df + 0.5) / (df + 0.5))
            score += inverse_frequency * (frequency * 2.2) / (
                frequency + 1.2 * (0.25 + 0.75 * length / max(average_length, 1))
            )
        ranked.append((score, document, passage))

    ranked.sort(key=lambda item: (-item[0], item[1].id))
    seen_documents: set[str] = set()
    results: list[dict] = []
    for score, document, passage in ranked:
        if document.id in seen_documents:
            continue
        seen_documents.add(document.id)
        results.append({
            "document_id": document.id,
            "title": document.title,
            "language": document.language,
            "passage": passage,
            "source_label": document.source_label,
            "source_uri": document.source_uri,
            "content_sha256": document.content_sha256,
            "synthetic": document.synthetic,
            "relevance_score": round(score, 4),
        })
        if len(results) >= limit:
            break
    return results
