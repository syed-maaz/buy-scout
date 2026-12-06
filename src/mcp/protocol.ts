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
import { analyzeListing } from "../intelligence/analyst.js";
import { researchListing } from "../intelligence/research.js";
import { upsertListingAnalysis, upsertListingResearch } from "../db/index.js";
import { checkHealth } from "../core/health.js";
import type { NormalisedListing } from "../core/types.js";
import { getGenericListing } from "../db/generic.js";
import { briefForCategory, candidatesForCategory } from "../domain/generic/service.js";
import { getCategoryPack } from "../domain/categories/registry.js";
import type { CategoryId } from "../domain/categories/types.js";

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
    name: "list_generic_candidates",
    description: "Return the ranked generic-category shortlist (for example bicycle). Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["car", "bicycle"] },
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
      required: ["category"],
      additionalProperties: false,
    },
  },
  {
    name: "get_generic_listing",
    description: "Return one generic listing and its rule evaluation. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["car", "bicycle"] },
        source: { type: "string" },
        externalId: { type: "string" },
      },
      required: ["category", "source", "externalId"],
      additionalProperties: false,
    },
  },
  {
    name: "compare_candidates",
    description: "Compare two to ten car candidates side by side using deterministic evaluations. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          minItems: 2,
          maxItems: 10,
          items: {
            type: "object",
            properties: { source: { type: "string" }, externalId: { type: "string" } },
            required: ["source", "externalId"],
            additionalProperties: false,
          },
        },
      },
      required: ["items"],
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
        category: { type: "string", enum: ["car", "bicycle"] },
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
    name: "run_fetch",
    description:
      "Run the local fetch pipeline for one source (bounded pages). Write tool: requires BUY_SCOUT_MCP_ALLOW_WRITE=1.",
    inputSchema: {
      type: "object",
      properties: {
        source: { type: "string", enum: ["autoscout24", "kleinanzeigen", "autouncle", "mobile_de"] },
        pages: { type: "integer", minimum: 1, maximum: 3 },
        dryRun: { type: "boolean" },
      },
      required: ["source"],
      additionalProperties: false,
    },
  },
  {
    name: "analyze_listing",
    description:
      "Generate or refresh the LLM analysis for one car listing. Write tool: requires BUY_SCOUT_MCP_ALLOW_WRITE=1.",
    inputSchema: {
      type: "object",
      properties: { source: { type: "string" }, externalId: { type: "string" } },
      required: ["source", "externalId"],
      additionalProperties: false,
    },
  },
  {
    name: "research_listing",
    description:
      "Generate or refresh deep research for one car listing. Write tool: requires BUY_SCOUT_MCP_ALLOW_WRITE=1.",
    inputSchema: {
      type: "object",
      properties: { source: { type: "string" }, externalId: { type: "string" } },
      required: ["source", "externalId"],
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
        category: { type: "string", enum: ["car", "bicycle"] },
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

function categoryArg(args: Record<string, unknown>): "car" | "bicycle" | null {
  const value = args.category;
  if (value === undefined || value === null) return null;
  if (value !== "car" && value !== "bicycle") throw new Error("category must be car or bicycle");
  return value;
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
    rejectUnknownArgs(args, ["category", "source", "externalId", "action", "note"]);
    const action = requireEnum(args, "action", ACTIONS);
    const note = optionalString(args, "note");
    const category = categoryArg(args);
    const source = requireString(args, "source");
    const externalId = requireString(args, "externalId");
    if (category === "bicycle") {
      if (!getGenericListing(db, category, source, externalId)) {
        throw new Error(`generic listing not found: ${category}:${source}:${externalId}`);
      }
    } else {
      requireExistingListing(db, args);
    }
    recordUserAction(db, { source, externalId, action, note });
    return { ok: true, category: category ?? "car", source, externalId, action, note };
  }
  if (name === "record_outcome") {
    rejectUnknownArgs(args, ["category", "source", "externalId", "outcome", "notes"]);
    const outcome = requireEnum(args, "outcome", OUTCOMES);
    const notes = optionalString(args, "notes");
    const category = categoryArg(args);
    if (category === "bicycle") {
      throw new Error("record_outcome currently supports car listings only");
    }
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

const ASYNC_WRITE_TOOL_NAMES: ReadonlySet<string> = new Set(["run_fetch", "analyze_listing", "research_listing"]);

function toolResult(data: unknown, isError = false): { content: Array<{ type: "text"; text: string }>; structuredContent: Record<string, unknown>; isError: boolean } {
  return {
    content: [{ type: "text", text: isError ? String(data) : JSON.stringify(data, null, 2) }],
    structuredContent: (isError ? {} : data) as Record<string, unknown>,
    isError,
  };
}

async function callAsyncWriteTool(
  db: Db,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  if (name === "run_fetch") {
    const source = requireString(args, "source");
    const pages = Math.min(3, Math.max(1, Number(args.pages ?? 1)));
    const dryRun = args.dryRun === true;
    rejectUnknownArgs(args, ["source", "pages", "dryRun"]);
    if (dryRun) return { ok: true, dryRun: true, source, pages, command: "npm", args: ["run", "--silent", "fetch:as24", "--", "--pages", String(pages), "--source", source] };
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(execFile);
    const result = await run("npm", ["run", "--silent", "fetch:as24", "--", "--pages", String(pages), "--source", source], {
      cwd: process.cwd(),
      timeout: 180_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return { ok: true, source, pages, output: String(result.stdout).slice(-4000) };
  }
  const { source, externalId } = requireExistingListing(db, args);
  rejectUnknownArgs(args, ["source", "externalId"]);
  const listing = findListing(db, source, externalId);
  if (!listing) throw new Error("listing not found");
  const { brief } = getActiveCriteria(db);
  const evaluation = evaluateCar(brief, listing);
  if (name === "analyze_listing") {
    const analysis = await analyzeListing(listing, evaluation);
    upsertListingAnalysis(db, {
      source,
      externalId,
      model: analysis.model,
      analysisJson: JSON.stringify({ analysis }),
      createdAt: analysis.generatedAt,
    });
    return { ok: true, analysis };
  }
  if (name === "research_listing") {
    const research = await researchListing(listing, evaluation);
    upsertListingResearch(db, {
      source,
      externalId,
      model: research.model,
      basis: research.researchBasis,
      researchJson: JSON.stringify(research),
      createdAt: research.generatedAt,
    });
    return { ok: true, research };
  }
  throw new Error(`unknown async tool: ${name}`);
}

export async function handleRequestAsync(
  db: Db,
  request: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  const params = (request.params ?? {}) as { name?: unknown };
  const name = typeof params.name === "string" ? params.name : "";
  if (request.method !== "tools/call" || !ASYNC_WRITE_TOOL_NAMES.has(name)) {
    return handleRequest(db, request);
  }
  try {
    if (!writeToolsEnabled()) {
      throw new Error(`tool is disabled: ${name} (set ${WRITE_TOOLS_FLAG}=1 to enable write tools)`);
    }
    const args = (request.params as { arguments?: Record<string, unknown> }).arguments ?? {};
    return {
      jsonrpc: "2.0",
      id: request.id ?? null,
      result: toolResult(await callAsyncWriteTool(db, name, args)),
    };
  } catch (error) {
    return {
      jsonrpc: "2.0",
      id: request.id ?? null,
      result: toolResult(error instanceof Error ? error.message : String(error), true),
    };
  }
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
  if (name === "list_generic_candidates") {
    const category = args.category;
    if (category !== "car" && category !== "bicycle") throw new Error("category must be car or bicycle");
    const limit = Math.min(100, Math.max(1, Number(args.limit ?? 20)));
    const items = candidatesForCategory(db, category as CategoryId).slice(0, limit);
    return { category, brief: briefForCategory(db, category as CategoryId), count: items.length, items };
  }
  if (name === "get_generic_listing") {
    const category = args.category;
    if (category !== "car" && category !== "bicycle") throw new Error("category must be car or bicycle");
    const source = requireString(args, "source");
    const externalId = requireString(args, "externalId");
    const listing = getGenericListing(db, category as CategoryId, source, externalId);
    if (!listing) throw new Error("generic listing not found");
    const brief = briefForCategory(db, category as CategoryId);
    return { listing, evaluation: getCategoryPack(category as CategoryId).evaluate(brief, listing) };
  }
  if (name === "compare_candidates") {
    const items = args.items;
    if (!Array.isArray(items) || items.length < 2 || items.length > 10) {
      throw new Error("items must contain between 2 and 10 candidates");
    }
    const { brief } = getActiveCriteria(db);
    return {
      items: items.map((entry) => {
        if (typeof entry !== "object" || entry === null) throw new Error("each item must be an object");
        const source = requireString(entry as Record<string, unknown>, "source");
        const externalId = requireString(entry as Record<string, unknown>, "externalId");
        const listing = findListing(db, source, externalId);
        if (!listing) throw new Error(`listing not found: ${source}:${externalId}`);
        return listingResult(listing, evaluate(listing, brief));
      }),
    };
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
