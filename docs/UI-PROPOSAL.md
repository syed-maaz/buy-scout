# Muse Spark 1.3 design proposal

> **Status: hybrid implemented and wired to the real local API (UI-1).** The Muse
> queue/loupe structure is in place;
> the mineral palette, Newsreader/Plex, photo strip and compact search were retained.
> **Model:** `muse-spark-1.3-contributor` via OpenCode Go
> **Input:** current workbench screenshot, 2026-12-14
> **Predecessor:** [UI-RESEARCH.md](./UI-RESEARCH.md)

## Concept: Bench & Loupe

> A workbench that measures every listing against your body, budget and proof in one
> pass, then dissects one candidate under the loupe — not a spreadsheet you scroll, an
> instrument you clear.

## 1440 first screen

```text
+--------------------------------------------------------------------------------+
| b buy-scout  [BICYCLE | 69168 50km | <=800 EUR v]     2h ago         [Fetch now] |
+----------+------------------------------------------------+--------------------+
| BRIEF    | QUEUE 486 > Inspect(12) Ask(31) Watch(8) [Fit!] | LOUPE B-028        |
| 220px    +------------------------------------------------+ + photo 4:3        |
| <=800 EUR| [img] Canyon Commuter 7  52cm FIT  709 EUR 49km | Canyon Commuter 7  |
| <=50km   |       Urban 27.5 Nexus | ######.... 83% [INSPECT]| 709 EUR  -86 EUR [INSPECT]
| Fit:     +------------------------------------------------+ + ruler 641-817    |
| 178cm/   | [img] Riese Nevo 48cm ?BRAKES 658 EUR 21km     | Frame 52 Wheel 28  |
| 52-54cm  |       Comfort full-susp | ##........ 52% [ASK]  | Brakes ? Drive ?   |
| [INSPECT]| +------------------------------------------------+ Seller: shop 14d   |
| [ASK]    | [img] KTM Macina 50cm FIT 745 EUR 12km        | [Ask][Watch][Reject]|
| Evidence +------------------------------------------------+ Notes + source >   |
| only 60%+| virtualized fixed 96px tickets, 486 total       |                    |
+----------+------------------------------------------------+--------------------+
```

## 390 mobile

```text
+--------------------------------+
| b buy-scout [BICYCLE 69168 v]  |
| <=800 EUR 50km Fit OK | [Filter]|
+--------------------------------+
| Inspect(12) | Ask(31) | Watch  |
+--------------------------------+
| [photo] Canyon Commuter 7      |
| 709 EUR 49km 52cm FIT #### 83% |
| [INSPECT >]                    |
+--------------------------------+
| [photo] KTM Macina 745 EUR ... |
| [ASK >] tap opens loupe sheet  |
+--------------------------------+
| [=] Compare(2) sticky bottom   |
+--------------------------------+
```

## Hierarchy

- **Dominates:** photo, price, verdict stamp. The inspect-or-skip decision should take
  under two seconds.
- **Secondary:** fit tag, distance, evidence meter, price delta.
- **Hidden:** full listing facts, seller prose, source URL, fetch log, raw score math.
- **Never dominates:** the score number. The verdict tier does.

## Components

### Brief rail (220px)

- budget, radius, rider height/inseam entered once
- three hard-gate levers only: fit window, max price, evidence floor
- verdict tabs above queue: Inspect, Ask, Watch, Reject
- no free-text search in this rail

### Queue

- fixed 96px tickets, TanStack Virtual
- grouped by verdict tier
- photo 96×72, hard-cropped, left
- title 14px semibold + one facts line 12px
- right: price 16px mono, distance, 64px evidence bar, stamped verdict
- no table headers
- no checkboxes
- no score column

### Loupe (380px)

- 4:3 photo, `1 of 3`, view larger
- title 24px serif; price 28px mono with delta
- Ask / score / evidence as readings
- listing facts as two-column definition list
- price position as horizontal ruler
- seller notes collapsed to three lines
- sticky action bar: Inspect, Ask, Watch, Reject

### Compare

- bottom drawer, maximum 3
- photo + price + fit + evidence side by side
- Inspect buttons inside the drawer

### Actions

- one primary per ticket: the deterministic verdict
- secondary actions only in the loupe

## Type and colour

Muse proposes:

