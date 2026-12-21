# Runtime flags

Public metadata is available from GET /api/v1/config. The server reads allowlisted feature_flags rows over environment defaults every 30 seconds. Restart each instance for an immediate refresh. Never put secrets in public metadata.

| Flag | Environment | Default | Owner | Removal review |
|---|---|---|---|---|
| VOICE_SERVER_STT | FEATURE_VOICE_SERVER_STT | off | Voice | 2027-06-30 |
| COMMUNITY_ENABLED | FEATURE_COMMUNITY | off | Community | 2027-06-30 |
| SMS_ENABLED | FEATURE_SMS | off | Accounts | 2027-06-30 |
| BUYER_APPROVAL_REQUIRED | BUYER_APPROVAL_REQUIRED | on | Trust | 2027-06-30 |
| DEMO_MODE | DEMO_MODE | off, on in demo | Operations | permanent |

Hosted signups require OTP and buyer review. FEATURE_SMS enables the verification path in development. The development demo explicitly pre-approves buyers using BUYER_APPROVAL_REQUIRED=false. Changing it never changes a saved decision. OTP_OUTBOX requires the worker. FEATURE_COMMUNITY gates posts, moderation and media. Browser dictation is optional and requires consent. Server transcription stays off. Hosted staff need an enrolled authenticator. Production and staging reject demo mode.
