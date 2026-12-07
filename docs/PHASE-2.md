# Phase II — Generic buying engine

> **Status:** ACTIVE
> **Owner:** Syed Maaz (solo maintainer)
> **Last updated:** 2026-12-06
> **Source of truth:** this document
>
> If a decision changes, update this document in the same pull request as the code.
> If code and this document disagree, this document is the intended behaviour and the code
> is the bug.

---

## 1. Why Phase II exists

Phase I proved the car workflow:

```text
search brief → sources → normalise → hard rules → score → shortlist → decision
```

But it is still a **car application**. Phase II must prove that the same workflow is a
**generic buying engine** — not by claiming it, but by onboarding a new user, discovering
sources for their category, and running one complete non-car category end-to-end.

The chosen proof category is **bicycles**. The car pack stays as the reference
implementation; it is not removed or special-cased.

Phase II is successful when a new person can clone the repo, answer a guided set of
questions, choose a category and region, discover/assess sources, and run the workflow
without editing car-specific code.

---

## 2. North-star user journey

A new user should experience this, in order:

```text
1. What do you want to buy?
2. Where should we search? (region + radius)
3. What is your budget? (purchase + reserve)
4. What are your hard criteria?
5. What are your preferences?
6. Which facts must be known before a decision?
7. What exactly are you looking for? (keywords, variants, exclusions)
8. Which sources should we consider?
9. Can we fetch from them, and under what conditions?
10. When should we fetch? (schedule)
11. Run the first search and show the shortlist.
```

The first-run experience must not mention cars unless the user chose cars.

### Required onboarding questions

| # | Question | Stored as |
|---|---|---|
| 1 | What do you want to buy? | `category` + category pack |
| 2 | In which region should we search? | `location.zip` / city + `radiusKm` |
| 3 | What is the maximum purchase price and reserve? | `budget.purchaseMaxEur` + `reserveEur` |
| 4 | What are the must-haves and exclusions? | `hard` criteria |
| 5 | What should rank higher? | `preferences` |
| 6 | Which fields must be known before a decision? | `evidence.requiredFields` |
| 7 | What exactly are you looking for? | search terms / keywords / variants |
| 8 | Which sites should we consider? | `sourceCandidates` |
| 9 | May we fetch from them, and how? | `sourceAssessments` |
| 10 | When should we run? | `schedule` |

Onboarding must be **resumable**: partial answers are stored, and the user can return
without starting over. No fetch starts until the brief is confirmed.

---

## 3. Phase II stages

These are stages *inside Phase II*. They are not Phase 1, 2 and 3 of the whole project.

### Stage 1 — Execution and generic onboarding

Build the generic first-run flow and persist a category-neutral brief.

Deliverables:

- onboarding UI/CLI with the ten questions above
- a category chooser, with cars preloaded
- a persisted `CategoryPack` reference on the brief
- a “confirm and run first search” step
- no car-specific assumptions in the shared onboarding code

Done when a user can create a bicycle brief without touching car code.

### Stage 2 — Investigate the area and possible data

Before writing an adapter, inspect the data landscape for the chosen category and region.

For every candidate source, record:

- site and URL
- what data is visible (price, location, condition, size, photos, seller type)
- access method (HTML, JSON, RSS, API, email alert, manual import)
- robots.txt / terms / permission status
- anti-bot behaviour
- update frequency
- whether the source is legally and practically usable
- confidence and open questions

Output: a written `SourceAssessment` per source. No adapter is built from an unassessed
source.

### Stage 3 — Set up the schedule

Ask the user when they want data fetched, not the other way around.

- preferred days/times and timezone
- how often (manual, daily, weekly)
- whether the machine is normally awake then
- whether the user wants notifications
- how to pause or delete the schedule

Default: **no schedule**. Scheduling is opt-in. A local cron/launchd job is preferred over a
hosted scheduler in Phase II.

### Stage 4 — Ask whether fetching is possible

Before enabling a source, ask/verify:

- Is automated access allowed?
- Is there an official API or saved-search email?
- Is login required?
- Is the data personal or restricted?
- What is the polite request rate?
- What should happen if the source blocks us?

If fetching is not allowed or not reliable, the source is marked unavailable and the user
is offered a manual/email import path. “Unavailable” is a valid outcome.

### Stage 5 — Look at the available websites

If usable sources exist, compare them:

- coverage in the region
- data completeness
- freshness
- access stability
- terms/compliance
- effort to build and maintain

The user chooses or approves the first source. Do not add five adapters before one works.

### Stage 6 — Build the first specific source

Pick one source for the bicycle proof and build it end-to-end:

