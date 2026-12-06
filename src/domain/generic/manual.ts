import { sha256 } from "../../core/parse.js";
import type { CategoryId, GenericListing } from "../categories/types.js";

export interface ManualGenericInput {
  category: CategoryId;
  title: string;
  url?: string;
  priceEur?: number | null;
  city?: string | null;
  zip?: string | null;
  distanceKm?: number | null;
  description?: string | null;
  attributes?: Record<string, string | number | boolean | null>;
  source?: string;
  externalId?: string;
}

export function buildManualGenericListing(input: ManualGenericInput, now = new Date()): GenericListing {
  const nowIso = now.toISOString();
  const externalId =
    input.externalId ??
    `manual-${sha256(`${input.category}|${input.title}|${input.priceEur ?? ""}|${input.url ?? ""}`).slice(0, 12)}`;
  return {
    source: input.source ?? "manual",
    externalId,
    url: input.url ?? "https://example.invalid/manual",
    title: input.title,
    priceEur: typeof input.priceEur === "number" && Number.isFinite(input.priceEur) ? input.priceEur : null,
    currency: "EUR",
    city: input.city ?? null,
    zip: input.zip ?? null,
    distanceKm:
      typeof input.distanceKm === "number" && Number.isFinite(input.distanceKm) ? input.distanceKm : null,
    description: input.description ?? null,
    attributes: { ...(input.attributes ?? {}) },
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
  };
}
