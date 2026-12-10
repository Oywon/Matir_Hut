# Frontend integration guide

## Local setup

Run the backend from `backend/` with `uvicorn app.main:app --reload`. The API is rooted at `/api/v1`; Swagger UI is at `/api/docs` and the OpenAPI document is at `/api/openapi.json`. The Vite app can call same-origin `/api/v1` through its configured development proxy.

The read-only MCP server runs separately with `python -m app.mcp_server` and listens at `http://127.0.0.1:8766/mcp`. It exposes `get_fair_price_range`, `get_public_market_summary`, and `search_verified_sources`. All tools carry read-only annotations and query only price guidance, privacy-filtered aggregates, or published source documents. `docker compose up --build` starts MCP alongside the API and PostgreSQL. For a public hostname, set `MCP_ALLOWED_HOSTS` to exact `host:port` values and `MCP_ALLOWED_ORIGINS` to trusted browser origins.

For auth, call `POST /auth/register` or `POST /auth/login`, then send `Authorization: Bearer <access_token>` on protected requests. Access tokens expire after `ACCESS_TOKEN_EXPIRE_MINUTES`. Successful login and development registration also return an opaque refresh token. Send it to `POST /auth/refresh` to rotate it and receive a new token pair. Refresh sessions expire after 30 days of inactivity and have a 90-day absolute lifetime; refresh-token reuse revokes the user's sessions. Logout and password reset revoke all refresh sessions and access tokens. Keep refresh tokens in the frontend's protected credential store and never put them in URLs or logs. Public fair-range and market-summary reads do not require a token.

## Current API groups

- `GET /health` (liveness) and `GET /ready` (database readiness)
- `POST /auth/register`, `POST /auth/phone-verification/request`, `POST /auth/phone-verification/confirm`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password-reset/request`, `POST /auth/password-reset/confirm`, `GET /users/me`, `GET /buyers`
- `GET /prices/fair-range?district=...&upazila=...&crop=onion`
- `PUT /admin/prices/cost-input` (admin-managed cost, margin, range, source label; synthetic by default)
- `POST /admin/prices/observations` (append source-labeled market observation; synthetic by default)
- `POST /transactions`, `GET /transactions`, `POST /transactions/{id}/confirm`
- `POST /lots/bulk/preview` and `POST /lots/bulk/confirm` (CSV preview, row errors, and buyer-pending creation)
- `GET /transactions/{id}/history` (participant/admin/moderator audit history with a chain-integrity flag)
- `POST /maintenance/transactions/expire-pending` (admin-triggered 48-hour expiry; operators can also schedule `python -m app.expire_transactions`)
- `POST /internal/jobs/unconfirmed-lots` (scheduler-only 48-hour expiry using `X-Internal-API-Key`)
- `GET /admin/audit/verify` (admin-only verification of all audit chains; CLI: `python -m app.verify_audit`)
- `GET/PUT /admin/config` (admin-only versioned thresholds and placeholder management; fair-price cost inputs also carry a version)
- `GET /inventory/lots`, `POST /inventory/lots/{id}/declaration`, `POST /inventory/lots/{id}/movements`, `GET /inventory/lots/{id}/history`
- `GET /notifications`
- `POST /notifications/{id}/read`
- `GET /public/market-summary?district=...&crop=onion`
- `GET /moderation/radar` (moderator, authority, or admin)
- `POST /moderation/cases`, `GET /moderation/cases`, `POST /moderation/cases/{id}/evidence`, `POST /moderation/cases/{id}/evidence-files`, `GET /moderation/evidence-files/{file_id}/download`, `POST /moderation/cases/{id}/decision`
- `GET /moderation/cases/{id}/evidence-package` (moderator/admin review bundle with evidence and audit-chain verification)
- `POST /moderation/cases/{id}/appeal`, `POST /moderation/cases/{id}/appeal/decision`
- `POST /knowledge/documents`, `POST /knowledge/documents/{id}/publish` (admin verifies/publishes source-linked material)
- `GET /assistant/answer?question=...&top_k=5` (retrieval-only, exact source excerpts)

MCP clients connect to the Streamable HTTP server at `http://localhost:8766/mcp`. MCP is a separate process from the REST API.

The OpenAPI document is authoritative for field types and status codes. Amounts use decimal strings in JSON. Dates use ISO 8601. A transaction creates inventory only after the assigned buyer confirms it. Disputes require a reason. A lot must be declared before stock movements can be recorded.

## Transaction screen example

1. Authenticate with `POST /api/v1/auth/login` using `{ "phone": "+8801700000001", "password": "<development password>" }`. Keep the returned `access_token` in the frontend's existing auth mechanism and send it as `Authorization: Bearer <token>`.
2. A farmer submits a sale with `POST /api/v1/transactions`:

   ```json
   {
     "buyer_id": "<buyer-user-id>",
     "crop": "onion",
     "quantity_kg": "120.500",
     "price_per_kg": "45.00",
     "district": "Faridpur",
     "upazila": "Faridpur Sadar",
     "sale_date": "2026-12-02",
     "notes": "Optional note"
   }
   ```

   A `201` response has `status: "pending"`. The buyer assigned in `buyer_id` is the only buyer who can respond.
3. The assigned buyer calls `POST /api/v1/transactions/{id}/confirm` with `{ "confirm": true }`. A `200` response with `status: "confirmed"` means a verified inventory lot is created. To dispute, send `{ "confirm": false, "reason": "..." }`; the reason is required and the response status becomes `disputed`.
4. The buyer fetches `GET /api/v1/inventory/lots`, then declares the lot with `POST /api/v1/inventory/lots/{id}/declaration`, for example `{ "purpose": "storage", "storage_location": "Faridpur warehouse", "expected_release_date": "2026-12-10" }`. Once declared, releases or losses can be recorded with `POST /api/v1/inventory/lots/{id}/movements`, for example `{ "movement_type": "release", "quantity_kg": "20.000", "note": "Market dispatch" }`.

