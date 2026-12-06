import type { GenericListing } from "../categories/types.js";

export const MANUAL_BICYCLE_SOURCE = "manual";
/** Fixed timestamps keep manually built fixtures deterministic. */
export const MANUAL_BICYCLE_TIMESTAMP = "2026-01-01T00:00:00.000Z";

/**
 * Simple input for a manually entered or imported bicycle. Only `title` is
 * mandatory; every other field becomes a listing attribute when present.
 */
export interface ManualBicycleInput {
  source?: string;
  externalId?: string;
  url?: string;
  title: string;
  priceEur?: number | null;
  city?: string | null;
  zip?: string | null;
  distanceKm?: number | null;
  description?: string | null;
  type?: string | null;
  frameSizeCm?: number | null;
  wheelSizeInch?: number | null;
  brakes?: string | null;
  condition?: string | null;
  damaged?: boolean | null;
  brand?: string | null;
  frameMaterial?: string | null;
  drivetrain?: string | null;
  attributes?: Record<string, string | number | boolean | null>;
  firstSeenAt?: string;
  lastSeenAt?: string;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function setAttribute(
  attributes: Record<string, string | number | boolean | null>,
  key: string,
  value: string | number | boolean | null | undefined,
): void {
  if (value === null || value === undefined) return;
  if (typeof value === "string" && value.trim() === "") return;
  attributes[key] = value;
}

/** Builds a `GenericListing` from a small, hand-written bicycle description. */
export function buildManualBicycleListing(input: ManualBicycleInput): GenericListing {
  const attributes: Record<string, string | number | boolean | null> = {
    ...(input.attributes ?? {}),
  };
  setAttribute(attributes, "type", input.type);
  setAttribute(attributes, "frameSizeCm", finiteOrNull(input.frameSizeCm));
  setAttribute(attributes, "wheelSizeInch", finiteOrNull(input.wheelSizeInch));
  setAttribute(attributes, "brakes", input.brakes);
  setAttribute(attributes, "condition", input.condition);
  setAttribute(attributes, "damaged", input.damaged);
  setAttribute(attributes, "brand", input.brand);
  setAttribute(attributes, "frameMaterial", input.frameMaterial);
  setAttribute(attributes, "drivetrain", input.drivetrain);

  const firstSeenAt = input.firstSeenAt ?? MANUAL_BICYCLE_TIMESTAMP;
  return {
    source: input.source ?? MANUAL_BICYCLE_SOURCE,
    externalId: input.externalId ?? "manual-bicycle",
    url: input.url ?? "https://example.invalid/manual/bicycle",
    title: input.title,
    priceEur: finiteOrNull(input.priceEur),
    currency: "EUR",
    city: input.city ?? null,
    zip: input.zip ?? null,
    distanceKm: finiteOrNull(input.distanceKm),
    description: input.description ?? null,
    attributes,
    firstSeenAt,
    lastSeenAt: input.lastSeenAt ?? firstSeenAt,
  };
}

/**
 * Test/demo fixture: a complete, plausible used trekking bike that passes a
 * matching bicycle brief with an `inspect` verdict.
 */
export function bicycleFixture(overrides: Partial<ManualBicycleInput> = {}): GenericListing {
  return buildManualBicycleListing({
    source: MANUAL_BICYCLE_SOURCE,
    externalId: "bicycle-fixture-1",
    url: "https://example.invalid/bicycles/1",
    title: "Trekking bicycle 28 inch with disc brakes",
    priceEur: 450,
    city: "Freiburg",
    zip: "79098",
    distanceKm: 8,
    description:
      "Well maintained trekking bike with a 54 cm aluminium frame, 28 inch wheels and disc brakes.",
    type: "trekking",
    frameSizeCm: 54,
    wheelSizeInch: 28,
    brakes: "disc",
    condition: "used",
    damaged: false,
    brand: "Velo City",
    frameMaterial: "aluminium",
    drivetrain: "Shimano Deore 27-speed",
    ...overrides,
  });
}
