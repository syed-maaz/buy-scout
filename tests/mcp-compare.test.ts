import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, upsertListing } from "../src/db/index.js";
import { buildManualListing } from "../src/core/manual.js";
import { handleRequest } from "../src/mcp/protocol.js";

test("compare_candidates returns side-by-side evaluations", () => {
  const dir = mkdtempSync(join(tmpdir(), "buy-scout-mcp-compare-"));
  const db = openDb(join(dir, "test.db"));
  try {
    const a = buildManualListing({ title: "VW Passat A", url: "https://example.test/a", priceEur: 6000, mileageKm: 120000, year: 2013, fuel: "Diesel", transmission: "Automatik", bodyType: "Kombi", seats: 5, doors: 4, hasIsofix: true, city: "Walldorf", zip: "69190", description: "Scheckheft" });
    const b = buildManualListing({ title: "VW Passat B", url: "https://example.test/b", priceEur: 6500, mileageKm: 150000, year: 2012, fuel: "Diesel", transmission: "Automatik", bodyType: "Kombi", seats: 5, doors: 4, hasIsofix: true, city: "Walldorf", zip: "69190", description: "Scheckheft" });
    upsertListing(db, a);
    upsertListing(db, b);
    const response = handleRequest(db, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "compare_candidates", arguments: { items: [{ source: a.source, externalId: a.externalId }, { source: b.source, externalId: b.externalId }] } },
    });
    const result = response?.result as { isError: boolean; structuredContent: { items: Array<{ evaluation: { score: number } }> } };
    assert.equal(result.isError, false);
    assert.equal(result.structuredContent.items.length, 2);
    assert.ok(result.structuredContent.items[0].evaluation.score >= result.structuredContent.items[1].evaluation.score);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
