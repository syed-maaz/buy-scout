# buy-scout workbench prototype (UI-0)

A bounded prototype of the hybrid **Bench & Loupe** design. It uses sample data only and
does not touch the production UI or API.

## Run

```bash
npm --prefix web install
npm run ui:prototype
# http://127.0.0.1:5173
```

Production build:

```bash
npm --prefix web run build
```

## What it validates

- React 19 + Vite shell
- TanStack Virtual row virtualization
- three-pane layout: brief rail, verdict-first queue, loupe
- 96px photo tickets, no score column or table headers
- compare drawer for up to 3 candidates
- photo count, gallery and full-screen viewer
- responsive mobile filter sheet and loupe
- visible focus and reduced-motion guard

## Measured result

At 1440×1000 with 120 sample rows:

```text
DOM nodes:       ~583
Mounted tickets: 17
Page height:     1000 px (viewport height)
Mobile overflow: none at 390 px
```

The old UI at the same viewport had 454 rendered cards, 16,760 nodes, 2,737 buttons and a
102,359 px page.

## Deliberate scope

- sample data, no API integration;
- photos are Unsplash stock images for the prototype only; production uses listing photos;
- no shadcn/Base UI yet; native controls plus custom CSS keep the prototype small;
- the queue is a virtualized list rather than a TanStack Table; the table dependency has
  been removed from the prototype;
- URL state, real filters, saved views, compare matrix and Playwright tests come in UI-1+.

The design direction and full migration plan are in
[`docs/UI-RESEARCH.md`](../docs/UI-RESEARCH.md).
