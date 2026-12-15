# buy-scout Design System — Bench & Loupe

> **Source of truth for the hybrid design implemented in [`web/`](../../web/README.md).**
> Production UI is still the legacy car-first page; this system describes the new client.
>
> **Updated:** 2026-12-15
> **Status:** UI-1 real API wiring
> **Research:** [UI-RESEARCH.md](../../docs/UI-RESEARCH.md)
> **Proposal:** [UI-PROPOSAL.md](../../docs/UI-PROPOSAL.md)

When building a page, check `design-system/pages/` first. A page-level file overrides this
master. No page files exist yet.

## 1. Product

buy-scout is a local-first buying instrument for expensive used goods. The first two
categories are family cars and bicycles. The user is a careful private buyer making a
high-consequence decision, not an analyst monitoring a dashboard.

The screen has one job: **decide which listing deserves inspection.**

## 2. Principles

1. **Verdict first, proof second.** The deterministic verdict decides what gets attention.
   The evidence explains it; it never outranks it.
2. **The instrument clears, it does not scroll.** A 500-listing queue should feel like a
   queue, not a 100,000px document.
3. **Photos are evidence, not decoration.** The listing photo, count, viewer and notes are
   part of the decision.
4. **Calm surface, one signal.** The mineral canvas is quiet; chartreuse appears only for
   compare/selection.
5. **Category-neutral.** No bicycle-only or car-only layout. Labels, hard gates and fit
   come from the category pack.
6. **Plain language.** One verb per action. “Inspect”, “Ask”, “Watch”, “Reject”.

## 3. Design dials

```text
Variance  5/10  Purposeful, not experimental
Motion    2/10  Feedback only; no decorative animation
Density   8/10  High information density, fixed-height tickets
```

## 4. Colour

| Role | Hex | Token |
|---|---|---|
| Canvas | `#E6E9E3` | `--canvas` |
| Surface | `#F7F8F3` | `--surface` |
| Surface 2 | `#EEF0EA` | `--surface-2` |
| Ink | `#151D19` | `--ink` |
| Muted | `#5C6861` | `--muted` |
| Faint | `#89958C` | `--faint` |
| Line | `#C2C9BF` | `--line` |
| Line strong | `#8B978D` | `--line-strong` |
| Compare signal | `#D9EE74` | `--compare` |
| Compare ink | `#1A230D` | `--compare-ink` |
| Inspect | `#116348` | `--inspect` |
| Ask | `#915800` | `--ask` |
| Watch | `#4E5B50` | `--watch` |
| Reject | `#96352B` | `--reject` |
| Focus | `#2447D8` | `--focus` |

Rules:

- **Chartreuse is earned.** It is reserved for compare buttons, the compare drawer and the
  selected-ticket edge. It is not a decorative row wash.
- Verdicts are **outline stamps** in deep green, ochre, green-grey and red. They are not
  filled pills.
- Surfaces are cool mineral, not warm cream/paper.
- One accent family per screen. Do not introduce a new brand colour for a component.

## 5. Typography

| Role | Face | Use |
|---|---|---|
| Display | **Newsreader Variable** | Page/ticket/loupe titles, prices, brand |
| UI/body | **IBM Plex Sans Variable** | Navigation, labels, prose, controls |
| Data | **IBM Plex Mono** | Prices, distance, evidence, scores, timestamps |

Rules:

- Titles use Newsreader at 500; prices use Newsreader 500 with tabular mono fallback only
  where alignment is needed.
- Prices and distances are monospaced or tabular. They should read like instrument output.
- Labels are sentence case. Verdict stamps may be uppercase Plex Mono with 0.06em tracking.
- Body 14px; ticket title 14px; metadata 9–11px. Do not go below 9px.
- No additional display face, no gradient text, no italic emphasis.

## 6. Space, shape, elevation

```text
Spacing     4 / 8 / 12 / 16 / 24 / 32
Radius      2px
Borders     1px hairline; 1px ink for strong section boundaries
Shadows     only the compare drawer: 4px 4px 0 rgba(21,29,25,0.18)
```

No card grid. No rounded rectangles inside rounded rectangles. No drop shadows on tickets.

