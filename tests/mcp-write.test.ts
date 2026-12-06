import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getLatestOutcome,
  latestUserActions,
  openDb,
  upsertDecision,
  upsertListing,
  type Db,
} from "../src/db/index.js";
import { handleRequest, handleRequestAsync } from "../src/mcp/protocol.js";
import { buildManualListing } from "../src/core/manual.js";

interface CallResult {
  isError: boolean;
  content: Array<{ type: string; text: string }>;
  structuredContent?: Record<string, unknown>;
}

function tempDb(): { db: Db; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "buy-scout-mcp-write-"));
  return { db: openDb(join(dir, "test.db")), dir };
}

const listing = buildManualListing({
  title: "Volkswagen Passat 2.0 TDI",
  url: "https://example.test/mcp-write",
  priceEur: 6500,
  mileageKm: 150000,
  year: 2013,
  fuel: "Diesel",
  transmission: "Automatik",
  bodyType: "Kombi",
  seats: 5,
  doors: 5,
  hasIsofix: true,
  city: "Walldorf",
  zip: "69190",
  description: "Scheckheftgepflegt",
});

function decision(id: string, externalId: string) {
  return {
    id,
    question: "Shortlist this car?",
    decision: "inspect",
    rationale: "passes hard gates",
    confidence: 1,
    evidenceJson: JSON.stringify({
      criteriaVersion: 18,
      criteriaBriefHash: "abc",
      listing: { source: "manual", externalId },
    }),
    createdAt: "2026-10-31T10:00:00.000Z",
  };
}

function withWriteFlag<T>(value: string | undefined, run: () => T): T {
  const previous = process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
  if (value === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
  else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = value;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
    else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = previous;
  }
}

function toolNames(db: Db): string[] {
  const response = handleRequest(db, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  const result = response?.result as { tools: Array<{ name: string }> };
  return result.tools.map((tool) => tool.name).sort();
}

function callTool(db: Db, name: string, args: Record<string, unknown>): CallResult {
  const response = handleRequest(db, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name, arguments: args },
  });
  assert.ok(response, "tools/call returns a response");
  return response.result as CallResult;
}

const READ_ONLY_TOOLS = [
  "compare_candidates",
  "evaluate_listing",
  "get_generic_listing",
  "get_listing",
  "get_search_brief",
  "health",
  "list_candidates",
  "list_generic_candidates",
];

