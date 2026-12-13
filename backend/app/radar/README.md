# Market intelligence

The API is mounted under `/api/v1`. The original fair-range and moderation routes serve existing app clients.

| Endpoint | Behavior |
| --- | --- |
| `GET /prices/fair` | Uses `upazila`, optional `district`, `date`, `crop` and `offer`. Returns the range, exact calculation components, provenance and the optional offer comparison in BDT per ton. |
| `GET /lots/{id}/passport` | Participant or reviewer timeline with audit verification. The transaction-scoped equivalent is `GET /transactions/{id}/passport`. |
| `POST /lots/{id}/passport/share` | The lot owner publishes an opaque share code. The publication is recorded in the existing audit ledger. |
| `GET /public/passport/{code}` | Published stages, elapsed days and verification status. Identifiers, actor details, dates, quantities and geography are omitted. |
| `GET /simulation/impact` | Modelled daily price curves, counters and assumption bounds for a district; accepts transient parameter overrides. |
| `GET /prices/series` | Returns daily aggregated BDT/kg ranges by source, upazila and market level. Filter with district, upazila, crop, start, end, level and simulated. |
| `GET /public/summary` | Applies the existing contributor count, quantity and price coarsening to either real or simulated confirmed lots. |
| `GET /public/indicators` | Publishes price-based market signals and their sources. Named evidence and buyer volumes are restricted to reviewers. |
| `POST /internal/ingest/run` | Accepts a multipart CSV file authenticated by `X-Internal-API-Key`. Validation and persistence are all-or-nothing. |
| `POST /internal/radar/run` | Recomputes alerts for the current Dhaka date. Uses the same internal key. |
| `GET /alerts`, `GET /alerts/{id}/evidence` | Reviewer queue and hash-verified evidence snapshots and history. |
| `POST /alerts/{id}/decision` | Saves a neutral note and an explicit explained, watch or escalate choice. Only an escalation produces red. |
| `POST /alerts/{id}/appeal` | A buyer can appeal the linked resolved case for their lot. This uses the existing case appeal and review flow. |

The fair range uses the most recent matching farm-gate observations within 30 Dhaka calendar days, or operator-entered local market observations when those are all that is available. When the observed series is missing, the range uses production cost plus margin. Historic requests use observations available by the requested date and the current version of the cost and weight inputs.

Runtime config revisions manage `fair_price_cost_weight`, `spread_ratio_limit`, `normal_storage_days`, `declared_storage_extra_days`, `release_gap_days`, `buyer_hhi_limit`, and `price_velocity_limit`. The initial pilot settings are version 0. Age screening remains unevaluated until an administrator supplies a clearly marked placeholder; the development seed supplies one. Price spread compares farm-gate and retail on the latest paired date. Velocity compares median daily retail prices across successive seven-day windows. HHI uses confirmed quantities over 30 days with at least five contributing farmers.

Alert snapshots and reviewer decisions use the existing append-only ledger. The scheduler retains an episode's opening evidence and appends a new snapshot when the fired rules or their config versions change. A clear or renewed review is auditable. Lot alerts can be referred to the existing appealable moderation case workflow.

Holding priority uses the number of fired age, district buyer share and retail-to-farm-gate ratio signals. Two signals enter the holding queue, and three receive high priority. The historical Holding Lens provides context only. Both MCP entry points use a read-only transaction on PostgreSQL and SQLite query-only mode. Set `MCP_DATABASE_URL` to a PostgreSQL login with `SELECT` privileges for an independent database permission boundary.

## Import a price series

Send a UTF-8 CSV with this header.

```csv
date,crop,district,upazila,market,level,price_low,price_high,unit,source,is_simulated
```

Dates use YYYY-MM-DD. Prices use BDT per selected unit, with ASCII or Bangla digits. Units are `kg`, `maund` (37.324 kg), `tonne` (1,000 kg) and `quintal` (100 kg). Levels are `farm_gate`, `wholesale` and `retail`. Set `is_simulated` to `true` or `false` and include the publisher or fixture name in `source`. The maund conversion follows [Bangladesh Bank’s weights and measures reference](https://www.bb.org.bd/pub/monthly/econtrds/etjun25.pdf#page=135). Identical imports are safe to retry. Conflicting values for an existing source, date, market and level reject the entire batch. The range endpoints use paired rows in the existing observation table so the current migration chain is sufficient.

```sh
curl --fail-with-body -H "X-Internal-API-Key: ${INTERNAL_API_KEY}" \
  -F "file=@prices.csv" http://localhost:8000/api/v1/internal/ingest/run
curl --fail-with-body -X POST -H "X-Internal-API-Key: ${INTERNAL_API_KEY}" \
  http://localhost:8000/api/v1/internal/radar/run
```

Schedule the run after a successful ingest. See the [synthetic seed](../../../data/synthetic/README.md) and the [back-test](../../../evals/backtest/README.md) for reproducible examples.
