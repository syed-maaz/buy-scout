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

## Real-data validation

### Real bicycle listing — PASS (manual path)

Live source:
`https://www.kleinanzeigen.de/s-fahrraeder/neuestem/k0c217`

The page returned HTTP 200 and 27 parsed cards. A real listing was imported:

```text
Title:  KTM Fahrrad
Price:  590 €
City:   Mannheim (68307)
URL:    https://www.kleinanzeigen.de/s-anzeige/ktm-fahrrad/3592699594-217-7974
```

Imported as a generic `bicycle` listing with only the facts actually present
(`condition: used`, `brand: KTM`). It evaluated as:

```text
verdict:    watch
score:      50.2
confidence: 0.17
distance:   25 km
```

This is the correct behaviour for incomplete real data: no invented frame size, wheel size or
brake type; the listing stays out of `inspect` until those facts are known.

### Real AutoScout24 fetch — BLOCKED in this environment

The same AutoScout24 search URL returned:

```text
HTTP 200
797 KB
2.3 seconds via curl
```

But the application fetch command hung for more than 90 seconds, with no source output:

```bash
npm run fetch:as24 -- --source autoscout24 --pages 1 --no-details --delay 300
```

A broader fetch also ran past 180 seconds. This is a real source-pipeline issue to debug:
the direct HTTP request works, so the failure is in the application fetch path (network
client, adapter loop, or source execution), not simply AutoScout24 being offline.

## UI-1 feature-flag verification (2026-12-15)

```text
GET /                 legacy UI (default)
GET /legacy           legacy UI
GET /next             Bench & Loupe React client
GET /?ui=next         Bench & Loupe at root
BUY_SCOUT_UI=next     Bench & Loupe at root
GET /onboarding       existing onboarding
```

Against the local database at 1440×1000:

```text
Candidates (default API view): 437
Tabs:                          All 437 / Inspect 156 / Ask 267 / Watch 14
DOM nodes:                     ~563
Mounted tickets:               17
Page height:                   1000 px
Mobile overflow:               none at 390 px
```

Real API checks:

- `/api/listings` and `/api/criteria` drive the queue and brief labels.
- Car data maps to year, mileage, fuel, transmission, seats, doors, ISOFIX, seller,
  distance and source.
- A dead marketplace image falls back to a visible “No photo” state.
- `POST /api/action` persisted an `inspect` action; the test action was cleared afterward.
- `POST /api/fetch` is wired, but the existing fetch hang remains out of UI scope.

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
