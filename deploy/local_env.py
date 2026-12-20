"""Create a new local-only env file. Never overwrite an existing configuration."""
import os
import secrets
from pathlib import Path

data = dict(ENV="dev", PUBLIC_BASE_URL="http://localhost:8080", SITE_ADDRESS=":80",
            CORS_ORIGINS="http://localhost:8080", S3_ENDPOINT="http://minio:9000",
            S3_BUCKET_PRIVATE="matir-private", S3_ACCESS_KEY="local-minio")
for key in ("SECRET_KEY", "MCP_PROCESS_KEY", "POSTGRES_PASSWORD", "S3_SECRET_KEY",
            "MH_OWNER_PASSWORD", "MH_APP_PASSWORD", "MH_MCP_PASSWORD", "MH_BACKUP_PASSWORD"):
    data[key] = secrets.token_urlsafe(48)
for variable, role, suffix in (("DATABASE_URL", "mh_app", "APP"),
                               ("DATABASE_URL_MIGRATE", "mh_owner", "OWNER"),
                               ("MCP_DATABASE_URL", "mh_mcp_ro", "MCP")):
    password = data[f"MH_{suffix}_PASSWORD"]
    data[variable] = f"postgresql://{role}:{password}@postgres/matir"
path = Path(__file__).with_name(".env.local")
with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
    for key, value in data.items():
        output.write(f"{key}={value}\n")
