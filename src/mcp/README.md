# MCP server

MCP surface for buy-scout. Phase 2.

Read-only by default; `record_action` and `record_outcome` require
`BUY_SCOUT_MCP_ALLOW_WRITE=1`.

```bash
npm run --silent mcp
```

stdout is reserved for JSON-RPC. Logs go to stderr. The server opens the same SQLite
database as the CLI/UI and exposes:

```text
health
get_search_brief
list_candidates
get_listing
evaluate_listing
```

It does not expose SQL. The opt-in tools are `record_action`, `record_outcome`,
`run_fetch`, `analyze_listing` and `research_listing`; all require
`BUY_SCOUT_MCP_ALLOW_WRITE=1`. Generic read tools are
`list_generic_candidates` and `get_generic_listing`. See
[../../docs/MCP.md](../../docs/MCP.md).

The `--silent` npm flag matters: without it npm prints its banner to stdout and breaks the
MCP stream.