For network-safe sale retries, send a unique `Idempotency-Key` header to `POST /api/v1/transactions`; the server stores only a keyed digest. CSV upload accepts `buyer_phone,crop,quantity_kg,price_per_kg,district,upazila,sale_date,notes`; preview reports each row's validation errors and creates no transaction. Confirm the returned `batch_id` within 30 minutes. Valid rows are created as `pending` and still require the assigned buyer's confirmation.

Moderation cases can be opened by moderators or admins for disputed transactions (`source: "dispute"`) or for a Radar/manual referral (`source: "radar"` or `"manual"`). Transaction participants and reviewers may add text/reference evidence while the case is open. Moderators record a reasoned decision; only resolved cases can be appealed by a transaction participant. An appeal can be decided once by a moderator. Binary evidence is accepted at `POST /moderation/cases/{id}/evidence-files` as multipart field `file` (PDF, JPEG, or PNG; max 4 MiB), validated by media type and file signature, and stored in a private S3-compatible bucket. The 4 MiB cap keeps multipart requests under the default Vercel Function request body limit; see [Vercel's function limits](https://vercel.com/docs/functions/limitations). The authenticated participant/reviewer can request a short-lived attachment URL with `GET /moderation/evidence-files/{file_id}/download`. Configure `EVIDENCE_S3_BUCKET`, region, and credentials; an optional endpoint supports S3-compatible services. Keep the bucket private and enable provider-side retention/access controls. Uploads are not malware-scanned by this service. Moderator/admin evidence packages include file metadata, case and transaction details, evidence, appeal state, audit-chain verification, and a deterministic SHA-256 checksum over the exported JSON. Transaction-level Radar flags include `moderation_case_id` when a case has been opened. Radar returns the threshold used for each applicable rule. These initial heuristics are uncalibrated screening rules, can flag legitimate activity, and always require human review.

Knowledge documents are private drafts until an admin publishes them. Publishing requires a source URI and marks that the source was reviewed. Retrieval searches only published/verified documents and returns cited excerpts with their content hash and synthetic-data label. The assistant is retrieval-only by default. To enable optional local generation, configure `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in `backend/.env`; Ollama receives only the question and retrieved public excerpts. In Docker, the configured URL must be reachable from the API container (for a host-installed Ollama, use `http://host.docker.internal:11434`). Generated text is returned only when every sentence's source markers map to retrieved citations. Provider failure or invalid citations falls back to retrieval-only evidence. No paid model or external source integration is required.

Optional n8n delivery uses `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET`; leave both unset to keep notifications in the database only. Run `python -m app.dispatch_notifications` from `backend/` on a scheduler to deliver pending notifications. Requests include an HMAC-SHA256 signature in `X-SwachchhoHat-Signature` and an `Idempotency-Key`; failed attempts retry after one minute up to eight times. Configure n8n to verify the signature and deduplicate by idempotency key. Production requires HTTPS for the webhook. The adapter sends notification content to that operator-configured endpoint.

In production, registration returns `202` with `verification_required: true`; it does not return a bearer token until the phone is verified. Call `POST /auth/phone-verification/confirm` with `{ "phone": "+8801700000001", "code": "123456" }`. To resend, call `/auth/phone-verification/request` with the phone. Local development registrations are auto-verified so teammates can work without an SMS provider. Verification codes expire after ten minutes, allow five attempts, are one-use, and newer codes invalidate earlier ones. Login is denied until production phone verification succeeds.

Account recovery uses `POST /auth/password-reset/request` with `{ "phone": "+8801700000001" }`, followed by `POST /auth/password-reset/confirm` with `{ "phone": "+8801700000001", "code": "123456", "new_password": "<new password>" }`. Responses do not reveal whether an account exists. Requests are limited to three per phone and twenty per client IP per hour; codes expire after ten minutes, allow five attempts, and succeed only once. A successful reset revokes prior access tokens. Configure `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_SECRET`; production requires HTTPS and a secret of at least 32 characters. The webhook receives JSON fields `request_id`, `purpose` (`phone_verification` or `password_reset`), `phone`, and `code`, plus the same HMAC-SHA256 `X-SwachchhoHat-Signature` and `Idempotency-Key` pattern. Return 2xx only after the SMS request is accepted. The backend never returns or logs the code. If delivery is unavailable, recovery request responses remain generic and no usable recovery code is saved; production registration fails without creating an account if verification delivery fails.

## Data and errors

Seeded prices and demo accounts are synthetic and for local development only. Price guidance is cost-plus-margin arithmetic, not an official or validated forecast. Public aggregates suppress groups below five distinct farmers; each farmer contributes only their earliest confirmed sale per upazila and at most 1,000 kg. The average is equally weighted by farmer and rounded to the nearest BDT 5; count and quantity are bands, not exact totals. The response identifies this contribution method. Radar outputs are screening flags and never automatic findings.

Expect standard HTTP errors: 401 for missing/invalid auth or incorrect credentials, 403 for role/ownership violations, 404 for missing records/configuration, 409 for conflicting state transitions, 422 for invalid input or insufficient stock, and 429 when login attempts exceed the configured rolling limits. A 429 login response includes `Retry-After`. Render `detail` as a user-facing error; do not rely on its exact prose.

## Local demonstration data

From `backend/`, run `python -m app.seed` with `APP_ENV=development`; it creates explicitly synthetic price examples and development-only demo accounts described in the root README. A random password is printed when accounts are first created; later runs do not reset existing passwords. `DEMO_PASSWORD` can be set in the local shell to choose a development-only password. Never use those accounts in deployed environments.
