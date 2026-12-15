# UI redesign research

> **Status:** research and recommendation; UI-0 prototype implemented, UI-1 API wiring
> added behind `/next` in `web/`.
> **Date:** 2026-12-14
> **Scope:** the local shortlist, onboarding flow, detail view, filters and comparison.

## 1. What the current UI actually is

Measured from the running UI at 1440×1000:

```text
Cards rendered:       454
DOM nodes:            16,760
Buttons:              2,737
Select elements:      17
Page height:          102,359 px
UI source:            1,536 lines in one index.html, one inline <style>, one inline <script>
Onboarding source:    176 lines, separate dark visual language
```

Typography is mostly 10.5–13px (the largest repeated sizes are 12px, 11.5px and 12.5px).

### The real problems

1. **Everything is on one page.** All 454 cards are mounted. The browser builds
   102k pixels of scroll and 16,760 nodes before the user has decided anything.
2. **The filter bar is a control panel, not a question flow.** 17 selects/inputs plus
   six checkboxes compete with search.
3. **Every card repeats five action buttons.** 454 × 5 = 2,270 buttons; the primary
   decision (`view`, `compare`, `inspect`) is buried among them.
4. **Weak information hierarchy.** The score, verdict, car name, price and actions have
   similar visual weight. Tiny metadata is hard to scan.
5. **No comparison workflow.** A buying decision needs “compare these 3”, not 454
   independent cards.
6. **Onboarding and shortlist look like two products.** `/onboarding` is dark; the
   shortlist is light beige. The onboarding form is developer-facing JSON.
7. **Mobile is a desktop layout squeezed.** Filters become a modal; cards become huge
   vertical blocks; the first useful item is below the fold.
8. **No empty/setup state.** The main page assumes a populated car database.
9. **No saved views or explainable sorting.** “Best match” is opaque.
10. **Maintainability.** One 1,536-line HTML file with inline CSS and JS does not scale
    to a generic, multi-category product.

## 2. Design direction: Decision Workbench

