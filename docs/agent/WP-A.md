# Accounts and profiles · 2026-12-21

## Current result

The account implementation is on wp-a/identity-storage. G2 remains open. The protected develop deployment verified for G1 runs 7565ed0. No schema, provider settings or application code from this branch has been applied to it.

1. Farmers, buyers and consumers can register with a Bangladesh phone number or email.
2. Users can edit an alias, upload a private image and choose privacy settings.
3. Users can list devices, sign out remotely and request or cancel erasure.
4. Reviewers can assess buyers before purchases are confirmed. Administrators can assign staff roles.
5. Demo accounts and sample prices stay in an isolated local database.

## Evidence on this machine

| Check | Measured result |
|---|---|
| PostgreSQL 17.12 on loopback with a disposable cluster | 176 passed including concurrent refresh, sales, releases, expiry and audit tests |
| PostgreSQL migrations | Fresh upgrade to 97ad13ea281b, downgrade to base and re-upgrade passed |
| SQLite, Python 3.11 | 171 passed, 5 PostgreSQL-only skips, 87% app statement coverage, one rounded point below the 88% WP-0 reading |
| Test-only signed SMS receiver | Bangla phone input, registration, code verification, password recovery, login, reload and logout passed in Chromium |
| Playwright | 11 general checks and 1 verification flow passed at 375 px. English and Bangla axe checks cover public pages, account settings and role dashboards. No serious or critical findings in those checks |
| Vitest, lint, contract and build | 6 passed, oxlint and selected Ruff checks clean, generated OpenAPI client refreshed. JS entry 115.58 kB gzip |
| Demo | Local readiness returned 200. Visually checked a phone-size profile and desktop price view |

Reproduce with the setup in README and [session notes](../security/SESSIONS.md). Run `python -m pytest -q` from backend only on a disposable test database. Use TEST_DATABASE_URL for the PostgreSQL suite. Test fixtures rebuild the schema. Run `npm run api:generate`, `npm test`, `npm run lint`, `npm run build`, and `npm run test:browser` at the project root. Set CHROMIUM_PATH for an existing headless Chromium executable. The signed test inbox binds to loopback and receives no real messages.

## Remaining evidence

The develop preview did not list SMS or email webhook credentials, FIELD_ENCRYPTION_KEY or PEPPER_KEY. Configure these independently via a private secret store, set a positive SMS budget, deploy the migrated API and run the worker against the same isolated staging database. Verify delivery on a physical phone with an authorized test recipient, rotate, log out everywhere, complete erasure and verify the chain there. No actual phone delivery, hosted erasure, independent review, auth fuzz report or production rollout is claimed.

The browser demo deliberately omits real messaging and uses pre-approved test buyers. The hosted review path always requires approval. Daily budgets use SQL counters. Distributed rate limits, automatic backfill for inactive legacy accounts, historical text review and hosted release gates remain open. Staff MFA and later local work are covered in the [release report](../PRODUCTION_READINESS.md). See [delivery sequence](MASTER_PROMPT.md#74-exit-gates-do-not-start-the-next-wp-until-the-gate-passes).
