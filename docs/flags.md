# Runtime flags

Public metadata is available from GET /api/v1/config. The server reads allowlisted feature_flags rows over environment defaults every 30 seconds. Restart each instance for an immediate refresh. Never put secrets in public metadata.

| Flag | Environment | Default | Owner | Removal review |
|---|---|---|---|---|
| VOICE_SERVER_STT | FEATURE_VOICE_SERVER_STT | off | Voice | 2027-06-30 |
| COMMUNITY_ENABLED | FEATURE_COMMUNITY | off | Community | 2027-06-30 |
| SMS_ENABLED | FEATURE_SMS | off | Accounts | 2027-06-30 |
| BUYER_APPROVAL_REQUIRED | BUYER_APPROVAL_REQUIRED | on | Trust | 2027-06-30 |
| DEMO_MODE | DEMO_MODE | off, on in demo | Operations | permanent |

These defaults advertise intended capabilities. Accounts, community and voice gates still require their work packages. Existing verification webhooks retain their own configuration. A flag cannot grant an API permission. Production and staging reject demo mode.
