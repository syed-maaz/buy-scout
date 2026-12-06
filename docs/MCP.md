# MCP design and roadmap

> Phase II scope and decisions: [PHASE-2.md](./PHASE-2.md).

> **Status: read-only server implemented; `record_action`/`record_outcome` are
> opt-in. Fetch/analysis/research tools are design-only.**
>
> `npm run --silent mcp` starts the Phase 2 read-only server. It exposes `health`,
> `get_search_brief`, `list_candidates`, `get_listing` and `evaluate_listing`. The
> write/fetch tools below are still planned and are not available yet.

## Why MCP

buy-scout is useful from its local UI and CLI, but the long-term goal is a **generic buying
engine** that an agent can operate with the same evidence and safety rules as a human.

MCP (Model Context Protocol) is the intended integration layer. It lets an agent:

- create or update a structured buying brief,
- run a fetch against enabled sources,
- inspect the ranked candidates and the rule evidence,
- request an analysis or research brief,
- record a decision and an outcome,
- compare candidates without scraping the UI.

The MCP server will call the same core services as the CLI and UI. It will **not** expose
SQLite directly and will **not** let the model bypass rule vetoes.

## Principles

1. **Local-first.** The server runs over stdio on the user's machine.
2. **Tools, not tables.** Agents get typed operations, not raw SQL.
3. **Rules stay authoritative.** `evaluate_listing` returns the deterministic result;
   `analyze_listing` can only add prose and questions.
4. **Least privilege.** Read-only tools are separate from write tools.
5. **No credential leakage.** API keys stay in the server environment; they are never
   returned in tool results or written into prompts.
6. **Explicit side effects.** Fetching, saving, hiding and recording outcomes are separate
   tools with clear descriptions.
7. **Generic contracts.** The tool layer is category-neutral; the car pack supplies the
   current evaluation and extraction rules.

## Planned tools

| Tool | Kind | Status | Purpose |
|---|---|---|---|
| `health` | read | **implemented** | Source registry, database health and active criteria version |
| `get_search_brief` | read | **implemented** | Active buying brief and stored versions |
| `list_candidates` | read | **implemented** | Ranked car shortlist with verdict, score and reasons |
| `get_listing` | read | **implemented** | Normalised car listing, evaluation, analysis, Laya and research |
| `evaluate_listing` | read | **implemented** | Deterministic evaluation for one car `(source, externalId)` |
| `list_generic_candidates` | read | **implemented** | Ranked bicycle/generic shortlist |
| `get_generic_listing` | read | **implemented** | One generic listing + rule evaluation |
| `compare_candidates` | read | **implemented** | Side-by-side comparison for 2–10 car candidates |
| `record_action` | write | **implemented, opt-in** | Save inspect / watch / skip |
| `record_outcome` | write | **implemented, opt-in** | Record bought / sold / rejected / inspection failed |
| `run_fetch` | write | **implemented, opt-in** | Run one bounded source fetch |
| `analyze_listing` | write | **implemented, opt-in** | Generate or refresh LLM analysis for one car |
| `research_listing` | write | **implemented, opt-in** | Generate or refresh deep research for one car |
| `search_brief` | read/write | planned | Create or update the structured buying brief |
| `fetch_status` | read | planned | Poll a fetch job |
| `import_listing_url` | write | planned | Import one listing URL |

Read-only tools are exposed by default. Write tools are opt-in via server configuration:

```text
BUY_SCOUT_MCP_ALLOW_WRITE=0   # default; 1 enables writes, fetch, analysis and research
BUY_SCOUT_MCP_ALLOW_FETCH=0   # reserved; run_fetch is covered by ALLOW_WRITE
```

## Schemas

The implemented read-only tools use the schemas advertised by `tools/list`. The write
tools below are still proposed. Minimum shapes:

```text
search_brief
  category: string
  budget: { purchaseMaxEur, reserveEur, allInEur }
  location: { zip, radiusKm }
  hard: { ...category-specific... }
  preferences: { prioritise: string[] }
  evidence: { requiredFields: string[] }

list_candidates
  filters?: { verdict?, source?, maxDistanceKm?, includeUnavailable? }
  limit?: number
  → { items: [{ listing, evaluation, analysis?, research? }], summary }

evaluate_listing
  source: string
  externalId: string
  → { listing, evaluation }

record_outcome
  source: string
  externalId: string
  outcome: "bought" | "sold" | "rejected_after_viewing" | "too_far" |
           "inspection_failed" | "other"
  notes?: string
```

## Generic category contract

The car pack is the first implementation of a category contract. The planned shape is:

```text
CategoryPack
  id
  label
  briefSchema          validation for hard/soft criteria
  normalise(raw)       source-specific raw → common item
  hardGates(item)      deterministic vetoes
  evidence(item)       fields that must be known before a decision
  score(item)          family/deal/age/mileage/distance components
  explain(item)        rule reasons
  research(item)       optional category-specific brief
```

A second category pack (for example bicycles or laptops) is the proof that the core is
actually generic. Until that exists, “generic” is a design goal, not a claim.

## Transport and runtime

- Transport: stdio, one process per client.
- Runtime: Node.js 24+, same repository, `npm run mcp`.
- Storage: the same local SQLite database, opened through the db layer.
- Authentication: none; local process trust.
- Logging: stderr only; stdout is reserved for protocol messages.
- Network: only the existing source/LLM adapters make outbound requests.

## Safety boundaries

- The MCP server must never return `.env`, API keys or raw database rows.
- The MCP server must never expose an arbitrary SQL query tool.
- `analyze_listing` and `research_listing` must not change a rule verdict.
- `record_outcome` must require an existing decision.
- A source-confirmed `gone` may hide a listing; `unknown` may not.
- Fetching is opt-in and rate-limited by the existing adapters.

## Delivery phases

1. **Design review** — this document, tool schemas, threat model. ✅
2. **Read-only server** — health, criteria, list, get, evaluate. ✅
   (`compare` is still planned.)
3. **Analysis tools** — analyze, research, with explicit write opt-in.
4. **Decision tools** — action, save, outcome.
5. **Fetch tools** — run fetch and poll status, opt-in.
6. **Generic pack** — extract the contract and add a second category.
7. **Client examples** — documented examples for Claude/Codex/other MCP clients.

## Running the read-only server

```bash
npm run --silent mcp
```

The server speaks JSON-RPC over stdio. Configure your MCP client with:

```json
{
  "command": "npm",
  "args": ["run", "--silent", "mcp"],
  "cwd": "/absolute/path/to/buy-scout"
}
```

The `--silent` flag is important: npm must not print its banner to stdout, because stdout is
reserved for MCP protocol messages.

Example request:

```json
{"jsonrpc":"2.0","id":1,"method":"tools/list"}
```

## Non-goals for the first release

- hosted multi-user MCP service
- remote code execution
- unrestricted browser automation
- sending messages to sellers
- bypassing source terms or anti-bot controls
- replacing an inspection or legal advice

## Contributing to the design

Open an issue with the `mcp` label if you want to challenge the tool boundary, the schemas
or the safety model. The design is intentionally public before implementation.
