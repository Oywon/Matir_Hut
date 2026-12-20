# WP-0 verification · 2026-12-21

The audit and implementation plan are in [AUDIT.md](AUDIT.md). G0 passed with the squash of #28, #27 and #26 into develop at c4c4117. The [backend checks](https://github.com/Oywon/Matir_Hut/actions/runs/50664895547) passed on PostgreSQL (152), SQLite (147 plus five PostgreSQL-only skips) and Compose. The [web checks](https://github.com/Oywon/Matir_Hut/actions/runs/50664895574) passed. The integrated file tree matched the reviewed branch. Staging readiness is tracked separately under G1.

## Local checks

Use Node 24 and Python 3.11. Install backend/requirements.txt, run npm ci at the repository root and npm ci --prefix tools/contract. TypeScript 5 is isolated there because openapi-typescript 7 requires it. The web application continues using TypeScript 7.

- Run python -m pytest -q from backend. PostgreSQL concurrency tests require an isolated disposable TEST_DATABASE_URL. The fixture drops tables.
- Run npm run api:generate and check git diff --exit-code -- src/api.generated.ts.
- Run npm test, npm run lint and npm run build. Three Vitest checks passed. The entry JavaScript measured 110.90 kB gzip against a baseline of 104.67 kB. The web font is served locally.
- SQLite baseline 80188de measured 91 passed and 5 skipped with 87% statement coverage. The updated branch measured 146 passed and 5 skipped with 88% coverage, a gain of one rounded percentage point using pytest-cov on app.
- Install Chromium with npx playwright install chromium. Run npm run test:browser after building. The harness starts a temporary migrated SQLite API and local preview. CHROMIUM_PATH can point to an existing headless Chromium.
- Ten browser checks passed locally at 375 px. Nine use controlled fixtures to check both languages, heading and brand changes, console errors, width and axe serious/critical findings. One uses actual login, a lost response, a sale retry and repeated buyer confirmation. The live API receives both submissions.
- SQLite migration 78b4f0c963ea passed upgrade, downgrade one revision and re-upgrade against a disposable database.
- GitHub Actions ran [API foundations](https://github.com/Oywon/Matir_Hut/actions/runs/50661754640) and [policy](https://github.com/Oywon/Matir_Hut/actions/runs/50662096235). These checks cover PostgreSQL, SQLite and Compose.

## Delivery boundaries

Brand data comes from the server config endpoint with build-time defaults. The mounted web routes use bilingual catalogues for their main copy and problem responses. Raw source text, existing backend notices, enum values and older unmounted demo components can still contain single-language content. The scanner is an initial review filter. No measured community precision or recall is available.

The policy table defines buyer approval and escalation permissions. Persistent approval, staff MFA, deletion, actual read-only database grants, EXIF processing, retention and user pseudonyms remain later packages. No Lighthouse, staging, real-device or real-SMS result is claimed here.

## User summary

- The interface opens in Bangla and can switch to English.
- Simulated prices are labelled.
- Failures show a translated message and a request reference when available.
- Retried sales keep their original submission key.
- Review tools use restricted database transactions.