## 7. Layout

```text
Top bar       58px
Brief rail    236px
Queue         1fr
Loupe         380px
```

- The page is a fixed-viewport workbench; only the queue and loupe scroll.
- Queue tickets are 96px tall and virtualized.
- Loupe is a fixed inspector with a sticky action bar.
- Compare drawer is a bottom overlay, maximum 3 items.
- Mobile: brief rail becomes a filter sheet; loupe becomes a sheet; queue is full width.

Breakpoints:

```text
1320px  tighten queue columns and drawer width
1180px  hide loupe; open it as a sheet
860px   hide brief rail; show Filters button
560px   compact top bar; stack compare drawer
```

## 8. Components

### Button

- `primary`: ink background, surface text.
- `quiet`: transparent, 1px line border.
- `dark`: compare ink background, compare signal text (compare drawer only).
- Height 30px, 12px label, no gradient.

### Stepper / segmented

- Steppers replace sliders in the brief rail.
- Minus/plus 27×30; value in Plex Mono.
- Segmented controls use a 1px border; active is ink fill.
- Labels are sentence case.

### Verdict stamp

```text
.inspect  #116348
.ask      #915800
.watch    #4E5B50
.reject   #96352B
```

Outline only, 18px high, 8px Plex Mono, uppercase. Never use a fill.

### Fit tag

```text
FIT      green tint, green border
?        ochre tint
NO FIT   red tint
```

Always paired with the frame size or the words “size ?”.

### Queue ticket

- 96px fixed height.
- Photo 88×72 + title + one fact line + fit tag + distance + source + evidence bar.
- Verdict stamp beside title.
- Price at right in Plex Mono, with posted age below.
- One explicit `Compare` button at the far right.
- No score column, no table headers, no checkbox.

### Photo lead

- Full-width 4:3 hero; photo count in the bottom-left.
- Three-thumbnail strip below; active thumbnail has a dark border.
- Clicking hero opens the full-screen viewer.
- Always show a count; a one-photo listing must say so.

### Loupe

- Photo lead, title, price, readings, listing facts, price position, why, seller notes,
  questions.
- Sticky bottom action bar: Inspect, Ask, Watch, Reject.
- Score is a reading, never the main hierarchy.
- “Compare” is available in the readings row.

### Compare drawer

- Maximum 3 items.
- Each item: photo, title, price, fit, evidence.
- Clear action; Open comparison disabled below 2 items.
- Chartreuse is used here as the only large signal.

## 9. Interaction

- Clicking a ticket opens the loupe; no navigation.
- Compare is explicit; never hidden behind a checkbox.
- Escape closes sheets and the photo viewer.
- Focus ring uses `--focus` at 2px with 2px offset.
- Motion is limited to 110ms background/border transitions when
  `prefers-reduced-motion` allows it.
- Empty queue explains how to widen the gates.

## 10. Content voice

- Plain, specific, sentence case.
- “Find a trekking bike near 69168.”
- “Verdict first. Open a ticket to inspect.”
- “No candidates pass these gates.”
- Avoid “Best match”, “AI-powered”, “smart”, “seamless”.
- Use seller language: frame, brakes, drivetrain, posted, distance, source.

## 11. Do / Don't

| Do | Don't |
|---|---|
| Keep photos and facts together | Use photo cards as decoration |
| Show verdict as a stamp | Use filled traffic-light pills |
| Use chartreuse for compare | Wash entire rows in chartreuse |
| Virtualize the queue | Render 500 tickets |
| Use steppers in the brief rail | Add 17 sliders/selects |
| Keep the loupe open | Send the user to a new page |
| Explain empty states | Leave a blank table |
| Use Plex Mono for numbers | Use display serif for every number |

## 12. Implementation status

- Implemented in [`web/src/styles.css`](../../web/src/styles.css) and
  [`web/src/App.tsx`](../../web/src/App.tsx).
- Wired to the real local API behind `/next` and `BUY_SCOUT_UI=next`.
- Production UI has not been replaced yet; it remains the default at `/`.
- Next: generic bicycle wiring, onboarding handoff, real compare matrix, close-up listing
  photo evidence, source/date/confidence and Playwright coverage.
