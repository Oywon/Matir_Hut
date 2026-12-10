# Project status

Updated: 2026-12-10

## Oywon masterplan follow-up

Implemented locally on `be/audit-internal-jobs`, based on `origin/main`: internal-key protected expiry job endpoint; database-enforced append-only audit events plus admin/CLI chain verification; versioned admin configuration and price inputs; CSV lot-import preview/confirmation; transaction idempotency; and the masterplan `/lots` route aliases. Added migrations, regression tests, environment configuration, and integration documentation. Changes are not pushed.

Local verification is recorded in `BACKEND_PROGRESS.md`. Production deployment and live provider verification remain unperformed because production credentials/services are not configured; Docker is unavailable in this local environment.

## Implemented and locally testable

- React + TypeScript + Vite public landing page and market-price view.
- FastAPI + SQLAlchemy API with SQLite development support and PostgreSQL production support.
- Argon2 password hashes, signed bearer tokens, role/ownership checks, rotating hashed refresh sessions, logout/replay revocation, production phone verification, password recovery, and persisted request throttles.
- Alembic-managed schema, PostgreSQL CI, and concurrency coverage for audit writes, transaction confirmation, inventory release, and expiry workers.
- Decimal-based explainable cost-plus fair-price ranges with source-labeled production costs and market observations.
- Farmer sale submission, buyer-only confirmation/dispute, inventory declarations/releases, expiry handling, notifications, and hash-linked audit history.
- Explainable heuristic Radar, moderator cases, evidence metadata and appeals, private S3-compatible binary evidence routes, and checksum-covered review packages.
- Privacy-thresholded public market summaries with adversarial small-group coverage.
- Administrator-published source documents, integrity-checked lexical retrieval, optional local Ollama generation, and a separate read-only MCP server.
- Optional signed n8n notification and SMS webhook adapters; explicitly synthetic development seed data.
- Docker Compose for PostgreSQL/API/MCP, GitHub Actions backend CI, Swagger/OpenAPI, and frontend integration documentation.

## Remaining work - do not represent as production-ready

- Production provider setup and validation for PostgreSQL, S3-compatible storage, SMS webhooks, secrets, CORS origins, and deployment settings. No production deployment has been performed.
- Local tests mock SMS and object storage. Live provider delivery and deployed object-store policy have not been verified.
- Provider-side evidence malware scanning and retention/lifecycle policies remain external deployment tasks.
- Radar thresholds are heuristic and not statistically calibrated. Operational use requires appropriate reviewed data and continued human review.
- Public aggregates have threshold and differencing tests but still need broader privacy and disclosure-risk review.
- Retrieval is lexical over administrator-provided sources. Document-file ingestion, pgvector, multilingual embeddings, hybrid retrieval, reranking, and scored RAG evaluation remain unimplemented.
- Expand metrics/tracing, API versioning/deprecation policy, runbooks, backup/restore checks, and production incident validation.
- Frontend unit/browser/accessibility tests and responsive verification are outside the current backend CI coverage.

## Remaining sequence

1. Configure and validate production PostgreSQL, SMS delivery, object storage, secrets, and deployment settings without committing credentials.
2. Complete provider-side evidence policies and test against a provisioned S3-compatible bucket.
3. Continue adversarial privacy/security review and expand backend integration coverage.
4. Evaluate lexical RAG against a reviewed corpus; add ingestion/vector retrieval only with source provenance and measured evaluation.
5. Calibrate Radar only when a reviewed labeled dataset exists; preserve the human review boundary.
6. Complete production operations documentation, backup/restore checks, and deployment preparation. Production deployment remains a separate explicit action.