test("write tools are absent from tools/list by default", () => {
  const { db, dir } = tempDb();
  try {
    withWriteFlag(undefined, () => {
      const names = toolNames(db);
      assert.deepEqual(names, READ_ONLY_TOOLS);
      assert.ok(!names.includes("record_action"));
      assert.ok(!names.includes("record_outcome"));
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("write tools/call is rejected by default", () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    withWriteFlag(undefined, () => {
      const result = callTool(db, "record_action", {
        source: "manual",
        externalId: listing.externalId,
        action: "watch",
      });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /BUY_SCOUT_MCP_ALLOW_WRITE=1/);
    });
    assert.equal(latestUserActions(db).size, 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("only the exact flag value 1 enables write tools", () => {
  const { db, dir } = tempDb();
  try {
    withWriteFlag("true", () => {
      assert.deepEqual(toolNames(db), READ_ONLY_TOOLS);
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("write tools are advertised when BUY_SCOUT_MCP_ALLOW_WRITE=1", () => {
  const { db, dir } = tempDb();
  try {
    withWriteFlag("1", () => {
      assert.deepEqual(toolNames(db), [...READ_ONLY_TOOLS, "run_fetch", "analyze_listing", "research_listing", "record_action", "record_outcome"].sort());
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_action writes a user action and returns ok", () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    withWriteFlag("1", () => {
      const result = callTool(db, "record_action", {
        source: "manual",
        externalId: listing.externalId,
        action: "watch",
        note: "  call seller  ",
      });
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.ok, true);
      assert.equal(result.structuredContent?.action, "watch");
      assert.equal(result.structuredContent?.note, "call seller");
    });
    const actions = latestUserActions(db);
    assert.equal(actions.get(`manual:${listing.externalId}`)?.action, "watch");
    assert.equal(actions.get(`manual:${listing.externalId}`)?.note, "call seller");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_action rejects an invalid action without writing", () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    withWriteFlag("1", () => {
      const result = callTool(db, "record_action", {
        source: "manual",
        externalId: listing.externalId,
        action: "buy",
      });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /action must be one of: inspect, watch, skip/);
    });
    assert.equal(latestUserActions(db).size, 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_action rejects a listing that does not exist", () => {
  const { db, dir } = tempDb();
  try {
    withWriteFlag("1", () => {
      const result = callTool(db, "record_action", {
        source: "manual",
        externalId: "does-not-exist",
        action: "inspect",
      });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /listing not found/);
    });
    assert.equal(latestUserActions(db).size, 0);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_outcome without a decision returns a clear error", () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    withWriteFlag("1", () => {
      const result = callTool(db, "record_outcome", {
        source: "manual",
        externalId: listing.externalId,
        outcome: "bought",
      });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /no decision exists/);
    });
    assert.equal(getLatestOutcome(db, "manual", listing.externalId), null);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_outcome writes against an existing decision", () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    upsertDecision(db, decision("decision-mcp", listing.externalId));
    withWriteFlag("1", () => {
      const result = callTool(db, "record_outcome", {
        source: "manual",
        externalId: listing.externalId,
        outcome: "rejected_after_viewing",
        notes: "rust on sills",
      });
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.ok, true);
      assert.equal(result.structuredContent?.outcome, "rejected_after_viewing");
    });
    const latest = getLatestOutcome(db, "manual", listing.externalId);
    assert.equal(latest?.decisionId, "decision-mcp");
    assert.equal(latest?.outcome, "rejected_after_viewing");
    assert.equal(latest?.notes, "rust on sills");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("read-only tools still work when write tools are enabled", () => {
  const { db, dir } = tempDb();
  try {
    withWriteFlag("1", () => {
      const health = callTool(db, "health", {});
      assert.equal(health.isError, false);
      assert.equal(typeof health.structuredContent?.criteriaVersion, "number");

      const brief = callTool(db, "get_search_brief", {});
      assert.equal(brief.isError, false);
    });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("async analyze_listing works with opt-in and deterministic fallback", async () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    const previous = process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
    process.env.BUY_SCOUT_MCP_ALLOW_WRITE = "1";
    try {
      const response = await handleRequestAsync(db, {
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "analyze_listing", arguments: { source: listing.source, externalId: listing.externalId } },
      });
      const result = response?.result as CallResult;
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.ok, true);
    } finally {
      if (previous === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
      else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = previous;
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("record_action supports a generic bicycle listing with category", async () => {
  const { db, dir } = tempDb();
  try {
    const { saveGenericBrief, upsertGenericListing } = await import("../src/db/generic.js");
    const { bicycleFixture } = await import("../src/domain/bicycle/manual.js");
    const { buildOnboardingBrief } = await import("../src/onboarding/build.js");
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
    const bike = bicycleFixture({ externalId: "bike-action" });
    upsertGenericListing(db, "bicycle", bike);
    const previous = process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
    process.env.BUY_SCOUT_MCP_ALLOW_WRITE = "1";
    try {
      const response = await handleRequestAsync(db, {
        jsonrpc: "2.0",
        id: 100,
        method: "tools/call",
        params: {
          name: "record_action",
          arguments: { category: "bicycle", source: bike.source, externalId: bike.externalId, action: "watch" },
        },
      });
      const result = response?.result as CallResult;
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.category, "bicycle");
      assert.equal(latestUserActions(db).size, 1);
    } finally {
      if (previous === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
      else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = previous;
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("run_fetch dry-run is opt-in and does not execute the pipeline", async () => {
  const { db, dir } = tempDb();
  try {
    const previous = process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
    process.env.BUY_SCOUT_MCP_ALLOW_WRITE = "1";
    try {
      const response = await handleRequestAsync(db, {
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: { name: "run_fetch", arguments: { source: "autoscout24", pages: 1, dryRun: true } },
      });
      const result = response?.result as CallResult;
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.dryRun, true);
      assert.deepEqual((result.structuredContent as { args: string[] }).args.slice(-4), ["--pages", "1", "--source", "autoscout24"]);
    } finally {
      if (previous === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
      else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = previous;
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("research_listing works opt-in with deterministic fallback", async () => {
  const { db, dir } = tempDb();
  try {
    upsertListing(db, listing);
    const previous = process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
    process.env.BUY_SCOUT_MCP_ALLOW_WRITE = "1";
    try {
      const response = await handleRequestAsync(db, {
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: { name: "research_listing", arguments: { source: listing.source, externalId: listing.externalId } },
      });
      const result = response?.result as CallResult;
      assert.equal(result.isError, false);
      assert.equal(result.structuredContent?.ok, true);
      assert.ok(result.structuredContent?.research);
    } finally {
      if (previous === undefined) delete process.env.BUY_SCOUT_MCP_ALLOW_WRITE;
      else process.env.BUY_SCOUT_MCP_ALLOW_WRITE = previous;
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
