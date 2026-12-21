# Matir Hat release checks · 21 December 2026

**Public launch is on hold.** The current build runs locally. This record covers a disposable development installation. The public deployment and provider accounts were left unchanged. Older status pages describe earlier revisions.

## What works locally

- Run [the launcher](../Start%20Matir%20Hat.cmd) from the project folder. It uses a temporary database at [127.0.0.1:4187](http://127.0.0.1:4187/), with fictional records, auto-approved buyers and no external messaging. Closing the process discards the demo. Sample role credentials appear in its terminal.
- Choose the guided sale on the farmer dashboard or use Voice. Review the area, quantity, price basis and buyer, then explicitly submit. The original short form remains available. The buyer confirms or disputes the record. Both participants can inspect role and time in the transaction history. The progress check covers the audit chains associated with that sale and its lot.
- Community supports moderated posts and comments, likes, flagged text, photos with metadata removed, share previews, reports and appeals. Review the first submissions from a separate moderator account. Public aliases and text screening reduce disclosure risk. Reviewers must still check free text and images for identifying content. Community data does not drive Radar.
- Browser speech recognition requires consent. [Text evaluation](voice/EVAL.md) covers 148 samples. Native support depends on the device. Four Bangla and English policy pages remain labelled drafts. [Questions for review](legal/OPEN_QUESTIONS.md) are tracked separately.
- The installable web app stores public prices with timestamps and the application shell. It queues confirmed sales, comments and likes by account for replay when the app is open. Moderation, confirmations, authentication and private data require a connection. Images bypass offline caching to respect takedowns. The [data map](privacy/DATA_MAP.md) describes local storage and retention.

## Verification evidence

| Check | Local result |
|---|---|
| PostgreSQL | Disposable server, Alembic head → base → b1173e80aa09, 358 passed including concurrency |
| SQLite | 353 passed, 5 PostgreSQL-specific skips |
| Backup job | One separate test passed using a fake encrypted file and mock storage, including an incomplete upload |
| Web | 156 Vitest checks passed. Production build and lint passed. Initial JavaScript 133.89 kB gzip |
| Browser | 16 Chromium checks plus 2 signed test inbox flows passed at 375 px. Includes offline launch on a first price visit, single sale replay, confirmation, progress, notifications, privacy and account recovery. The gateway failure test and brand fixtures use request interception with service workers blocked. Offline tests run the built worker. A separate six-run check of profile changes, reload, cancellation of erasure and global sign-out passed with distinct accounts. |
| Providers | Twilio and Resend request contracts tested with mocked responses. Phone and email signup, recovery and logout used a loopback receiver. No live delivery or cost measurement. |
| Production data | Startup validation rejected a synthetic price fixture in the production-mode test. Staff authenticator and recovery code replay tests passed. |
| Local restore | `python tools/restore_drill.py` restored a quiescent SQLite snapshot and verified integrity, foreign keys, the synthetic identity and its audit record in 0.028 s. Zero lost writes in this fixture. Hosted RPO and RTO remain unknown. |
| Public reads | k6 2.4.0 against local SQLite, 3 virtual users for 15 s, 252/252 valid JSON responses, p95 27.95 ms. [Scenario](../tests/load/public.js) covers health, a synthetic price and the empty public feed. This excludes WAN latency, concurrent writes and staging infrastructure. |

## Mobile Lighthouse

Local Chromium, Lighthouse 13.9.1, mobile simulation with the compressed demo. Measurements were taken before the final timestamp display, update notification and session cancellation changes. Browser and build checks cover those changes separately. Results vary with CPU contention. The first market run during optimisation scored 75, then the three successive runs in the last audit scored 98. Only public routes were measured.

| Route | Performance | Accessibility |
|---|---:|---:|
| Home | 98 | 100 |
| Market | 98 | 100 |
| Community | 95 | 100 |
| How it works | 99 | 100 |
| Login | 98 | 98 |
| Register | 98 | 98 |

## Evidence needed before promotion

1. Use [the operator runbook](runbooks/deploy.md) and `python -m app.release_check` in backend with the target environment. Missing production items include PostgreSQL, private storage, Redis, independent identity keys, origins, delivery credentials and sender identities, budget and support contact. Supply an always-on worker. Verify health, readiness and migrations for the exact staged revision. Keep demo and production separate.
2. Complete G2 using an authorised physical Bangladesh number and mailbox. Include refresh, global logout, erasure and audit verification. SMS retries after ambiguous provider responses can duplicate messages. Monitor receipts, quotas and spend.
3. Repeat G3 and G4 on staging with separate participants and moderators. Check pending reminders, approval queues and appeal handling. Complete the real speaker study for G5 and an installed-device audit for G6. Local automated coverage does not establish field accuracy or operational readiness.
4. For G7 schedule and monitor encrypted backups, validate restore and rollback on a throwaway host, and measure a realistic staging workload. Complete the security assessment, incident paging, on-call roster, moderation training, support publication and policy review. Follow the [launch checklist](agent/MASTER_PROMPT.md#179-launch-checklist-gono-go) before opening a restricted pilot.
5. No production calibration, market impact or legal approval has been established. Do not infer a violation from a market signal or community report.
