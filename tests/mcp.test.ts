import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db/index.js";
import { handleRequest } from "../src/mcp/protocol.js";

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), "buy-scout-mcp-"));
  const db = openDb(join(dir, "test.db"));
  return { db, dir };
}

test("MCP initialize and tools/list expose read-only tools", () => {
  const { db, dir } = tempDb();
  try {
    const init = handleRequest(db, { jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal((init?.result as { protocolVersion: string }).protocolVersion, "2024-11-05");
    const list = handleRequest(db, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = (list?.result as { tools: Array<{ name: string }> }).tools;
    assert.deepEqual(tools.map((tool) => tool.name).sort(), [
      "compare_candidates",
      "evaluate_listing",
      "get_generic_listing",
      "get_listing",
      "get_search_brief",
      "health",
      "list_candidates",
      "list_generic_candidates",
    ]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("MCP tools/call returns a structured health response", () => {
  const { db, dir } = tempDb();
  try {
    const response = handleRequest(db, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "health", arguments: {} },
    });
    const result = response?.result as { structuredContent: { criteriaVersion: number; health: { counts: unknown } }; isError: boolean };
    assert.equal(result.isError, false);
    assert.equal(typeof result.structuredContent.criteriaVersion, "number");
    assert.ok(result.structuredContent.health.counts);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("MCP tools/call reports a missing listing without crashing", () => {
  const { db, dir } = tempDb();
  try {
    const response = handleRequest(db, {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "get_listing", arguments: { source: "missing", externalId: "missing" } },
    });
    const result = response?.result as { isError: boolean; content: Array<{ text: string }> };
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /listing not found/);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
