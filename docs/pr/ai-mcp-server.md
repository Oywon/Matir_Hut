## What this changes

Adds the authenticated, read-only MCP server required by the masterplan (Section 7.3, `ai/mcp-server`).

One server, four read-only tools — `get_fair_price`, `get_lot_status`, `list_alerts`, `get_evidence_pack` — each with Pydantic input and output models, a shared API-key check, a role check, structured errors, and a log line for every call.

The package lives at `mcp_server/` at the repository root, because masterplan Section 3 assigns that folder to Md Kabir Hossain.

This is **separate** from the public MCP server already in `backend/app/mcp_server.py`. That one is anonymous and serves market summaries; this one requires an API key and a role and serves staff data. The public server and its test are untouched.

## Why

The masterplan requires four MCP tools that an assistant or an automation can call, with a hard rule that **MCP tools are read-only** and that **the key alone grants no data access** — the role decides.

Nothing in the repo provided those four tools. The existing public server exposes three differently-named tools for a different audience.

**Masterplan row:** Section 7.3 — `ai/mcp-server`, "Done when: All four tools respond in MCP Inspector; wrong role is rejected; calls are logged".

## How it was verified

Full backend suite from the repository root:

```
python -m pytest backend/tests -q
```

```
90 passed, 5 skipped, 259 warnings in 35.20s
```

The 5 skips are the pre-existing PostgreSQL-only concurrency tests that run in CI. The baseline on `origin/develop` was `72 passed, 5 skipped`; this PR adds 18 tests and no failures. The pre-existing public MCP test (`backend/tests/test_mcp_server.py`, three public tools) still passes unchanged.

The new test file on its own:

```
python -m pytest backend/tests/test_mcp_tools.py -q
```

```
18 passed, 10 warnings in 2.44s
```

### All four tools respond over the real MCP protocol

`python -m mcp_server.scripts.smoke_test` drives the server through the SDK's in-memory `Client`, which speaks the same protocol a remote caller uses:

```
Tools registered: 4
  - get_fair_price: read_only=True
  - get_lot_status: read_only=True
  - list_alerts: read_only=True
  - get_evidence_pack: read_only=True
```

```
  "tool": "get_fair_price",     "is_error": false,  "ok": true,  "minimum": 38.24, "maximum": 42.26
  "tool": "get_lot_status",     "is_error": false,  "ok": true,  "lot_id": "a110a7a8-546e-4b59-b206-48effb777f6e", "remaining_quantity_kg": 250.0
  "tool": "list_alerts",        "is_error": false,  "ok": true,  "count": 0
  "tool": "get_evidence_pack",  "is_error": false,  "ok": true,  "package_sha256": "580ff5adab00eceae8ea6136c420324df660caaac7002dfeb25ea1fbe0b58589"
```

This is the automated equivalent of clicking through the tools in MCP Inspector. The README documents the same setup for a human with Inspector.

### Wrong role is rejected

```
  "tool": "list_alerts",
  "is_error": true,
  "structured_content": {
    "ok": false,
    "error": {
      "code": "forbidden",
      "message": "Role 'farmer' may not use this tool. Allowed roles: moderator, admin.",
      "request_id": "16d1931182dd40b3b2846ea5a65770e3"
    }
  },
  "text": "forbidden: Role 'farmer' may not use this tool. Allowed roles: moderator, admin. (request_id=16d1931182dd40b3b2846ea5a65770e3)"
```

### A missing API key is rejected

```
  "structured_content": {
    "ok": false,
    "error": {
      "code": "unauthorized",
      "message": "An API key is required. Send it in the X-API-Key header.",
      "request_id": "c440e65372c947579845dd70f6120433"
    }
  }
```

### Calls are logged

```
mcp tool_call tool=get_fair_price request_id=affea8f61c3b41a4a7c635774bac9ec9 role=admin outcome=success detail=crop=onion
mcp tool_call tool=list_alerts  request_id=2bc0a66a5e3846bfad5adf9b3914ca53 role=admin outcome=success detail=count=0
mcp tool_call tool=list_alerts  request_id=16d1931182dd40b3b2846ea5a65770e3 role=farmer outcome=failure code=forbidden detail=...
```

