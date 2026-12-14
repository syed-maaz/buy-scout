# buy-scout workbench prototype (UI-0)

A bounded prototype of the proposed three-pane decision workbench. It uses sample data only
and does not touch the production UI or API.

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
- TanStack Table v9 (legacy compatibility adapter) sorting
- TanStack Virtual row virtualization
- three-pane layout: filters, candidate ledger, inspector
- compare tray for 2–4 candidates
- responsive mobile filter sheet and inspector
- keyboard-selectable rows, visible focus, reduced-motion guard

## Measured result

At 1440×1000 with 120 sample rows:

```text
DOM nodes:       ~780
Mounted rows:    21–24
Page height:     1000 px (viewport height)
Mobile overflow: none at 390 px
```

The old UI at the same viewport had 454 rendered cards, 16,760 nodes, 2,737 buttons and a
102,359 px page.

## Deliberate scope

- sample data, no API integration;
- photos are Unsplash stock images for the prototype only; production uses listing photos;
- no shadcn/Base UI yet; native controls plus custom CSS keep the prototype small;
- TanStack Table v9 is used through its v8-compatibility adapter; the production migration
  should use the new `useTable` feature API;
- URL state, real filters, saved views, compare matrix and Playwright tests come in UI-1+.

The design direction and full migration plan are in
[`docs/UI-RESEARCH.md`](../docs/UI-RESEARCH.md).
