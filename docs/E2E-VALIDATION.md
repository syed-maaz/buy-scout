# E2E validation — fresh clone

> **Date:** 2026-12-07
> **Commit validated:** `ca35bc5` (public `master` at test time)
> **Mode:** fresh clone, isolated database, no LLM key, local UI on a separate port.

## Goal

Test the first-run theory: a new person clones the repo, installs it, opens the app and
sets up a search for a non-car category without editing code.

## Commands

```bash
FRESH=$(mktemp -d /tmp/buy-scout-fresh.XXXXXX)
git clone --depth 1 https://github.com/syed-maaz/buy-scout.git "$FRESH/repo"
cd "$FRESH/repo"
cp .env.example .env
npm ci
npm run typecheck
npm test
DB_PATH="$FRESH/fresh.db" UI_PORT=8126 npm run ui
```

The UI was exercised in a real browser at `http://127.0.0.1:8126/onboarding`.

## Results

| Step | Result |
|---|---|
| Public clone | PASS |
| `npm ci` | PASS — 76 packages, ~3 minutes |
| `npm run typecheck` | PASS |
| `npm test` | PASS — 188/188 |
| First-run page loads | PASS |
| Category selection (bicycle) | PASS |
| Region/radius/budget input | PASS |
| Hard criteria input | PASS, but JSON textarea (see gap) |
| Schedule input | PASS — stored in brief, not installed |
| Brief creation | PASS — bicycle, €800 + €150 = €950 all-in |
| Manual listing import | PASS — `inspect`, score 78.7, hardPass true |
| Candidate shortlist | PASS — count 1 |
| LLM-free operation | PASS — deterministic fallback |
| Car intake + car detail UI | PASS — intake, Watch action, detail drawer |
| Car action persistence | PASS — `watch` stored; sidebar “watching” counter does not include user actions |
| MCP generic read/write | PASS — verified in agent evaluation |
| Scheduler dry-run/status/uninstall | PASS — stub `launchctl`, no real install |

## What the test proves

- A fresh user can install and run the app.
- The app does not require an API key to complete setup and a deterministic evaluation.
- A bicycle brief can be created without editing car-specific code.
- A generic listing can be imported, stored, evaluated and listed.
- The car path still works.
- The MCP and scheduler surfaces are reachable and gated.

## What the test disproves

### 1. There is no live bicycle search

The onboarding page says:

> No live bicycle source is enabled yet. Import one listing to test the end-to-end path.

A real user cannot search a marketplace for bicycles. The only supported path is a manual
JSON/listing import. This is the largest gap between the Phase II theory and a real-world
“search” experience.

### 2. Hard criteria are developer-facing

The onboarding form asks for a raw JSON object:

```json
{"type":"trekking","frameSizeCm":54,"wheelSizeInch":28,"brakes":"disc","condition":"used"}
```

The category packs already define questions, but the browser flow does not render them as
individual fields. A non-technical user will not know this syntax.

### 3. Schedule is stored, not installed

The onboarding page stores a cron string in the brief. It does not call the scheduler
installer. The user must run `npm run schedule -- ... --install` separately.

### 4. Main shortlist remains car-first

Bicycle setup and candidates live under `/onboarding` and the generic API/MCP. The main
`/` shortlist is still the car UI. A user selecting bicycle does not get a bicycle-first
home screen.

### 5. “Watching” stat is ambiguous

A user `watch` action is persisted and the card shows Undo, but the sidebar “watching”
counter is based on the rule verdict `watch`, not the user action. The action works; the
counter label is misleading.

## E2E verdict

```text
Fresh install:          PASS
Generic setup:           PASS
Manual bicycle proof:    PASS
LLM-free fallback:       PASS
Real bicycle search:     FAIL (not implemented)
Guided onboarding UX:    FAIL (raw JSON hard criteria)
Schedule installation:   FAIL (stored only; CLI installer separate)
Car regression:          PASS
MCP/scheduler surfaces:  PASS at the tested scope
```

Phase II is a valid **generic onboarding + manual import proof**. It is not yet a
real-world “search the market” experience for bicycles.
