# Matir Hat data map · WP-A

The table describes existing fields and intended retention. The worker processes account erasure. Evidence sanitisation and general retention jobs are pending. Treat this database as a development environment. Identity and free text can contain personal information. The API does not accept audio.

| Table | Fields | Purpose | Retention and deletion |
|---|---|---|---|
| feature_flags | key enabled updated_at | Service configuration | Until retired, no identity |
| login_attempts | id bucket_hash attempted_at | Throttling using keyed counters | Opportunistic expiry after a day on login failure |
| market_observations | id crop district upazila market price_per_kg source_label simulated observed_at | Local price context | Historical series, reviewed sources only |
| outbox | id topic dedupe_key payload status attempts next_attempt_at created_at sent_at | Delivery metadata, notification ID or temporary encrypted OTP | OTP ciphertext cleared at terminal status. Sent rows target 30 days, unresolved failures retained |
| production_costs | id crop district upazila cost_per_kg margin_rate range_rate source_label simulated updated_at | Cost guidance | Current per location, updated in place |
| community_entries | id author post parent title body category district chip state reason appealed created | Experiences, replies and review status | Wipe text and chip on erasure, retain tombstone |
| community_photos | id owner post content thumb created | Re-encoded community images | Removed on deletion, unattached uploads expire after one day |
| community_actions | entry actor kind reason active created | Reactions and report deduplication | Erased on account deletion |
| users | staff_totp staff_step recovery_hashes identity_hash identity_cipher pseudonym handle handle_changed_at district_id language show_district show_role verified_replies avatar buyer_status first_reviewer appealed delete_after deleted_at id name phone password_hash role phone_verified token_version created_at | Account, authentication and permissions | Seven-day grace then erase login identity, display name, profile, avatar and mapping. Existing phones migrate on login. Keep internal record keys |
| audit_events | actor_role actor_pseudonym id entity_type entity_id actor_id event_type occurred_at payload_json previous_hash event_hash | Chain integrity | Append only. Actor ID and historical payloads need privacy review |
| idempotency_records | actor_id key digest status response expires_at | Retry replay, including sale or declaration fields | 24 hour validity. Expired key replaced on reuse. Bulk purge pending |
| knowledge_documents | id title language content content_sha256 source_label source_uri synthetic is_verified is_public created_by verified_by created_at verified_at | Source retrieval and attribution | Until withdrawal, keep publication history under review |
| notifications | id user_id title message read_at created_at webhook_attempts webhook_last_attempt_at webhook_delivered_at webhook_last_error | Delivery and read state | Target 90 days |
| password_reset_challenges | id phone_hash user_id code_hash expires_at attempts consumed_at created_at | Account recovery | Target one day after expiry |
| phone_verification_challenges | id phone_hash user_id code_hash expires_at attempts consumed_at created_at | Phone control | Target one day after expiry |
| refresh_sessions | device last_seen_at id user_id family_id token_hash expires_at family_expires_at revoked_at created_at | Session rotation and revocation | Target 60 days after expiry or revocation |
| sales_transactions | id farmer_id buyer_id crop quantity_kg price_per_kg district upazila sale_date notes status created_at | Two-party record | Retained for record integrity, unlink parties on deletion pending |
| inventory_lots | id transaction_id buyer_id crop original_quantity_kg remaining_quantity_kg purpose storage_location expected_release_date created_at | Stock history | Record integrity, location retention requires review |
| moderation_cases | id transaction_id opened_by title summary source status decision decision_reason reviewed_by reviewed_at created_at | Case handling | Restricted, retention pending legal review |
| case_appeals | id case_id appellant_id reason status decision_reason reviewed_by reviewed_at created_at | Appeal history | Restricted, retention pending legal review |
| case_evidence | id case_id submitted_by evidence_type description created_at | Case support | Restricted, retention pending legal review |
| stock_movements | id lot_id actor_id movement_type quantity_kg note created_at | Release and loss history | Record integrity, actor unlinking pending |
| case_evidence_files | id evidence_id object_key original_filename content_type size_bytes sha256 created_at | Private attachment verification | Restricted, metadata and object deletion policy pending review |

Browser storage contains display and install preferences, the last public price area and date of the last live price view, a dashboard link hint and an HttpOnly refresh cookie. Service workers cache static assets and up to 15 public price or market summary responses. IndexedDB queues confirmed sales, comments and likes by account for up to seven days until the next sync or sign-out. Shared devices require particular care. No audio, OTP, cookies or bearer headers are in the queue. Access tokens live in memory. The retry map stays in memory and is cleared on sign-out. Web server access logging needs deployment-level review. Request middleware omits bodies, account IDs, raw routes and query strings.