Do not make a prettier card feed. Make a **decision workbench**.

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ buy-scout   [Bicycle · 69168 · 50 km]   [Search]   [Fetch] [New search]  │
├──────────────┬──────────────────────────────────────────────┬──────────────┤
│ FILTERS      │ CANDIDATES                                   │ INSPECTOR    │
│              │                                              │              │
│ Saved view   │ ☐  Score  Verdict  Item        Price  km     │ Peugeot ...  │
│ Category     │ ☐  100    INSPECT  KTM ...     590 €  25 km  │ €6,999       │
│ Region       │ ☐   96    INSPECT  VW ...     5,595  160k    │ 92,000 km    │
│ Price        │ ☐   94    ASK      ...         5,800  164k    │              │
│ Distance     │ ... virtualized rows ...                     │ Why?         │
│ Evidence     │                                              │ Price signal │
│ Source       │ [Compare selected (0/4)]                     │ Questions    │
│              │                                              │ AI brief     │
└──────────────┴──────────────────────────────────────────────┴──────────────┘
```

### Primary layout

- **Top bar:** active brief chip, global search, fetch/analysis job status, “New search”.
- **Left rail:** saved views + a small number of high-value filters. Advanced filters
  collapse into a sheet.
- **Center:** virtualized candidate table. Columns:
  `select | score | verdict | item | price | year | km | distance | evidence | source`.
  Mobile switches to a compact card list with a sticky filter button.
- **Right inspector:** selected item detail. Tabs: Overview, Why this verdict, Price
  history, Research, Seller message. No full-screen modal for normal inspection.
- **Compare tray:** select 2–4 items, compare on fixed rows (price, km, year, distance,
  evidence, verdict, risks).

### Onboarding

A full-screen, 5-step wizard, category-driven:

```text
1. What are you buying?          category cards / search
2. Where and what budget?        postcode, radius, purchase, reserve
3. What must be true?            category pack questions (not JSON)
4. What do you prefer?           preferences, evidence requirements, keywords
5. Sources and schedule          source assessment, opt-in schedule, review
```

- Progress indicator; back/next; save and resume.
- Category pack owns the fields; no car assumptions.
- Review screen shows the final brief in human-readable form.
- On confirmation, run the first fetch or show “manual import” if no source exists.
- No cron install until the user explicitly confirms.

### Visual language

Keep the **editorial/serif** character that already distinguishes buy-scout, but make it
a deliberate system:

- neutral warm canvas, dark ink, one accent (blue/green for inspect, amber for ask, red
  for reject);
- body text 14–16px, metadata 12–13px minimum;
- tabular numerals for price, km, score;
- 8px spacing grid, 1px rules, no card-within-card borders;
- one density toggle (comfortable/compact);
- light/dark from the same tokens;
- no gradients, no decorative dashboard chrome.

### Interaction rules

- Selecting a row opens the inspector without navigating away.
- `j/k` or arrows move selection; `Enter` opens; `x` compares; `Escape` closes.
- Filters update the URL so a view is shareable/bookmarkable locally.
- Results are virtualized; the DOM contains only the visible window plus overscan.
- Actions: one primary (`Inspect`/`Review`), one overflow menu (`Watch`, `Skip`, `Gone`,
  `Save`).
- All destructive actions confirm once and offer Undo.
- Job progress is a persistent status strip, not a disabled button.

## 3. Library research

### Option A — React + Vite + shadcn/ui (recommended)

```text
React 19
Vite
Tailwind CSS v4
shadcn/ui (Base UI default; Radix still supported)
TanStack Table v9
TanStack Virtual v3
React Hook Form + Zod
TanStack Query
Base UI primitives (or React Aria where needed)
Recharts or uPlot for price history
Playwright for E2E
```

Why:

- **shadcn/ui is code you own**, not a runtime component package; Base UI became the
  default in July 2026, while Radix remains supported. It supports React 19 and Tailwind v4.
- **TanStack Table v9** reached stable in August 2026; it is headless, so the workbench
  can use a real table without adopting a grid vendor.
- **TanStack Virtual v3** is designed for exactly the 454-row/100k-pixel problem; it
  virtualizes rows and supports dynamic measurement.
- **Base UI** targets ARIA APG and WCAG 2.2, is MIT, and is actively maintained.
- **React Aria** is a strong alternative if accessibility is the absolute priority and
  the team is willing to build more styling.
- **Zod** is already in the backend; sharing schemas with forms reduces drift.

Costs:

- adds a Vite build and a frontend dependency tree;
- a real rewrite of the 1,536-line inline UI;
- must keep the Node API stable while replacing the client;
- bundle and test surface increase.

### Option B — Svelte 5 + SvelteKit + Skeleton

```text
Svelte 5 / SvelteKit
Skeleton UI
svelte-headless-table or @humanspeak/svelte-headless-table
Superforms + Zod
```

Why:

- smaller runtime and less boilerplate;
- Svelte 5 runes fit local reactive state;
- Skeleton provides accessible Tailwind components;
- headless Svelte table supports virtualization and typed columns.

Costs:

- smaller ecosystem and fewer ready-made data-table examples;
- SvelteKit’s server/routing model is more than this local SPA needs;
- the team and existing code are TypeScript/Node, but not Svelte;
- migration is still a rewrite.

### Option C — HTMX 4 + server-rendered HTML

Why:

- ~16k min.gz, dependency-free, keeps the current server-driven model;
- excellent for filters, pagination, job polling and progressive enhancement;
- no SPA bundle, no client state framework.

Costs:

- 454-row virtualized table, compare tray, wizard state and inspector interactions become
  server/template work;
- htmx 4.0 was released in August 2026 but is not yet the npm `latest` line;
- less suitable for a rich client-side workbench;
- needs a template layer and careful partial rendering.

**Verdict:** good for a small, mostly server-rendered tool; not the best fit for this
decision workbench.

### Option D — keep vanilla, add a table/virtualization library

- lowest migration risk;
- but the current 1,536-line inline file and duplicated card actions remain;
- no component system or form model;
- likely a dead end for a generic multi-category UI.

## 4. Comparison

| Criterion | React + shadcn | Svelte + Skeleton | HTMX | Vanilla+ |
|---|---|---|---|---|
| Data table / virtualization | Excellent (TanStack v9 + Virtual) | Very good | Hard | Hard |
| Accessible primitives | Excellent (Base UI/React Aria) | Good | Manual | Manual |
| Onboarding forms | Excellent (RHF + Zod) | Excellent (Superforms) | Good | Manual |
| Bundle/runtime | Medium | Small | Smallest | Small |
| Build complexity | Medium | Medium | Low | Lowest |
| Ecosystem / hiring | Largest | Smaller | Niche | Niche |
| Migration cost from current UI | High | High | Medium | Low |
| Fit for decision workbench | **Best** | Strong | Weak | Weak |

## 5. Charts and smaller libraries

- **Recharts** is sufficient for one price-history line and small score bars; SVG is fine
  at hundreds of points and component composition matches React.
- **uPlot** is the better choice if price history becomes dense/time-series heavy.
- **ECharts** is overkill for this UI unless many chart types are required.
- **cmdk** for a command palette (`/` to search, `g i` to inspect, `c` to compare).
- **Sonner** for toasts if using shadcn.
- **Motion** only for inspector transitions; CSS transitions are enough initially.
- Avoid a full grid vendor (AG Grid/MUI DataGrid) until column pinning, grouping and
  enterprise features are actually needed; TanStack Table is enough.

## 6. Recommended migration plan

### Phase UI-0 — prototype, no production changes

Implemented in [`web/`](../web/README.md).

- React 19 + Vite shell with 120 fake rows.
- TanStack Virtual, verdict-first photo tickets and a loupe.
- Three-pane workbench, explicit compare action, mobile filter sheet and loupe.
- Measured at 1440×1000: **~583 DOM nodes, 17 mounted tickets, 1,000 px page height**.
- Measured at 390×844: **no horizontal overflow**.
- Still to do before production: real API data, URL state, shadcn/Base UI primitives,
  Playwright flows and the new v9 `useTable` feature API.

### Phase UI-1 — shell and tokens

- Vite React entry served by the existing Node server (`/app` or root behind a flag).
- Tailwind v4 tokens; light/dark; typography; focus styles.
- Keep the old UI at `/legacy` until parity.

### Phase UI-2 — virtualized shortlist

- TanStack Table v9 + Virtual v3.
- URL-driven filters; saved views; empty state.
- Row selection, keyboard navigation, primary/overflow actions.

### Phase UI-3 — inspector and compare

- Side inspector with Overview / Why / Price / Research / Message tabs.
- Compare tray for 2–4 items.
- Undo for decisions.

### Phase UI-4 — onboarding wizard

- Five-step wizard driven by category packs.
- Human-readable review; schedule opt-in; source assessment.
- Replace the JSON textarea.

### Phase UI-5 — parity and cutover

- Car + bicycle + generic.
- Playwright E2E for onboarding, filtering, compare, decisions.
- Remove inline HTML UI only after parity; keep `/legacy` for one release.

## 7. Acceptance criteria

```text
Initial DOM nodes:          < 2,500 (50 visible rows)
Page height with 500 rows:  viewport-sized, not 100k px
Row scroll:                 60fps on a 2020-class laptop
Onboarding:                 5 steps, no JSON, resumable
Keyboard:                   full table/inspector flow
A11y:                       WCAG 2.2 AA, visible focus, labels, reduced motion
Filters:                    URL state + saved views
Compare:                    2–4 candidates with fixed comparison rows
Mobile:                     card list + filter sheet; no horizontal scroll
E2E:                        Playwright covers onboarding, filter, inspect, compare, decide
```

## 8. Sources

- shadcn/ui Tailwind v4 and React 19:
  https://ui.shadcn.com/docs/tailwind-v4
- shadcn/ui Base UI default (July 2026):
  https://ui.shadcn.com/docs/changelog/2026-07-base-ui-default
- shadcn/ui Base UI migration notes:
  https://github.com/shadcn-ui/ui/discussions/9562
- TanStack Table v9 stable (2026-08-04):
  https://github.com/TanStack/table/releases/tag/%40tanstack/react-table%409.0.0
- TanStack Table:
  https://github.com/tanstack/table
- TanStack Virtual:
  https://tanstack.com/virtual/latest
- Base UI:
  https://base-ui.com/
- React Aria:
  https://react-spectrum.adobe.com/react-aria/
- htmx:
  https://htmx.org/
- Svelte headless table:
  https://table.svelte.page/
- Skeleton UI:
  https://www.skeleton.dev/
- Charting comparison:
  https://www.ridhwaan.xyz/blog/choosing-a-charting-library-echarts-d3-recharts-plotly-chartjs-deckgl/

## 9. Recommendation

**Choose Option A: React 19 + Vite + Tailwind v4 + shadcn/ui on Base UI + TanStack Table v9 + TanStack Virtual v3 + React Hook Form/Zod + TanStack Query.**

It is the best fit for a data-dense, accessible, local-first decision workbench and the
only option that directly solves the 454-card/102k-pixel problem without inventing a table.

Do not rewrite the backend. Keep the Node/SQLite API and introduce the new client behind a
feature flag, then remove the legacy UI after Playwright parity.

If the priority is **minimum dependencies and a server-rendered tool**, choose Option C
(HTMX), but accept that compare, virtualization and the wizard will be more work.

## 10. Muse Spark 1.3 review

Model: **`muse-spark-1.3-contributor`** via OpenCode Go.

The first attempt returned `403 RegionError`; a later retry succeeded on
`https://opencode.ai/zen/go/v1/chat/completions`. The review below is from the exact model,
not a fallback. A preliminary fallback review by `deepseek-v4-pro` was used while the
region error was active; this section supersedes it.