```text
search → raw snapshot → normalise → hard gates → score → shortlist → decision
```

Add fixtures, parser tests, integrity checks, rate limits and a clear failure mode.
Only after this works should a second source be considered.

---

## 4. Category contract

Phase II extracts the car-specific parts behind a category pack. The exact TypeScript shape
will be refined during implementation, but it must cover:

```text
CategoryPack
  id, label, version
  briefSchema              validate category-specific criteria
  onboardingQuestions      labels, help text, defaults
  normalise(raw)           source-specific raw → common item
  hardGates(item, brief)   deterministic vetoes
  evidence(item)           fields that must be known
  score(item, brief)       weighted components
  explain(item, brief)      rule reasons
  research(item)            optional category brief
```

Rules that stay global:

- rules decide; models annotate
- `null` means unknown, never zero
- source failure never kills the run
- raw snapshots are immutable
- a listing is hidden only on confirmed gone / explicit user action
- no credentials in prompts or public trees

The car pack is the reference implementation. Bicycles must use the same engine, not a
forked copy of the car pipeline.

---

## 5. Bicycle proof category

Why bicycles:

- marketplace listings, price, location, condition and seller type
- meaningful hard criteria (frame size, wheel size, type, brakes, condition)
- lower regulatory complexity than apartments
- close enough to the car workflow to expose real abstraction gaps

Minimum bicycle brief:

```text
category: bicycle
budget: purchase price + reserve
location: postcode/city + radius
hard: type, frame size, wheel size, brakes, condition, distance
preferences: brand, drivetrain, weight, cargo capacity
evidence: size, condition, brake type, frame material
search: keywords / excluded terms
```

The bicycle vertical slice is complete when:

- it can be created from onboarding without car-specific edits
- at least one source or import path works
- rules produce `inspect / ask / watch / reject`
- the UI/API/MCP can list and evaluate bicycle candidates
- tests cover normalisation, gates and evidence
- the car workflow still passes

---

## 6. MCP scope in Phase II

Read-only:

```text
health
get_search_brief
list_candidates
get_listing
evaluate_listing
list_generic_candidates
get_generic_listing
compare_candidates
```

Behind explicit opt-in:

```text
run_fetch
analyze_listing
research_listing
record_action
record_outcome
```

`fetch_status` and `import_listing_url` remain planned.

Rules:

- no raw SQL tool
- no credentials in tool results
- write/fetch tools default off
- rules remain authoritative
- MCP server stays local (stdio)

The MCP layer is a client of the same core services, not a second implementation.

---

## 7. Achieved / not achieved

### Achieved by Phase II start (2026-12-06)

- [x] Phase 1 locked as tag/release `phase-1`
- [x] public MIT repository
- [x] bilingual project documentation
- [x] local API reference
- [x] read-only MCP server (car + generic category tools)
- [x] opt-in MCP `record_action` / `record_outcome`
- [x] opt-in MCP `run_fetch`, `analyze_listing`, `research_listing`
- [x] MCP `compare_candidates`
- [x] MCP protocol, write-tool and generic-tool tests
- [x] generic `BuyingBrief` / `CategoryPack` MVP contract
- [x] category registry with car + bicycle packs
- [x] deterministic bicycle evaluator, manual fixture and demo CLI
- [x] generic SQLite storage (`generic_listings`, `generic_briefs`)
- [x] manual bicycle import path with documented source assessment
- [x] first-run browser onboarding page at `/onboarding`
- [x] bicycle shortlist in the generic API, UI onboarding page and MCP
- [x] pure onboarding builder + validation + resumable merge
- [x] pure schedule model (daily/weekly, DST-aware, cron string)
- [x] opt-in launchd installer/status/pause/uninstall CLI
- [x] category hard-criteria validation (typos/unknown keys reject, never widen)
- [x] bicycle preference ranking
- [x] secret scanning + push protection enabled
- [x] Dependabot alerts/security updates enabled
- [x] dependency audits clean
- [x] 188 tests passing

### Deferred beyond Phase II

These are intentionally deferred; none is required for the Phase II MVP acceptance test.

- [ ] automated bicycle marketplace adapter (manual import is the supported path)
- [ ] full `CategoryPack` decomposition (`normalise`, `hardGates`, `score`, `explain`,
      `research` are still collapsed into the evaluator)
- [ ] notification delivery after a scheduled run
- [ ] generic-category outcome recording
- [ ] third category / broader generic proof

This section is updated as work lands. Do not mark an item complete because code exists;
mark it complete when the acceptance check passes.

---

## 8. Acceptance criteria for Phase II

Phase II is done only when all of these are true:

