import type { Db } from "../db/index.js";
import {
  findListing,
  getActiveCriteria,
  getLayaClassification,
  getListingAnalysis,
  getListingResearch,
  latestListings,
  listCriteriaVersions,
  recordListingOutcome,
  recordUserAction,
  type ListingOutcome,
} from "../db/index.js";
import { evaluateCar, type CarEvaluation } from "../domain/cars/evaluate.js";
import { checkHealth } from "../core/health.js";
import type { NormalisedListing } from "../core/types.js";

type JsonRpcId = string | number;

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: JsonRpcId | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: false;
  };
}

const PROTOCOL_VERSION = "2024-11-05";

const WRITE_TOOLS_FLAG = "BUY_SCOUT_MCP_ALLOW_WRITE";

/**
 * Write tools are opt-in: they are advertised and callable only when
 * `BUY_SCOUT_MCP_ALLOW_WRITE=1`. The default server is read-only.
 */
export function writeToolsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[WRITE_TOOLS_FLAG] === "1";
}

/** Read-only tools. Always advertised; the default surface of the server. */
export const TOOLS: ToolDefinition[] = [
  {
    name: "health",
    description: "Return source health, database counts and the active criteria version.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_search_brief",
    description: "Return the active buying brief and its stored versions.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "list_candidates",
    description:
      "Return the ranked shortlist with deterministic evaluation. Read-only; does not fetch or change data.",
    inputSchema: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: ["inspect", "ask", "watch", "reject"] },
        source: { type: "string" },
        minScore: { type: "number" },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_listing",
    description:
      "Return one normalised listing, its rule evaluation, and any stored analysis, Laya or research.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string" },
        externalId: { type: "string" },
      },
      required: ["source", "externalId"],
      additionalProperties: false,
    },
  },
  {
    name: "evaluate_listing",
    description: "Return the deterministic rule evaluation for one listing. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string" },
        externalId: { type: "string" },
      },
      required: ["source", "externalId"],
      additionalProperties: false,
    },
  },
];

/**
 * Opt-in tools with side effects. They only touch the local decision log
 * (`user_actions`, `brain_outcomes`) through typed db functions; no SQL or
 * credential access is exposed.
 */
export const WRITE_TOOLS: ToolDefinition[] = [
  {
    name: "record_action",
    description:
      "Record the user's action for one listing (inspect, watch or skip) and an optional note. " +
      "Write tool: requires BUY_SCOUT_MCP_ALLOW_WRITE=1. Does not fetch or change rule verdicts.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string" },
        externalId: { type: "string" },
        action: { type: "string", enum: ["inspect", "watch", "skip"] },
        note: { type: "string" },
      },
      required: ["source", "externalId", "action"],
      additionalProperties: false,
    },
  },
  {
    name: "record_outcome",
    description:
      "Record a purchase outcome for one listing against its newest decision. " +
      "Write tool: requires BUY_SCOUT_MCP_ALLOW_WRITE=1 and an existing decision.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string" },
        externalId: { type: "string" },
        outcome: {
          type: "string",
          enum: ["bought", "sold", "rejected_after_viewing", "too_far", "inspection_failed", "other"],
        },
        notes: { type: "string" },
      },
      required: ["source", "externalId", "outcome"],
      additionalProperties: false,
    },
  },
];

const WRITE_TOOL_NAMES: ReadonlySet<string> = new Set(WRITE_TOOLS.map((tool) => tool.name));

/** Tools advertised by `tools/list`; write tools only when explicitly enabled. */
export function availableTools(allowWrite: boolean = writeToolsEnabled()): ToolDefinition[] {
  return allowWrite ? [...TOOLS, ...WRITE_TOOLS] : [...TOOLS];
}

function parsed<T>(value: unknown): T | null {
  if (!value) return null;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return null;
  }
}

function requireString(args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || !value.trim()) throw new Error(`${name} is required`);
  return value.trim();
}

function requireEnum<T extends string>(
  args: Record<string, unknown>,
  name: string,
  allowed: readonly T[],
): T {
  const value = args[name];
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new Error(`${name} must be one of: ${allowed.join(", ")}`);
  }
  return value as T;
}

function optionalString(args: Record<string, unknown>, name: string): string | null {
  const value = args[name];
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new Error(`${name} must be a string`);
  return value.trim() || null;
}

function rejectUnknownArgs(args: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw new Error(`unexpected argument: ${key}`);
  }
}

function requireExistingListing(
  db: Db,
  args: Record<string, unknown>,
): { source: string; externalId: string } {
  const source = requireString(args, "source");
  const externalId = requireString(args, "externalId");
  if (!findListing(db, source, externalId)) {
    throw new Error(`listing not found: ${source}:${externalId}`);
  }
  return { source, externalId };
}

const ACTIONS = ["inspect", "watch", "skip"] as const;
const OUTCOMES: readonly ListingOutcome[] = [
  "bought",
  "sold",
  "rejected_after_viewing",
  "too_far",
  "inspection_failed",
  "other",
];