### What it said was working

- The virtualized three-pane ledger fixes the old 454-card/16,760-node/102k-pixel failure.
- The table restores scanning: photo, name, price, distance, fit and evidence in one sweep.
- The inspector is the right structure: hero photo, gallery, price, facts, seller notes,
  evidence.
- The left rail respects hard gates.

### Ranked problems

1. **False score precision.** `100.0`, `99.4`, `99.3`, `98.9` make eleven rows look
   meaningfully different when they are not. The top pick is 49 km away at 709 € while a
   row six places down is 3 km away at 564 €. The sort is not the buyer's sort.
2. **Verdict semantics are mixed.** Ask is a question, Inspect is an action, Watch is a
   bookmark, but all three are the same outline pill. The top row says Ask while the
   inspector says “frame size or brake type is missing” — which one?
3. **The fit cell is unreadable.** Size, brake type and condition are crammed into grey
   microcopy. These are the three facts a used-bike buyer checks first.
4. **Compare is undiscoverable.** The only affordance is a naked checkbox and a footer
   line. The old compare promise is invisible until two boxes happen to be checked.
5. **Trust is muted.** Source (marketplace, shop, manual) is the lowest-contrast text in
   the row, although it is a scam/dealer/private signal.
6. **Proof is below the fold.** The comparable-price band is the reason 709 € is plausible,
   but it sits below seller prose.
