import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db/index.js";
import { saveGenericBrief, upsertGenericListing } from "../src/db/generic.js";
import { bicycleFixture } from "../src/domain/bicycle/manual.js";
import { buildOnboardingBrief } from "../src/onboarding/build.js";
import { handleRequest } from "../src/mcp/protocol.js";

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), "buy-scout-mcp-generic-"));
  return { db: openDb(join(dir, "test.db")), dir };
}

test("MCP advertises generic read tools", () => {
  const { db, dir } = tempDb();
  try {
    const response = handleRequest(db, { jsonrpc: "2.0", id: 1, method: "tools/list" });
    const tools = (response?.result as { tools: Array<{ name: string }> }).tools.map((tool) => tool.name);
    assert.ok(tools.includes("list_generic_candidates"));
    assert.ok(tools.includes("get_generic_listing"));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("MCP lists and reads bicycle candidates", () => {
  const { db, dir } = tempDb();
  try {
    const brief = buildOnboardingBrief({
      category: "bicycle",
      zip: "69168",
      radiusKm: 50,
      purchaseMaxEur: 800,
      reserveEur: 150,
      hard: { type: "trekking", frameSizeCm: 54, wheelSizeInch: 28, brakes: "disc", condition: "used" },
      sources: ["manual"],
    });
    saveGenericBrief(db, brief);
    const bike = bicycleFixture({ externalId: "bike-mcp" });
    upsertGenericListing(db, "bicycle", bike);

    const list = handleRequest(db, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "list_generic_candidates", arguments: { category: "bicycle" } },
    });
    const listResult = list?.result as { structuredContent: { count: number; items: Array<{ evaluation: { verdict: string } }> }; isError: boolean };
    assert.equal(listResult.isError, false);
    assert.equal(listResult.structuredContent.count, 1);
    assert.equal(listResult.structuredContent.items[0].evaluation.verdict, "inspect");

    const one = handleRequest(db, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_generic_listing", arguments: { category: "bicycle", source: bike.source, externalId: bike.externalId } },
    });
    const oneResult = one?.result as { structuredContent: { listing: { externalId: string } }; isError: boolean };
    assert.equal(oneResult.isError, false);
    assert.equal(oneResult.structuredContent.listing.externalId, "bike-mcp");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
