# SwachchhoHat staff MCP server

The authenticated, **read-only** MCP server for SwachchhoHat. It exposes four
tools that let an assistant or an automation read live market and moderation
data. It never creates, edits or deletes anything.

This is a **separate** server from the public one in `backend/app/mcp_server.py`.

Both servers use read-only transactions. To add database-level permissions, provision a PostgreSQL login such as `matir_mcp_reader` separately from the migration owner. Grant `CONNECT` on the application database, `USAGE` on its schema and `SELECT` on the tables used by the enabled tools. Keep the login outside writer roles and set `MCP_DATABASE_URL` in the MCP service environment. The main API continues to use `DATABASE_URL`.
The public server is anonymous and serves market summaries to anyone; this one
requires an API key and a role, and serves staff data.

## The four tools

| Tool | What it returns | Allowed roles |
|---|---|---|
| `get_fair_price` | The cost-plus-margin guidance band for a crop and location, with every input, its source, and the market observations behind it | farmer, buyer, moderator, authority, admin |
| `get_lot_status` | One inventory lot: quantity, declared purpose, storage location, expected release date, transaction status | buyer, moderator, admin; a farmer only for their own lots |
| `list_alerts` | Screening flags for the moderator queue, each explained | moderator, admin |
| `get_evidence_pack` | A review bundle for one moderation case: the case, the transaction, the evidence, the appeal and the audit history, with a SHA-256 over the package | moderator, admin |

`list_alerts` is deliberately **not** open to `authority`. Section 5.1 of the
masterplan gives the authority role *aggregated* indicators and read-only
briefings, not the named screening list. If the team wants the authority role
to see the queue as well, that is a one-line change to the allow-list in
`mcp_server/server.py` — flagged for review in the pull request.

## Roles and the ownership rule

A role is not enough on its own for lot data:

- a **buyer** may read only the lots they bought;
- a **farmer** may read only the lots they sold;
- a **moderator** or **admin** may read any lot.

## Running it

```powershell
$env:MCP_API_KEY = "choose-a-long-random-value"
$env:MCP_DEFAULT_ROLE = "admin"   # only used when the transport carries no headers
python -m mcp_server
```

The server listens on `http://127.0.0.1:8767/mcp` (streamable HTTP).

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `MCP_API_KEY` | *(none)* | The shared key callers must present. **The server refuses every call when this is unset.** |
| `MCP_DEFAULT_ROLE` | *(none)* | Role used on transports that carry no headers (stdio). |
| `MCP_HOST` | `127.0.0.1` | Listen address. |
| `MCP_PORT` | `8767` | Listen port. |
| `MCP_ALLOWED_HOSTS` | `localhost:8767,127.0.0.1:8767,[::1]:8767` | DNS-rebinding protection allow-list. |
| `MCP_ALLOWED_ORIGINS` | `http://localhost:8767,http://127.0.0.1:8767` | Origin allow-list. |
| `MCP_LOG_LEVEL` | `INFO` | Log level. |

`MCP_API_KEY` is **not** in `backend/.env.example`, because that file is owned
by Oywon. Add it to your own shell or your deployment secrets.

## Pointing MCP Inspector at it

1. Start the server as above.
2. In MCP Inspector choose the **Streamable HTTP** transport.
3. Set the URL to `http://127.0.0.1:8767/mcp`.
4. Add the headers:

   | Header | Value |
   |---|---|
   | `X-API-Key` | the same value as `MCP_API_KEY` |
   | `X-MCP-Role` | `farmer`, `buyer`, `moderator`, `authority` or `admin` |
   | `X-MCP-User-Id` | *(optional)* the id of the user the call is made for |

A bearer token in `Authorization: Bearer <key>` is accepted instead of the
`X-API-Key` header.

## The call format

The MCP SDK exposes a tool whose only parameter is a Pydantic model under the
key `request`, so calls look like this:

```json
{
  "name": "get_fair_price",
  "arguments": {
    "request": {
      "district": "Faridpur",
      "upazila": "Faridpur Sadar",
      "crop": "onion"
    }
  }
}
```

## Response format

A successful call returns `{"ok": true, ...}` with the tool's own payload.
A rejected call returns the same envelope in the failure shape:

```json
{
  "ok": false,
  "error": {
    "code": "forbidden",
    "message": "Role 'farmer' may not use this tool. Allowed roles: moderator, admin.",
    "request_id": "16d1931182dd40b3b2846ea5a65770e3"
  }
}
```

The codes are `unauthorized`, `forbidden`, `not_found`, `invalid_input` and
`internal`. The text block repeats the code and message so a client that only
reads text still gets a machine-readable code. An unexpected internal error
never returns its detail to the caller; it is logged with the request id and
reported as `internal`.

## Logging

Every call is logged with the tool name, the request id, the caller's role and
the outcome:

```
mcp tool_call tool=list_alerts request_id=... role=moderator outcome=success detail=count=3
mcp tool_call tool=list_alerts request_id=... role=farmer outcome=failure code=forbidden detail=...
```

The request id appears in the log line and in the response, so a call can be
traced end to end.

## Verifying it works

```powershell
python -m mcp_server.scripts.smoke_test
```

The script creates a throwaway SQLite database, loads the simulated seed data,
and calls all four tools through the real MCP protocol, printing what each one
returned. It is the automated equivalent of clicking through the tools in MCP
Inspector.

The test suite covers the same ground and runs with the main backend suite:

```powershell
python -m pytest backend/tests/test_mcp_tools.py -q
```

## Rules this server follows

- **Read-only.** No tool creates, updates or deletes data. All four are
  annotated `readOnlyHint=True`.
- **The key alone grants nothing.** The role decides what a caller may read,
  and ownership rules narrow that further.
- **Neutral wording.** Screening flags are described as unusual patterns that
  need human review. This server never says that anyone is guilty.
- **Simulated data is labelled.** Every price result carries `simulated` and a
  `source_label`, so real and simulated figures never get confused.