function callWriteTool(db: Db, name: string, args: Record<string, unknown>): unknown {
  if (name === "record_action") {
    rejectUnknownArgs(args, ["source", "externalId", "action", "note"]);
    const action = requireEnum(args, "action", ACTIONS);
    const note = optionalString(args, "note");
    const { source, externalId } = requireExistingListing(db, args);
    recordUserAction(db, { source, externalId, action, note });
    return { ok: true, source, externalId, action, note };
  }
  if (name === "record_outcome") {
    rejectUnknownArgs(args, ["source", "externalId", "outcome", "notes"]);
    const outcome = requireEnum(args, "outcome", OUTCOMES);
    const notes = optionalString(args, "notes");
    const { source, externalId } = requireExistingListing(db, args);
    const record = recordListingOutcome(db, { source, externalId, outcome, notes });
    if (!record) {
      throw new Error(
        `no decision exists for ${source}:${externalId}; evaluate and decide on the listing before recording an outcome`,
      );
    }
    return { ok: true, ...record };
  }
  throw new Error(`unknown tool: ${name}`);
}

function evaluate(listing: NormalisedListing, brief: ReturnType<typeof getActiveCriteria>["brief"]) {
  return evaluateCar(brief, listing);
}

function listingResult(listing: NormalisedListing, evaluation: CarEvaluation) {
  return {
    listing: {
      source: listing.source,
      externalId: listing.externalId,
      url: listing.url,
      title: listing.title,
      priceEur: listing.priceEur,
      firstRegistration: listing.firstRegistration,
      mileageKm: listing.mileageKm,
      fuel: listing.fuel,
      transmission: listing.transmission,
      bodyType: listing.bodyType,
      seats: listing.seats,
      doors: listing.doors,
      hasIsofix: listing.hasIsofix,
      sellerType: listing.sellerType,
      city: listing.city,
      distanceKm: listing.distanceKm,
      priceLabel: listing.priceLabel,
      priceMedianEur: listing.priceMedianEur,
      damaged: listing.damaged,
      huDue: listing.huDue,
      redFlags: listing.redFlags,
    },
    evaluation,
  };
}

function callTool(
  db: Db,
  name: string,
  args: Record<string, unknown>,
  allowWrite: boolean,
): unknown {
  if (WRITE_TOOL_NAMES.has(name)) {
    if (!allowWrite) {
      throw new Error(
        `tool is disabled: ${name} (set ${WRITE_TOOLS_FLAG}=1 to enable write tools)`,
      );
    }
    return callWriteTool(db, name, args);
  }
  if (name === "health") {
    const { brief, version } = getActiveCriteria(db);
    return { criteriaVersion: version, brief, health: checkHealth(db) };
  }
  if (name === "get_search_brief") {
    const active = getActiveCriteria(db);
    return { ...active, versions: listCriteriaVersions(db) };
  }
  if (name === "list_candidates") {
    const { brief } = getActiveCriteria(db);
    const verdict = typeof args.verdict === "string" ? args.verdict : null;
    const source = typeof args.source === "string" ? args.source : null;
    const minScore = typeof args.minScore === "number" ? args.minScore : null;
    const limit = Math.min(100, Math.max(1, Number(args.limit ?? 20)));
    const items = latestListings(db, 500)
      .map((listing) => ({ listing, evaluation: evaluate(listing, brief) }))
      .filter(({ evaluation }) => (verdict ? evaluation.verdict === verdict : true))
      .filter(({ listing }) => (source ? listing.source === source : true))
      .filter(({ evaluation }) => (minScore === null ? true : evaluation.score >= minScore))
      .sort((a, b) => b.evaluation.score - a.evaluation.score)
      .slice(0, limit)
      .map(({ listing, evaluation }) => listingResult(listing, evaluation));
    return { count: items.length, items };
  }
  if (name === "get_listing" || name === "evaluate_listing") {
    const source = requireString(args, "source");
    const externalId = requireString(args, "externalId");
    const listing = findListing(db, source, externalId);
    if (!listing) throw new Error("listing not found");
    const { brief } = getActiveCriteria(db);
    const evaluation = evaluate(listing, brief);
    if (name === "evaluate_listing") return { listingId: `${source}:${externalId}`, evaluation };
    return {
      ...listingResult(listing, evaluation),
      analysis: parsed(getListingAnalysis(db, source, externalId)?.analysisJson ?? null),
      laya: parsed(getLayaClassification(db, source, externalId)?.layaJson ?? null),
      research: parsed(getListingResearch(db, source, externalId)?.researchJson ?? null),
    };
  }
  throw new Error(`unknown tool: ${name}`);
}

export function handleRequest(db: Db, request: JsonRpcRequest): JsonRpcResponse | null {
  const id = request.id ?? null;
  const isNotification = request.id === undefined;
  const method = request.method;

  if (method === "notifications/initialized") return null;

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: "buy-scout", version: "0.2.0" },
      },
    };
  }

  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: availableTools() } };
  }

  if (method === "tools/call") {
    try {
      const params = (request.params ?? {}) as { name?: unknown; arguments?: unknown };
      if (typeof params.name !== "string") throw new Error("tool name is required");
      const args = params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
      const data = callTool(db, params.name, args, writeToolsEnabled());
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
          structuredContent: data as Record<string, unknown>,
          isError: false,
        },
      };
    } catch (error) {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
          isError: true,
        },
      };
    }
  }

  if (isNotification) return null;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `method not found: ${method}` },
  };
}
