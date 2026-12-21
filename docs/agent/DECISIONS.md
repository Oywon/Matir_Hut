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

## D-0005 · 2026-12-21 · WP-0 · Accepted

Group closely related tasks into three dependent review branches for the API foundation, access policy and web integration. Each builds on the preceding branch so web checks can exercise the actual API contract. Integrate in order and verify each resulting base before merging. The contract generator uses a separate locked TypeScript 5 toolchain because its peer requirement conflicts with the application compiler.

## D-0006 · 2026-12-21 · WP-0 · Accepted

The role matrix grants moderators case decisions and admins read access. Until escalated data is available, authority users cannot read the unfiltered Radar. MCP uses a dedicated connection pool with read-only transactions. A deployment-specific restricted role still needs F1 provisioning.

## D-0007 · 2026-12-21 · WP-0 · Accepted

The owner delegated the review choice. GitHub reports no mandatory reviewer or branch rule on develop or the two intermediate targets. Use implementation review and successful checks on each current head. No independent approval is claimed. Squash #28 into #27, then #27 into #26, then #26 into develop. This keeps the client and API together and avoids publishing intermediate contracts on develop. Verify the resulting file tree at each step. Respect any later rules or requested changes.

## D-0008 · 2026-12-21 · WP-A

Continue the isolated checkout and gate order. Record G1 at 7565ed0. Keep hosted staging and production unchanged during local implementation. The signed loopback inbox exercises delivery using a synthetic recipient. Physical phone verification remains a separate G2 requirement.

## D-0009 · 2026-12-21 · WP-A

Use nullable additions on users for one identity, a private thumbnail, buyer state, deletion deadline and a random pseudonym. Reuse refresh families for device sessions, existing challenge tables for distinct purposes and the audit chain for review history. Preserve old event digests, include the new actor fields in new digests and erase the mapping on deletion. Keep both old and new auth paths. Document the no-downgrade boundary after encrypted writes. Block automatic staff promotion from any active trading role.

## D-0010 · 2026-12-21 · WP-A

Use pre-approved fixtures only for earlier trading tests and the disposable demo. Keep ordinary signups pending by default. Exercise pending and suspended buyers separately. Use SQL counters and a worker-backed delivery option for persistent deployments. No public messaging provider or real recipient was used.
