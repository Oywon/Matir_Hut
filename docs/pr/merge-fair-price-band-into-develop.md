## Summary

Merges `feature/farmer-fair-price-band` into `develop` and resolves the single
conflicting file with a union of both sides' settings.

The merge adds a farmer-facing **cost floor** and **market band** shown next to
the fair-price range, backed by a new `market_band` service with a five-farmer
privacy threshold, plus a `setup_local` helper for one-command local setup.

## Conflict resolution

The only conflict was `backend/app/core/config.py`, where both branches edited
the same `model_config` block. Git's auto-merge silently dropped `develop`'s
`demo_mode`, `internal_api_key`, and `mcp_database_url` fields along with the
`demo_enabled` property, so a plain "accept theirs" would have broken demo mode
and the radar/MCP internal-key paths.

The resolution is a union that keeps every field from both sides:

- from `develop`: `mcp_database_url`, `internal_api_key`, `demo_mode`, the
  `demo_enabled` property, and the `DEMO_MODE requires APP_ENV=development`
  validator guard
- from `feature/farmer-fair-price-band`: the declared settings block
  (`db_pool_size`, `ollama_*`, `n8n_*`, `evidence_s3_*`, `sms_*`,
  `demo_password`) and `settings_customise_sources`, so real environment
  variables take precedence over `.env`

One ordering adjustment was required: the `INTERNAL_API_KEY` length check now
runs **after** the `DATABASE_URL` check, preserving the original error
precedence that `tests/test_workflows.py::test_production_rejects_ephemeral_sqlite_database`
asserts.

## Verification

- Backend suite from the repository root: **115 passed, 5 skipped**
- Backend suite from `backend/`: **107 passed, 5 skipped**
- Frontend production build: **passed** (`built in 2.70s`)
- Live API: `/api/v1/health` → `{"status":"alive"}`, `/api/v1/ready` →
  `{"status":"ready"}`
- `/api/v1/prices/fair-range` returns the new band: `cost_floor=40.25`,
  `market_band` min `15` / max `50`, `suppressed=false`
- Frontend dev server: `/src/main.tsx`, `/src/App.tsx` and `/market` all return
  HTTP 200 with an empty Vite error log
- No `develop` feature was dropped: the diff against `origin/develop` removes no
  settings fields or properties

## Notes for reviewers

- `develop` and `main` carry different frontend generations. `develop` holds the
  larger role-based workspace UI and has no frontend test suite or
  `vitest.config.ts`; `main` holds the guided-demo UI with the Vitest and
  Playwright suites. This merge stays entirely within `develop`'s generation.
- Untracked scratch files (`.vscode/`, `life_cycle_plan.md`,
  `logical_plan_implementation.md`) are intentionally excluded.