1. A new user can complete onboarding for a non-car category without editing code.
2. A written source assessment exists for every enabled bicycle source.
3. At least one bicycle source or import path runs end-to-end.
4. The same engine produces rule verdicts and a shortlist for bicycles.
5. Cars still work and their tests still pass.
6. Scheduling is opt-in, visible and removable.
7. MCP read-only tools work for both categories.
8. MCP write/fetch tools are opt-in and tested.
9. `npm audit`, secret scanning and Dependabot show no open critical/high findings.
10. `docs/PHASE-2.md` is updated with the final achieved/not-achieved state.
11. A `phase-2` tag and release exist.

Current status: **1–11 are satisfied at the Phase II MVP level.** The deferred list above
is explicitly outside this acceptance test. Criterion 8 now includes behavioural tests for
`run_fetch` (dry-run), `research_listing`, `analyze_listing` and both decision writes.
The bicycle proof uses a manual import path, not an automated marketplace adapter; that
limitation is recorded in [SOURCES-BICYCLE.md](./SOURCES-BICYCLE.md).

---

## 9. Explicit non-goals for Phase II

- hosted multi-user service
- public authenticated API
- mobile app
- source plugin SDK
- billing, accounts or subscriptions
- “support every category”
- bypassing source terms or anti-bot controls
- replacing inspection/legal advice

Phase III is the simple open-source application. Its scope is deliberately not decided here.

---

## 10. Decision log

| ID | Date | Decision | Reason |
|---|---|---|---|
| P2-D1 | 2026-12-06 | Make the engine generic before adding many categories | The car POC must not become five special cases |
| P2-D2 | 2026-12-06 | Use bicycles as the proof category | Close enough to cars to expose abstraction gaps; lower legal complexity than apartments |
| P2-D3 | 2026-12-06 | Onboarding asks what, where, budget, criteria, preferences, evidence, keywords, sources, permission, schedule | A new user must not need to understand the code |
| P2-D4 | 2026-12-06 | Assess sources and permission **before** building adapters | Avoid scraping first and asking later |
| P2-D5 | 2026-12-06 | Scheduling is opt-in and local-first | No background fetching without explicit consent |
| P2-D6 | 2026-12-06 | Build one bicycle source end-to-end before a second | Depth over breadth |
| P2-D7 | 2026-12-06 | Keep rules authoritative; MCP/LLM annotate only | Safety and explainability |
| P2-D8 | 2026-12-06 | Phase III (simple open-source app) is deferred | Do not mix product packaging with engine genericity |

New decisions get a new row; do not rewrite history. Supersede a decision with a new row
that references the old ID.

---

## 11. Open questions

These are intentionally unresolved; they are Phase II work:

1. Which bicycle sites are usable in Germany, and under what access terms?
2. Should onboarding live in the UI, CLI, or both first?
3. How should a source assessment be represented in SQLite/API?
4. Cron vs launchd vs an internal scheduler on macOS/Linux?
5. Which notification channel first: UI only, email, or desktop?
6. How much category-specific UI is acceptable before it becomes a fork?
7. What is the minimum second-category test suite that proves genericity?

---

## 12. Fresh-clone E2E validation

The fresh-clone, browser-level validation and its gaps are recorded in
[E2E-VALIDATION.md](./E2E-VALIDATION.md).

## 13. Working agreement

- This file is the source of truth for Phase II.
- Every implementation PR updates the achieved/not-achieved table and, when needed, the
  decision log.
- No secret, `.env`, database or personal data is committed.
- No source is enabled without a documented access assessment.
- The car workflow is the regression baseline.
- When in doubt, prefer one complete vertical slice over many partial abstractions.

---

## Kurzfassung auf Deutsch

Phase II macht aus dem Auto-Prototypen eine **generische Kauf-Engine**. Der erste Lauf
stellt neuen Nutzern die entscheidenden Fragen: Was, wo, Budget, harte Kriterien,
Präferenzen, Pflichtangaben, Suchbegriffe, Quellen, Erlaubnis und Zeitplan. Danach werden
die möglichen Datenquellen untersucht, ihre Nutzbarkeit dokumentiert und erst dann ein
Adapter gebaut. Scheduling ist opt-in und lokal.

Als Proof dient zuerst **Fahrräder**: eine vollständige Strecke von Onboarding über Quelle,
Normalisierung, Regeln und Shortlist bis MCP. Autos bleiben die Referenz und dürfen nicht
regressieren. Phase III — eine einfache Open-Source-Anwendung — wird erst danach entschieden.

Dieses Dokument ist die verbindliche Quelle für Entscheidungen, erreichte und nicht
erreichte Ziele.