The request id appears in the log line and in the response, so a call can be traced end to end.

## What is in the PR

| Path | Purpose |
|---|---|
| `mcp_server/server.py` | The server and the four tools |
| `mcp_server/models.py` | Pydantic input and output models — these are the tool contract |
| `mcp_server/auth.py` | API-key check, role resolution, ownership, request ids |
| `mcp_server/errors.py` | The structured error envelope |
| `mcp_server/__main__.py` | Streamable-HTTP entrypoint |
| `mcp_server/scripts/smoke_test.py` | Calls all four tools over the real protocol |
| `mcp_server/README.md` | How to run it, how to point MCP Inspector at it, the role matrix |
| `backend/tests/test_mcp_tools.py` | 18 tests |

## Design notes

- **The tools return a `CallToolResult`, they do not raise.** The MCP SDK turns a raised `ToolError` into a plain text block with `structuredContent` unset, so a client reading the structured payload would see nothing. Returning a result keeps the envelope on the wire — verified above, where `structured_content` carries the error object. The text block repeats the code and message so a text-only reader still gets a machine-readable code.
- **The API key is compared with `hmac.compare_digest`.** The key is never read from the request body.
- **A key alone grants nothing.** `list_alerts` and `get_evidence_pack` are moderator-and-admin only, and lot data is narrowed further by ownership: a buyer sees only the lots they bought, a farmer only the lots they sold.
- **The price arithmetic is the API's arithmetic.** `get_fair_price` calls the same `fair_range` function the HTTP API uses, so the two can never drift. The test asserts the band against the stored `cost_inputs` rather than hard-coded numbers.
- **Wording is neutral.** Screening flags are "unusual patterns that need human review". The server never says anyone is guilty, and the disclaimer on every result says so explicitly.
- **Simulated data is labelled.** Every price result carries `simulated: true` and a `source_label`, so simulated and real figures never get confused.

## Contract impact

- [x] No API / schema change
- [ ] API or schema change — needs approval from everyone affected

This adds a new server and a new test file. It does not change any existing endpoint, table or schema, and it does not change the behaviour of `backend/app/mcp_server.py`.

Two things a reviewer should decide:

1. **`list_alerts` is not open to the `authority` role.** Masterplan Section 5.1 gives the authority role *aggregated* indicators and read-only briefings, not the named screening list, so this server follows that. If the team reads Section 5.1 differently, it is a one-line change to the allow-list in `mcp_server/server.py`.
2. **The call format is `{"request": {...}}`.** This is the MCP SDK's own convention for a tool whose single parameter is a Pydantic model — the SDK names the wrapper after the parameter, and the parameter here is `request`. The generated schema shows it, and the README documents it. It is not a choice we made, but it does mean a client must wrap its arguments.

## Checklist

- [x] Tests added for new behaviour
- [x] Full test suite passes
- [x] No secrets, `.env`, or real personal data committed
- [x] Simulated data is labelled as simulated
- [x] No accusatory wording — "unusual pattern, please review", never "guilty"
- [x] Public-facing output shows aggregates only, never names

## Review notes

Two things worth a second look:

1. **`MCP_API_KEY` is not in `backend/.env.example`.** That file is owned by Oywon, so I documented the variable in `mcp_server/README.md` instead of editing it. The server refuses every call when the key is unset, which is the behaviour I want, but it does mean a deployment must set it. If Oywon prefers it in `.env.example`, that is a one-line addition on his side.

2. **`mcp_server/` reaches outside `backend/`.** It imports the backend as `app.*` with `backend/` on `sys.path`, bootstrapped in `mcp_server/__init__.py` so the import works from any working directory. This is the layout masterplan Section 3 describes, but it is the one thing here that crosses the folder-ownership boundary, so please confirm it matches what the team agreed.

Also note the smoke test creates a throwaway `mcp_smoke_test.db` at the repository root and drops it again. It never touches a development or production database.