```text
paper       #F6F3EB
ink         #1C1A15
hairline    #E3DCCB
Inspect     #0F6B3A
Ask         #8A6D00
Watch       #5A5A52
Reject      #B3251E
headlines   Fraunces 28/24
body        Inter 13/12
numbers     IBM Plex Mono, tabular
```

Verdicts become **outline stamps**, not filled pills. The mechanical anchor is the price:
always Plex Mono, 22px in the loupe / 16px in the queue, with `€` suffix and
`±€ since seen` in 11px mono. It should read like a caliper.

## Onboarding handoff

Three steps: category → postcode/radius/budget → height/inseam. Then land on Bench with:

- queue pre-sorted Inspect-first
- loupe pre-opened on the first Inspect
- fit tag `52cm FIT for 178cm` highlighted
- handoff line: `12 to inspect, 31 need a question`
- one coachmark on the evidence bar

No empty state on first arrival.

## Five decisions to lock

1. Verdict tiers are mutually exclusive and computed locally; no ML re-rank after fetch.
2. Row height locked at 96px desktop / 132px mobile; photos pre-cropped.
3. Fit logic is one shared function for bicycle frame cm and car seat/usage, using the same
   `FIT / ? / NOFIT` tag.
4. Compare maximum is 3; stored in localStorage only, no accounts.
5. Evidence floor defaults to 60%; Reject is soft-hidden, never deleted.

## What Muse would remove

- score column
- table headers for price, distance, fit, evidence, source
- Evidence first / Lowest price toggle pills
- left sliders for price, distance, evidence
- row checkboxes and compare hint bar
- dashboard top chrome (`Last fetch`, split `New search`)
- blue fill Watch badges
- photo thumbnail strip in the inspector
- `vs comparable listings` link clutter

## Assessment before implementation

### Adopt

- verdict-first queue tabs
- remove the score column; keep score as a reading in the loupe
- fixed-height photo tickets instead of a spreadsheet header
- brief rail with only hard gates
- sticky loupe action bar
- compare maximum 3, localStorage
- onboarding handoff with a pre-opened first candidate
- outline verdict stamps instead of fills

### Adapt

- **Keep the mineral palette and Newsreader/Plex.** Muse’s return to warm paper
  `#F6F3EB` + Fraunces would reintroduce the generic editorial look the earlier design
  review rejected. The current cool mineral surface is the stronger identity.
- **Keep the photo strip.** The user explicitly asked for pictures and details; Muse’s
  proposal removes the strip. A count + hero + strip is better for used goods.
- **Keep a compact search.** Removing free-text search entirely is risky for 500+
  listings; put it behind a command icon rather than deleting it.
- **Define compare selection.** Muse removes checkboxes but does not say how items enter
  the compare drawer; this needs one explicit action on each ticket.

### Risks

- 96px tickets with three actions could become heavy at 500 rows; virtualizer helps, but
  the information density needs testing.
- Removing table headers may make price/distance ambiguous without labels.
- Warm paper + Fraunces is a visual regression; test only if Muse’s exact look is wanted.
- A pre-opened loupe reduces scanning space on smaller desktop widths.

## Implemented hybrid

The prototype now uses:

- verdict tabs and a virtualized 96px photo queue;
- no score column, table headers or row checkboxes;
- a brief rail with budget, distance, fit window and evidence floor;
- an explicit `Compare` action on each ticket;
- a three-item compare drawer;
- a photo-led loupe with full-screen viewer, listing facts, price position and seller notes;
- whole-number scores only in the loupe;
- sticky loupe actions for Inspect / Ask / Watch / Reject;
- the existing mineral palette and Newsreader/Plex type.

Kept against Muse's advice: the photo strip, the compact search toggle, and the cool
mineral palette instead of warm paper.

Still open: generic bicycle wiring, onboarding handoff, real compare matrix, close-up
listing-photo evidence and source/date/confidence in the evidence panel.

## Recommendation

Implement a **hybrid Bench & Loupe**:

1. Muse’s queue and loupe structure.
2. Current mineral/Newsreader/Plex identity.
3. Keep photos and the strip.
4. Add an explicit compare action and a 3-item drawer.
5. Keep a compact search behind an icon.
6. Build the onboarding handoff last.

Do not ship Muse’s warm-paper/Fraunces palette without a side-by-side visual test.
