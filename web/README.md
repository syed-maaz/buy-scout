# buy-scout workbench (UI-1)

The hybrid **Bench & Loupe** UI connected to the real local API. It is feature-flagged;
the old UI remains the default.

## Run

Build the client and serve it from the local Node server:

```bash
npm run ui:prototype:build
npm run ui:next
# http://127.0.0.1:8124/next
```

Or start the normal server and open `/next`:

```bash
npm run ui
# http://127.0.0.1:8124/next
```

Normal server + Vite dev client:

```bash
npm run ui
npm run ui:prototype
# http://127.0.0.1:5173
```

The Vite dev server proxies `/api` to `127.0.0.1:8124`.

## Feature flag

| Route | UI |
|---|---|
| `/` | legacy UI by default |
| `/legacy` | legacy UI |
| `/next` | Bench & Loupe |
| `/?ui=next` | Bench & Loupe at root |
| `/?ui=next` or `BUY_SCOUT_UI=next` | root uses Bench & Loupe |
| `/onboarding` | existing onboarding |

The `ui:next` script sets `BUY_SCOUT_UI=next` for the server process.

## What it validates

- React 19 + Vite shell
- TanStack Virtual queue virtualization
- real `/api/listings` + `/api/criteria` data
- real listing images with broken-image fallback
- verdict-first queue: no score column, no table headers, no row checkboxes
- brief rail: price, distance, family fit, evidence floor
- explicit compare action and three-item drawer
- photo count, photo viewer, listing facts, seller notes, evidence bars
- real actions through `POST /api/action`
- loading, error and empty states
- responsive mobile filter sheet and loupe

## Measured result

Against the current local database at 1440×1000:

```text
Candidates:      437 default candidates
DOM nodes:       ~563
Mounted tickets: 17
Page height:     1000 px (viewport height)
Mobile overflow: none at 390 px
```

The old UI at the same viewport rendered all 454 cards: 16,760 nodes, 2,737 buttons and
102,359 px page height.

## Deliberate scope

- car listings are wired to the real API; generic bicycle still uses `/onboarding` and the
  generic API;
- `Ask` is recorded as API action `inspect` with a note; `Reject` is recorded as `skip`;
- compare selection is local and disappears on reload;
- no shadcn/Base UI yet; native controls plus custom CSS keep the client small;
- no URL state, saved views, compare matrix or Playwright coverage yet;
- some marketplace image URLs are already dead; the UI shows a fallback, but the source
  record still points at the dead image;
- production UI is still the legacy page; `/next` is the evaluation path.

The design direction and full migration plan are in
[`docs/UI-RESEARCH.md`](../docs/UI-RESEARCH.md). The accepted Muse Spark proposal is in
[`docs/UI-PROPOSAL.md`](../docs/UI-PROPOSAL.md).
