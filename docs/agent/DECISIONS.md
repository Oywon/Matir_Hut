# Engineering decisions

## D-0001 · 2026-12-21 · WP-0 · Accepted

The owner designated the implementing agent as backend lead and requested strict gate order. Work proceeds from develop in an isolated worktree. Merge requires passing checks and reviews. Do not begin F1 while G0 is open.

## D-0002 · 2026-12-21 · WP-0 · Accepted

Keep APP_ENV=development as an alias of ENV=dev. Reject contradictory environment names. Keep the established 32-character random request identifier for clients depending on its length. Accept restricted inbound correlation IDs. Logs use route templates and omit user identifiers until the pseudonym mapping exists.

## D-0003 · 2026-12-21 · WP-0 · Accepted

Use additive revision 78b4f0c963ea on 6c9f4e2b8a15. All three tables start empty without backfill. For rollback use the older service with the new schema. Drop tables only during disposable database tests. No owner changes to existing tables.

The new sales, lot confirmation and declaration routes require UUID keys. Legacy transactions and inventory aliases still accept clients without keys. Before confirmation the transaction ID identifies the pending lot. After confirmation use the inventory lot ID for declarations. Cache successful responses by actor and key for 24 hours. Physical cleanup of expired records is planned for the retention worker. The outbox contains notification references only. The WP-0 worker probes the database without sending anything. Existing delivery remains independent.

## D-0004 · 2026-12-21 · WP-0 · Accepted

Use config for the public brand. Retain historical webhook signature headers for protocol compatibility. Keep existing Python package names, database URLs and npm project identity.
