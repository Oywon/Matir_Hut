-- Run after each upgrade as mh_owner. Keep future tables private until reviewed.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mh_app, mh_mcp_ro, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON
    community_entries, community_actions, community_photos,
    users, feature_flags, idempotency_records, outbox, production_costs, market_observations,
    sales_transactions, inventory_lots, stock_movements, notifications, moderation_cases,
    case_evidence, case_evidence_files, case_appeals, login_attempts, password_reset_challenges,
    phone_verification_challenges, refresh_sessions, knowledge_documents TO mh_app;
GRANT SELECT ON alembic_version TO mh_app;
GRANT SELECT, INSERT ON audit_events TO mh_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mh_backup;
CREATE OR REPLACE VIEW mh_reports.production_costs AS
    SELECT id, crop, district, upazila, cost_per_kg, margin_rate, range_rate, source_label,
           simulated, updated_at FROM public.production_costs;
CREATE OR REPLACE VIEW mh_reports.market_observations AS
    SELECT id, crop, district, upazila, market, price_per_kg, source_label, simulated, observed_at
    FROM public.market_observations;
CREATE OR REPLACE VIEW mh_reports.knowledge_documents WITH (security_barrier) AS
    SELECT id, title, language, content, content_sha256, source_label, source_uri, synthetic,
           is_verified, is_public, NULL::varchar AS created_by, NULL::varchar AS verified_by,
           created_at, verified_at
    FROM public.knowledge_documents WHERE is_verified AND is_public;
CREATE OR REPLACE VIEW mh_reports.market_summary WITH (security_barrier) AS
    WITH ranked AS (
        SELECT district, crop, upazila, price_per_kg, quantity_kg,
            row_number() OVER (PARTITION BY district, crop, upazila, farmer_id ORDER BY created_at, id) AS rn
        FROM public.sales_transactions WHERE status = 'confirmed'
    ), grouped AS (
        SELECT district, crop, upazila, count(*) AS n,
            round(avg(price_per_kg) / 5) * 5 AS average_price_per_kg,
            floor(sum(least(quantity_kg, 1000)) / 100)::bigint * 100 AS qty
        FROM ranked WHERE rn = 1 GROUP BY district, crop, upazila HAVING count(*) >= 5
    )
    SELECT district, crop, upazila, average_price_per_kg::float8,
        CASE WHEN n < 10 THEN '5-9' WHEN n < 20 THEN '10-19' ELSE '20+' END AS transaction_count_band,
        CASE WHEN qty >= 1000 THEN '1000+ kg' ELSE qty || '-' || (qty + 99) || ' kg' END AS total_quantity_band
    FROM grouped;
GRANT USAGE ON SCHEMA mh_reports TO mh_mcp_ro;
GRANT SELECT ON mh_reports.production_costs, mh_reports.market_observations,
    mh_reports.knowledge_documents, mh_reports.market_summary TO mh_mcp_ro;
