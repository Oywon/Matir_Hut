-- Run once on a new, dedicated database using psql as its administrator.
\set ON_ERROR_STOP on
\getenv owner_password MH_OWNER_PASSWORD
\getenv app_password MH_APP_PASSWORD
\getenv mcp_password MH_MCP_PASSWORD
\getenv backup_password MH_BACKUP_PASSWORD
BEGIN;
CREATE ROLE mh_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE mh_app LOGIN PASSWORD :'app_password';
CREATE ROLE mh_mcp_ro LOGIN PASSWORD :'mcp_password';
CREATE ROLE mh_backup LOGIN PASSWORD :'backup_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE, USAGE ON SCHEMA public TO mh_owner;
CREATE SCHEMA mh_reports AUTHORIZATION mh_owner;
ALTER ROLE mh_mcp_ro SET search_path = mh_reports;
ALTER ROLE mh_mcp_ro SET default_transaction_read_only = on;
ALTER ROLE mh_backup SET default_transaction_read_only = on;
COMMIT;
