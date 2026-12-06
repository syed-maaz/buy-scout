import type { NormalisedListing, SearchBrief } from "../../core/types.js";
import { defaultBrief } from "../../core/brief.js";
import { evaluateCar } from "../cars/evaluate.js";
import type {
  AnyListing,
  BuyingBrief,
  CategoryPack,
  GenericEvaluation,
} from "./types.js";
import { isGenericListing } from "./types.js";

function toCarBrief(brief: BuyingBrief): SearchBrief {
  const base = defaultBrief();
  return {
    ...base,
    category: "car",
    budgetAllInEur: brief.budget.allInEur,
    purchaseMaxEur: brief.budget.purchaseMaxEur,
    reserveEur: brief.budget.reserveEur,
    location: { ...brief.location },
    hard: { ...base.hard, ...(brief.hard as Partial<SearchBrief["hard"]>) },
    preferences: brief.preferences,
    analysis: brief.analysis ?? base.analysis,
  };
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function toCarListing(listing: AnyListing): NormalisedListing {
  if (!isGenericListing(listing)) return listing;
  return {
    source: listing.source,
    externalId: listing.externalId,
    url: listing.url,
    title: listing.title,
    priceEur: listing.priceEur,
    currency: "EUR",
    make: String(listing.attributes.make ?? "") || null,
    model: String(listing.attributes.model ?? "") || null,
    variant: String(listing.attributes.variant ?? "") || null,
    firstRegistration: String(listing.attributes.firstRegistration ?? "") || null,
    mileageKm: finiteNumber(listing.attributes.mileageKm),
    fuel: String(listing.attributes.fuel ?? "") || null,
    transmission: String(listing.attributes.transmission ?? "") || null,
    powerKw: null,
    powerPs: null,
    bodyType: String(listing.attributes.bodyType ?? "") || null,
    seats: finiteNumber(listing.attributes.seats),
    doors: finiteNumber(listing.attributes.doors),
    sellerType: "unknown",
    sellerName: null,
    city: listing.city,
    zip: listing.zip,
    distanceKm: listing.distanceKm,
    priceLabel: null,
    priceEvaluation: null,
    priceMedianEur: null,
    damaged: listing.attributes.damaged === true ? true : listing.attributes.damaged === false ? false : null,
    commercialOnly: null,
    hasIsofix: listing.attributes.hasIsofix === true ? true : listing.attributes.hasIsofix === false ? false : null,
    huDue: String(listing.attributes.huDue ?? "") || null,
    warranty: null,
    carfaxUrl: null,
    description: listing.description,
    equipment: [],
    redFlags: [],
    summary: null,
    imageUrl: null,
    firstSeenAt: listing.firstSeenAt,
    lastSeenAt: listing.lastSeenAt,
    contentHash: "",
    rawJson: "{}",
  };
}

function evaluate(brief: BuyingBrief, listing: AnyListing, now = new Date()): GenericEvaluation {
  const result = evaluateCar(toCarBrief(brief), toCarListing(listing), now);
  return {
    verdict: result.verdict,
    hardPass: result.hardPass,
    hardFailures: result.hardFailures,
    unknowns: result.unknowns,
    score: result.score,
    confidence: result.confidence,
    reasons: result.reasons,
    components: result.components,
  };
}

const ALLOWED_CAR_HARD_KEYS = new Set([
  "minSeats",
  "minDoors",
  "minFirstRegistrationYear",
  "maxMileageKm",
  "fuel",
  "transmission",
  "excludeDamaged",
  "excludeCommercialOnly",
]);

export function validateCarHard(hard: Record<string, unknown>): string[] {
  const errors: string[] = [];
  for (const key of Object.keys(hard)) {
    if (!ALLOWED_CAR_HARD_KEYS.has(key)) errors.push(`unknown hard criterion "${key}"`);
  }
  const intAtLeast = (key: string, minimum: number): void => {
    const value = hard[key];
    if (value === undefined || value === null) return;
    if (typeof value !== "number" || !Number.isInteger(value) || value < minimum) {
      errors.push(`${key} must be an integer >= ${minimum}`);
    }
  };
  intAtLeast("minSeats", 2);
  intAtLeast("minDoors", 2);
  intAtLeast("minFirstRegistrationYear", 1950);
  intAtLeast("maxMileageKm", 1);
  if (hard.fuel !== undefined && !["any", "petrol", "diesel"].includes(String(hard.fuel))) {
    errors.push("fuel must be any, petrol or diesel");
  }
  if (hard.transmission !== undefined && !["any", "manual", "automatic"].includes(String(hard.transmission))) {
    errors.push("transmission must be any, manual or automatic");
  }
  for (const key of ["excludeDamaged", "excludeCommercialOnly"]) {
    if (hard[key] !== undefined && typeof hard[key] !== "boolean") errors.push(`${key} must be a boolean`);
  }
  return errors;
}

export const carPack: CategoryPack = {
  id: "car",
  label: "Car",
  version: "1.0.0",
  questions: [
    { id: "seats", prompt: "How many seats do you need?", kind: "number", required: true, placeholder: "5" },
    { id: "doors", prompt: "How many side doors do you need?", kind: "number", required: true, placeholder: "4" },
    { id: "isofix", prompt: "Must it have ISOFIX?", kind: "boolean", required: true },
    { id: "year", prompt: "Oldest first registration year?", kind: "number", required: true, placeholder: "2010" },
    { id: "mileage", prompt: "Maximum mileage in km?", kind: "number", required: true, placeholder: "180000" },
    { id: "fuel", prompt: "Fuel preference?", kind: "choice", required: true, options: ["any", "petrol", "diesel"] },
    { id: "transmission", prompt: "Transmission preference?", kind: "choice", required: true, options: ["any", "manual", "automatic"] },
    { id: "damaged", prompt: "Exclude damaged cars?", kind: "boolean", required: true },
    { id: "commercial", prompt: "Exclude commercial/export-only sellers?", kind: "boolean", required: true },
  ],
  defaultBrief: () => {
    const defaults = defaultBrief();
    return {
      category: "car",
      budget: {
        purchaseMaxEur: defaults.purchaseMaxEur,
        reserveEur: defaults.reserveEur,
        allInEur: defaults.budgetAllInEur,
      },
      location: { ...defaults.location },
      hard: {
        minSeats: defaults.hard.minSeats,
        minDoors: defaults.hard.minDoors,
        minFirstRegistrationYear: defaults.hard.minFirstRegistrationYear,
        maxMileageKm: defaults.hard.maxMileageKm,
        fuel: defaults.hard.fuel,
        transmission: defaults.hard.transmission,
        excludeDamaged: defaults.hard.excludeDamaged,
        excludeCommercialOnly: defaults.hard.excludeCommercialOnly,
      },
      preferences: (defaults.preferences ?? []).map((rule) => ({ ...rule })),
      evidence: { requiredFields: ["seats", "doors", "isofix", "firstRegistration", "mileage", "fuel", "transmission", "bodyType"] },
      search: { keywords: [], exclude: [] },
      sources: ["autoscout24", "kleinanzeigen", "autouncle", "mobile_de"],
      schedule: null,
      analysis: defaults.analysis ? { ...defaults.analysis } : undefined,
    };
  },
  validateHard: validateCarHard,
  evaluate,
};
