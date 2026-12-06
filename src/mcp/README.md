# MCP server

Read-only MCP surface for buy-scout. Phase 2 only.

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

It does not fetch, analyze, write decisions or expose SQL. Those tools are planned in
[../../docs/MCP.md](../../docs/MCP.md).

The `--silent` npm flag matters: without it npm prints its banner to stdout and breaks the
MCP stream.