7. **Photos are still posters.** Thumbnails cannot show rust, cracks or drivetrain wear.
   The hero/gallery direction is right, but it needs photo count, zoom, broken-photo and
   one-photo-only states, plus close-ups and defect notes.

### Identity

The mineral palette, Newsreader and Plex Mono read as a ledger rather than SaaS. That is
distinctive enough to keep. The chartreuse is **not earned as a full-row wash**; it should
be reserved for compare/selection where it carries meaning. The category still needs one
mechanical anchor (rust, rubber, oxide) rather than more editorial polish.

### Five shippable changes

1. Round scores to whole numbers and add a one-line reason.
2. Replace Ask/Inspect/Watch pills with one next action plus a secondary menu.
3. Split the fit cell into three chips: size, brakes, condition.
4. Promote trust and proof: source/verified badge near the price; evidence and price band
   above the fold.
5. Make compare explicit: sticky “Compare (2)” bar with photo thumbnails, plus a
   “Select top three” action.

### Remove

- Decimal scores.
- Naked checkboxes without a label or count.
- Muted source text.
- Chartreuse on non-actionable rows.
- The separate gallery strip; merge photo count into the listing header.
- The duplicate below-fold price band.

### Applied in response

- Scores now render as whole numbers.
- Fit is three visible chips.
- Source has a coloured trust dot and more width.
- Selection is a pale tint with a chartreuse edge; chartreuse is no longer a full-row wash.
- Price position moved above seller notes and the verdict explanation.
- Photo count, full-screen viewer and thumbnails are in place.
- Compare tray shows price and distance ranges.

### Still open

- Replace mixed verdict pills with a next-action model.
- Make compare persistently discoverable.
- Replace stock gallery images with listing close-ups and defect annotations.
- Add source/date/confidence to evidence.
- Add a real compare matrix.
