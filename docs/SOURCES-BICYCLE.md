# Bicycle source assessment

> Phase II source-discovery record. Last updated: 2026-12-06.

## Decision

No automated bicycle marketplace adapter is enabled yet. The supported Phase II path is a
**manual JSON import** into the generic listing store. This is deliberate: a source is not
enabled until its access method, terms and data quality are assessed.

## Supported import path

```bash
npm run import:generic -- --category bicycle --file fixtures/bicycle-sample.json
```

or through the first-run page:

```text
http://127.0.0.1:8124/onboarding
```

The import stores a `GenericListing` in SQLite (`generic_listings`) and evaluates it with
the bicycle pack. The same rows are exposed by the UI and MCP generic read tools.

## Candidate sources

| Source | Data | Access | Status |
|---|---|---|---|
| Kleinanzeigen | title, price, city, description, photos | HTML/search; terms require care | **not enabled**; manual URL/JSON only until access is reviewed |
| Local bike shops | new/used inventory, size, condition | shop website / API | **not assessed** |
| Manufacturer refurbished stores | model, size, condition, warranty | shop website | **not assessed** |
| Classifieds / forums | detailed specs, seller history | varies | **not assessed** |
| eBay / marketplace APIs | structured listings | official API, credentials | **not assessed** |

## Required assessment before enabling a source

For each candidate, record:

- data fields and completeness
- robots.txt, terms and written-permission status
- access method (HTML, JSON, RSS, API, email alert, manual)
- anti-bot behaviour and polite request rate
- update frequency
- login/personal-data requirements
- failure mode and fallback
- source owner/contact and review date

## Why manual first

Manual import proves the **generic engine** without:

- building a brittle scraper,
- violating a marketplace's terms,
- hiding source-access risk inside an adapter.

An automated bicycle adapter is a later, separately assessed addition.
