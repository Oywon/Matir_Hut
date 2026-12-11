## What this changes

Two fixes that were needed to run the project locally, both found by actually starting the stack rather than by reading the code.

1. **`backend/app/core/config.py`** — `Settings` now ignores environment variables it does not model, so the backend starts with the repository's own `.env`.
2. **`npm install`** — installs `recharts`, which is already declared in `package.json` but was missing from `node_modules`, so `npm run build` failed.

## Why

### 1. The backend would not start

`backend/.env` declares variables that the application reads directly with `os.getenv` where they are used — `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `OLLAMA_TIMEOUT_SECONDS`, `EVIDENCE_S3_REGION`, the S3 and webhook settings. `Settings` only modelled six of them, and `pydantic-settings` rejects undeclared variables by default:

```
ValidationError: 4 validation errors for Settings
db_pool_size
  Extra inputs are not permitted [type=extra_forbidden, input_value='2', ...]
db_max_overflow
  Extra inputs are not permitted [type=extra_forbidden, input_value='0', ...]
ollama_timeout_seconds
  Extra inputs are not permitted [type=extra_forbidden, input_value='20', ...]
evidence_s3_region
  Extra inputs are not permitted [type=extra_forbidden, input_value='us-east-1', ...]
```

The module raised at import time, so **every** command failed — the API, the seeder, the MCP server, and `pytest` when run from `backend/`. The test suite only passed because `backend/tests/conftest.py` sets `DATABASE_URL` and `SECRET_KEY` before importing the app, and because `test_swachchhohat.db` happened to be the working directory when it ran.

The fix matches how the code is actually written: `Settings` models the handful of values it needs as attributes, and everything else is read with `os.getenv` at the point of use.

### 2. The production build failed

`recharts` is declared in `package.json` (`^3.11.3`) but was not present in `node_modules`, so `tsc -b` failed on the chart components added to `develop`:

```
src/charts/FairPriceCorridorChart.tsx(11,8): error TS2307: Cannot find module 'recharts' or its corresponding type declarations.
src/charts/LotAgeDistributionChart.tsx(11,8): error TS2307: Cannot find module 'recharts' or its corresponding type declarations.
src/charts/PriceSpreadChart.tsx(9,8): error TS2307: Cannot find module 'recharts' or its corresponding type declarations.
src/charts/DeclaredVsActualReleaseChart.tsx(68,33): error TS7031: Binding element 'payload' implicitly has an 'any' type.
...
```

The dev server hid this completely, because Vite does not type-check. `npm run build` is what the frontend CI workflow runs, so this would have failed there.

`package.json` and `package-lock.json` are **unchanged** by this PR — the dependency was already declared. This is a `npm install` on a fresh checkout, not a dependency change.

## How it was verified

The regression test was checked in both directions. With the fix reverted:

```
FAILED backend/tests/test_deployment_config.py::test_settings_ignore_environment_variables_it_does_not_model
1 failed, 6 passed in 0.45s
```

With the fix in place:

```
python -m pytest backend/tests/test_deployment_config.py -q
7 passed in 0.05s
```

Full backend suite:

```
python -m pytest backend/tests -q
73 passed, 5 skipped, 249 warnings in 55.53s
```

The 5 skips are the pre-existing PostgreSQL-only concurrency tests that run in CI. The baseline was `72 passed, 5 skipped`; this PR adds 1 test and no failures.

Frontend build:

```
npm run build
```

```
vite v8.3.8 building client environment for production...
✓ 2182 modules transformed.
dist/index.html                   0.77 kB │ gzip:   0.47 kB
dist/assets/index-CIf4mwlR.css   24.76 kB │ gzip:   6.48 kB
dist/assets/index-Du3Rt6lv.js   344.01 kB │ gzip: 104.67 kB
✓ built in 2.49s
```

Both servers were then started and checked over HTTP:

```
GET http://127.0.0.1:8000/api/v1/health   ->  {"status":"alive"}
GET http://127.0.0.1:8000/api/v1/ready    ->  {"status":"ready"}
GET http://localhost:5173/                ->  HTTP 200
GET http://localhost:5173/api/v1/health   ->  {"status":"alive"}   (through the Vite proxy)
```

The landing page was loaded in a browser and rendered the full Bangla app shell — header, hero, the three-step explainer, and the footer — with no error overlay.

Login was checked end to end through the Vite proxy for three roles:

```
login OK: farmer    -> role=farmer
login OK: moderator -> role=moderator
login OK: admin     -> role=admin
```

And the role-gated endpoints answered correctly:

```
GET /api/v1/moderation/radar   -> flags=0  calibration="heuristic thresholds; not statistically validated"
GET /api/v1/moderation/cases   -> cases=0
GET /api/v1/notifications      -> notifications=0
```

The live data endpoints returned real seeded values:

```
GET /api/v1/public/market-summary?district=Faridpur&crop=onion
  -> suppressed=false, groups=1, average_price_per_kg=45.0

GET /api/v1/prices/fair-range?district=Faridpur&upazila=Faridpur Sadar&crop=onion
  -> minimum=38.24, maximum=42.26, simulated=true
```

## What is in the PR

| Path | Change |
|---|---|
| `backend/app/core/config.py` | `extra="ignore"` on the settings model, with a comment saying why |
| `backend/tests/test_deployment_config.py` | Regression test for the settings behaviour |

No other file changes. `package.json` and `package-lock.json` are untouched.

## Design notes

- **The fix is in `Settings`, not in `.env`.** Removing the variables from `.env` would have hidden the problem for anyone whose environment sets them, and would have meant the app still crashes on any deployment that sets a pool size or an S3 region. Ignoring undeclared values fixes the class of problem rather than one instance of it.
- **The regression test passes the undeclared values in directly** rather than relying on the developer's `.env`, so it fails on a machine without one.

## Contract impact

- [x] No API / schema change
- [ ] API or schema change — needs approval from everyone affected

No endpoint, table or response shape changes. The only behavioural difference is that the application now starts when the environment contains settings it does not model.

## Checklist

- [x] Tests added for new behaviour
- [x] Full test suite passes
- [x] No secrets, `.env`, or real personal data committed
- [x] Simulated data is labelled as simulated
- [x] No accusatory wording
- [x] Public-facing output shows aggregates only, never names

## Review notes

**This touches `backend/app/core/config.py`, which is Oywon's folder.** It is a two-line change and the reason is spelled out above, but it should be his call. If he would rather solve it differently — for example by declaring all the settings the app reads on `Settings` instead of reading them with `os.getenv` at the point of use — the regression test still applies and only the one-line fix changes.

The `recharts` half needs no review: the dependency was already declared and locked. It only needed `npm install` on a checkout where `node_modules` was stale.
