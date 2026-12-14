## Summary

Adds two new public pages to SwachchhoHat:

1. **`/trend` — দামের ধারা (price trend graph)**. A Recharts area + line chart
   showing the recorded price history for a chosen upazila and time window. The
   band is the daily minimum-to-maximum range; the line is the daily average.
2. **`/community` — কমিউনিটি আলোচনা (open community space)**. A shared space
   where every participant can open a thread, reply, and read the discussion.
   Threads can be filtered by topic.

Both are linked from the site header navigation.

## Backend

### New models
- `DiscussionPost` — title, body, author, category, optional district/upazila/crop.
- `DiscussionComment` — reply on a thread.

New migration `a1b2c3d4e5f6` creates `discussion_posts` and
`discussion_comments`. It chains onto `c3d5e7f9a1b2`, the merge revision that
already unifies the `develop` and `main` migration chains.

The branch also carries in `b2c4d6e8f0a1` and `c3d5e7f9a1b2`, which were
missing from `develop` and are required for the Alembic chain to resolve. A
local database stamped with `c3d5e7f9a1b2` could not run `alembic upgrade head`
without them.

### New endpoints
| Method | Path | Auth |
|---|---|---|
| `GET` | `/api/v1/discussion/posts` | any signed-in participant |
| `POST` | `/api/v1/discussion/posts` | any signed-in participant |
| `GET` | `/api/v1/discussion/posts/{post_id}` | any signed-in participant |
| `POST` | `/api/v1/discussion/posts/{post_id}/comments` | any signed-in participant |
| `GET` | `/api/v1/prices/trend` | public |

The trend endpoint is public because it exposes only aggregate prices that are
already public on the market page. It returns one point per day with
`minimum`, `maximum`, `average`, `observation_count`, `source_label` and a
`simulated` flag, plus `is_forecast: false` to make the descriptive (not
predictive) nature explicit in the payload.

### Design notes
- **Open to everyone, still accountable.** Every authenticated role (farmer,
  buyer, moderator, authority, admin) can post and reply. Authors are attributed
  by name and role, but phone numbers are never exposed — a test asserts the
  number does not appear in the list response.
- **Audit trail.** Post creation and comment creation both call `record_event`,
  so threads are traceable through the existing hash-chained audit log.
- **Input validation.** Titles and bodies are stripped and rejected when blank;
  title is capped at 160 characters, body at 4000, comments at 2000.
- **Day bucketing is timezone-safe.** SQLite returns naive datetimes and
  `sale_date` is a `date` column, so the endpoint compares calendar days rather
  than instants and normalises aware/naive timestamps before bucketing.
- **Only confirmed sales count.** Pending or disputed transactions are excluded
  from the trend series, so the graph reflects settled prices only.

## Frontend

- `src/charts/PriceTrendChart.tsx` — new Recharts component (area band + average
  line), reusing the existing `ChartCard` / `ChartTooltip` primitives and the
  shared chart colour and Bangla date formatters.
- `src/charts/types.ts` — new `TrendPoint` type.
- `src/pages/TrendPage.tsx` — upazila and window selectors, the chart, and a
  per-day summary list.
- `src/pages/CommunityPage.tsx` — post composer, category filter, thread list
  with inline replies.
- `src/App.tsx` — `/trend` and `/community` routes plus header links.

The community page shows a "log in to take part" panel to signed-out visitors
and hides the composer, rather than failing the request. Posts are read from the
existing `sessionStorage` token and sent with the same `Bearer` helper the rest
of the app uses.

## Verification

- Backend suite from the repository root: **122 passed, 5 skipped**
  (15 of those are the new `backend/tests/test_discussion_and_trend.py`)
- Frontend production build: **passed**
- Frontend lint: **0 warnings, 0 errors**
- Live API: `/api/v1/health` → `{"status":"alive"}`; `/api/v1/prices/trend` →
  200 with 30 data points; `/api/v1/discussion/posts` without a token → 401
- Live end-to-end against the running backend: register → create post → comment
  → read thread → list → a second role (buyer) reads the same thread and
  replies. All steps returned 201/200.
- Frontend dev server: `/src/main.tsx`, `/src/App.tsx`, `/src/pages/TrendPage.tsx`,
  `/src/pages/CommunityPage.tsx` and `/src/charts/PriceTrendChart.tsx` all
  transform with HTTP 200; `/trend` and `/community` both serve 200 with an
  empty Vite error log.

### Bug found and fixed during development

Appending the new endpoints split the existing `appeal_case` function in
`backend/app/api.py`: its validation and insert tail was orphaned below the new
`price_trend` return statement and became unreachable dead code. This was caught
because `test_dispute_case_evidence_decision_and_appeal_lifecycle` then failed
with a 404. The function has been restored and the full suite passes. The
`api.py` diff for this feature is now purely additive.

## Notes for reviewers

- `develop` and `main` carry different frontend generations. `develop` holds the
  larger role-based workspace UI and has no frontend test suite or
  `vitest.config.ts`; `main` holds the guided-demo UI with the Vitest and
  Playwright suites. This feature stays entirely within `develop`'s generation
  and adds no new frontend dependencies.
- Untracked scratch files (`.vscode/`, `life_cycle_plan.md`,
  `logical_plan_implementation.md`) are intentionally excluded.
