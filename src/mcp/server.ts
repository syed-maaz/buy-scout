import "../core/env.js";
import { createInterface } from "node:readline";
import { openDb } from "../db/index.js";
import { handleRequestAsync, type JsonRpcRequest } from "./protocol.js";

const db = openDb(process.env.DB_PATH ?? "./data/buy-scout.db");
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });

function send(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

input.on("line", async (line) => {
  if (!line.trim()) return;
  let request: JsonRpcRequest;
  try {
    request = JSON.parse(line) as JsonRpcRequest;
  } catch {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
    return;
  }
  try {
    const response = await handleRequestAsync(db, request);
    if (response) send(response);
  } catch (error) {
    send({
      jsonrpc: "2.0",
      id: request.id ?? null,
      error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
    });
  }
});

input.on("close", () => db.close());
process.stderr.write("buy-scout MCP read-only server ready\n");
