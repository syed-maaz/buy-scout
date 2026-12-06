import { distanceToleranceKm } from "../../core/distance.js";
import type {
  AnyListing,
  BuyingBrief,
  CategoryPack,
  GenericEvaluation,
  GenericListing,
  GenericVerdict,
  OnboardingQuestion,
} from "../categories/types.js";
import { isGenericListing } from "../categories/types.js";

export const BICYCLE_TYPES = ["city", "trekking", "road", "mountain", "cargo"] as const;
export type BicycleType = (typeof BICYCLE_TYPES)[number];
export type BicycleTypeCriterion = BicycleType | "any";
export type BicycleBrakeType = "disc" | "rim";
export type BicycleBrakes = BicycleBrakeType | "any";
export type BicycleConditionState = "new" | "used" | "defect";
export type BicycleCondition = BicycleConditionState | "any";

export interface BicycleHardCriteria {
  type: BicycleTypeCriterion;
  frameSizeCm: number | null;
  wheelSizeInch: number | null;
  brakes: BicycleBrakes;
  condition: BicycleCondition;
}

/** A frame two centimetres outside the target still fits most riders. */
export const FRAME_SIZE_TOLERANCE_CM = 2;
/** Half an inch covers 27.5 vs 28 labelling differences but rejects 26 vs 28. */
export const WHEEL_SIZE_TOLERANCE_INCH = 0.5;

/**
 * Seed values for a fresh bicycle brief. Cars read their defaults from the
 * environment; the bicycle pack stays constant so tests and onboarding are
 * deterministic.
 */
export const BICYCLE_DEFAULTS = {
  purchaseMaxEur: 800,
  reserveEur: 150,
  zip: "69168",
  radiusKm: 50,
} as const;

const DEFAULT_EVIDENCE_FIELDS = [
  "type",
  "frameSizeCm",
  "wheelSizeInch",
  "brakes",
  "condition",
  "frameMaterial",
] as const;

const TYPE_ATTRIBUTE_KEYS = ["type", "bikeType", "bicycleType", "category", "art"] as const;
const FRAME_SIZE_ATTRIBUTE_KEYS = [
  "frameSizeCm",
  "frameSize",
  "frame_size_cm",
  "rahmenhoehe",
  "rahmenhöhe",
] as const;
const WHEEL_SIZE_ATTRIBUTE_KEYS = [
  "wheelSizeInch",
  "wheelSize",
  "wheel_size_inch",
  "wheelSizeIn",
  "zoll",
] as const;
const BRAKE_ATTRIBUTE_KEYS = ["brakes", "brakeType", "brakesType", "bremsen"] as const;
const CONDITION_ATTRIBUTE_KEYS = ["condition", "zustand", "state"] as const;
const DAMAGED_ATTRIBUTE_KEYS = ["damaged", "isDamaged", "defect"] as const;
const BRAND_ATTRIBUTE_KEYS = ["brand", "marke"] as const;
const FRAME_MATERIAL_ATTRIBUTE_KEYS = ["frameMaterial", "frame_material", "material", "rahmenmaterial"] as const;
const DRIVETRAIN_ATTRIBUTE_KEYS = ["drivetrain", "gears", "schaltung"] as const;

const COMPONENT_WEIGHTS = {
  fit: 0.35,
  condition: 0.2,
  price: 0.25,
  distance: 0.1,
  evidence: 0.1,
} as const;

const FIELD_LABELS: Record<string, string> = {
  type: "bicycle type",
  frameSizeCm: "frame size",
  wheelSizeInch: "wheel size",
  brakes: "brake type",
  condition: "condition",
  price: "price",
  distance: "distance",
};

interface BicycleFacts {
  type: BicycleType | null;
  frameSizeCm: number | null;
  wheelSizeInch: number | null;
  brakes: BicycleBrakeType | null;
  condition: BicycleConditionState | null;
  damaged: boolean;
  damagedKnown: boolean;
  priceEur: number | null;
  distanceKm: number | null;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normaliseType(value: unknown): BicycleType | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (text === "") return null;
  if (/(cargo|lastenrad|lasten|transport)/.test(text)) return "cargo";
  if (/(mountain|mtb|trail|enduro|downhill)/.test(text)) return "mountain";
  if (/(road|rennrad|race|racing|gravel)/.test(text)) return "road";
  if (/(trekking|touring|touren|reise)/.test(text)) return "trekking";
  if (/(city|stadt|urban|komfort|comfort)/.test(text)) return "city";
  return null;
}

function normaliseBrakeType(value: unknown): BicycleBrakeType | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (text === "") return null;
  if (/(disc|disk|scheibenbremse|hydraulisch|hydraulic)/.test(text)) return "disc";
  if (/(rim|felgenbremse|v-brake|vbrake|cantilever|caliper)/.test(text)) return "rim";
  return null;
}

function normaliseConditionState(value: unknown): BicycleConditionState | null {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (text === "") return null;
  if (/(defect|defekt|damaged|beschädigt|beschaedigt|broken|bastler|repair)/.test(text)) return "defect";
  if (/(new|neu|unused|unbenutzt|nos)/.test(text)) return "new";
  if (/(used|gebraucht|second|occas|vintage)/.test(text)) return "used";
  return null;
}

function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const match = value.replace(/,/g, ".").match(/-?\d+(?:\.\d+)?/);
    if (match === null) return null;
    const parsed = Number.parseFloat(match[0]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (["true", "yes", "ja", "1", "damaged"].includes(text)) return true;
    if (["false", "no", "nein", "0", "none", "undamaged"].includes(text)) return false;
  }
  return null;
}

function readString(
  attributes: GenericListing["attributes"],
  keys: readonly string[],
): string | null {
  const value = attributeValue(attributes, keys);
  if (typeof value === "string") {
    const text = value.trim();
    return text === "" ? null : text;
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

function attributeValue(
  attributes: GenericListing["attributes"],
  keys: readonly string[],
): unknown {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(attributes, key)) continue;
    const value = attributes[key];
    if (value === null || value === undefined) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    return value;
  }
  return null;
}

function toGenericListing(listing: AnyListing): GenericListing {
  if (isGenericListing(listing)) return listing;
  return {
    source: listing.source,
    externalId: listing.externalId,
    url: listing.url,
    title: listing.title,
    priceEur: listing.priceEur,
    currency: "EUR",
    city: listing.city,
    zip: listing.zip,
    distanceKm: listing.distanceKm,
    description: listing.description,
    attributes: {},
    firstSeenAt: listing.firstSeenAt,
    lastSeenAt: listing.lastSeenAt,
  };
}

function optionalCriterion(value: unknown): boolean {
  return value === undefined || value === null;
}

/**
 * Validates the category-specific hard object. Unknown values are errors, not
 * "any": a typo must never widen a hard gate.
 */
const ALLOWED_HARD_KEYS = new Set(["type", "frameSizeCm", "wheelSizeInch", "brakes", "condition"]);

export function validateBicycleHard(hard: Record<string, unknown>): string[] {
  const errors: string[] = [];
  for (const key of Object.keys(hard)) {
    if (!ALLOWED_HARD_KEYS.has(key)) errors.push(`unknown hard criterion "${key}"`);
  }

  if (!optionalCriterion(hard.type) && hard.type !== "any" && normaliseType(hard.type) === null) {
    errors.push("type must be any, city, trekking, road, mountain or cargo");
  }
  if (!optionalCriterion(hard.frameSizeCm)) {
    const size = readNumber(hard.frameSizeCm);
    if (size === null || size <= 0) errors.push("frameSizeCm must be a positive number or null");
  }
  if (!optionalCriterion(hard.wheelSizeInch)) {
    const size = readNumber(hard.wheelSizeInch);
    if (size === null || size <= 0) errors.push("wheelSizeInch must be a positive number or null");
  }
  if (!optionalCriterion(hard.brakes) && hard.brakes !== "any" && normaliseBrakeType(hard.brakes) === null) {
    errors.push("brakes must be any, disc or rim");
  }
  if (
    !optionalCriterion(hard.condition) &&
    hard.condition !== "any" &&
    normaliseConditionState(hard.condition) === null
  ) {
    errors.push("condition must be any, new, used or defect");
  }
  return errors;
}

function readCriteria(brief: BuyingBrief): { criteria: BicycleHardCriteria; errors: string[] } {
  const hard = brief.hard;
  const errors = validateBicycleHard(hard);
  return {
    criteria: {
      type: normaliseType(hard.type) ?? "any",
      frameSizeCm: readNumber(hard.frameSizeCm),
      wheelSizeInch: readNumber(hard.wheelSizeInch),
      brakes: normaliseBrakeType(hard.brakes) ?? "any",
      condition: normaliseConditionState(hard.condition) ?? "any",
    },
    errors,
  };
}

function preferenceValue(listing: GenericListing, field: string): string {
  switch (field) {
    case "brand":
      return readString(listing.attributes, BRAND_ATTRIBUTE_KEYS) ?? "";
    case "type":
      return readString(listing.attributes, TYPE_ATTRIBUTE_KEYS) ?? "";
    case "drivetrain":
      return readString(listing.attributes, DRIVETRAIN_ATTRIBUTE_KEYS) ?? "";
    case "frameMaterial":
      return readString(listing.attributes, FRAME_MATERIAL_ATTRIBUTE_KEYS) ?? "";
    case "condition":
      return readString(listing.attributes, CONDITION_ATTRIBUTE_KEYS) ?? "";
    default:
      return "";
  }
}

function preferenceBoost(brief: BuyingBrief, listing: GenericListing): number {
  let boost = 0;
  for (const rule of brief.preferences) {
    if (rule.enabled === false || rule.weight <= 0 || !rule.value.trim()) continue;
    const haystack = preferenceValue(listing, rule.field).toLowerCase();
    const needle = rule.value.trim().toLowerCase();
    if (!haystack) continue;
    const matched = rule.match === "equals" ? haystack === needle : haystack.includes(needle);
    if (matched) boost += Math.max(0, Math.min(25, rule.weight));
  }
  return Math.min(25, boost);
}

function readFacts(listing: GenericListing): BicycleFacts {
  const attributes = listing.attributes;
  const condition = normaliseConditionState(attributeValue(attributes, CONDITION_ATTRIBUTE_KEYS));
  const damagedFlag = readBoolean(attributeValue(attributes, DAMAGED_ATTRIBUTE_KEYS));
  return {
    type: normaliseType(attributeValue(attributes, TYPE_ATTRIBUTE_KEYS)),
    frameSizeCm: readNumber(attributeValue(attributes, FRAME_SIZE_ATTRIBUTE_KEYS)),
    wheelSizeInch: readNumber(attributeValue(attributes, WHEEL_SIZE_ATTRIBUTE_KEYS)),
    brakes: normaliseBrakeType(attributeValue(attributes, BRAKE_ATTRIBUTE_KEYS)),
    condition,
    damaged: damagedFlag === true || condition === "defect",
    damagedKnown: damagedFlag !== null || condition !== null,
    priceEur:
      typeof listing.priceEur === "number" && Number.isFinite(listing.priceEur) ? listing.priceEur : null,
    distanceKm:
      typeof listing.distanceKm === "number" && Number.isFinite(listing.distanceKm)
        ? listing.distanceKm
        : null,
  };
}

function fitComponent(criteria: BicycleHardCriteria, facts: BicycleFacts): number {
  let earned = 0;
  let available = 0;

  if (criteria.type !== "any") {
    available += 3;
    if (facts.type === criteria.type) earned += 3;
  }
  if (criteria.frameSizeCm !== null) {
    available += 3;
    if (facts.frameSizeCm !== null) {
      const delta = Math.abs(facts.frameSizeCm - criteria.frameSizeCm);
      earned += 3 * clamp01(1 - delta / (FRAME_SIZE_TOLERANCE_CM * 3));
    }
  }
  if (criteria.wheelSizeInch !== null) {
    available += 2;
    if (facts.wheelSizeInch !== null) {
      const delta = Math.abs(facts.wheelSizeInch - criteria.wheelSizeInch);
      earned += 2 * clamp01(1 - delta / (WHEEL_SIZE_TOLERANCE_INCH * 4));
    }
  }
  if (criteria.brakes !== "any") {
    available += 2;
    if (facts.brakes === criteria.brakes) earned += 2;
  }

  // No fit constraints at all: neutral, not perfect.
  return available === 0 ? 0.6 : clamp01(earned / available);
}

function conditionComponent(facts: BicycleFacts): number {
  if (facts.damaged) return 0.05;
  switch (facts.condition) {
    case "new":
      return 1;
    case "used":
      return 0.8;
    case "defect":
      return 0.05;
    default:
      return 0.5;
  }
}

function priceComponent(priceEur: number | null, capEur: number): number {
  if (priceEur === null || capEur <= 0) return 0.5;
  return clamp01(1 - priceEur / capEur);
}

function distanceComponent(distanceKm: number | null, radiusKm: number): number {
  if (distanceKm === null || radiusKm <= 0) return 0.5;
  return clamp01(1 - distanceKm / radiusKm);
}

function fieldLabel(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

export function evaluateBicycle(
  brief: BuyingBrief,
  listing: AnyListing,
  _now: Date = new Date(),
): GenericEvaluation {
  const generic = toGenericListing(listing);
  const { criteria, errors: criteriaErrors } = readCriteria(brief);
  const facts = readFacts(generic);
  const hardFailures: string[] = criteriaErrors.map((error) => `invalid brief criterion: ${error}`);
  const unknowns: string[] = [];
  const blockingUnknowns: string[] = [];
  const reasons: string[] = [];

  const noteUnknown = (field: string, blocking: boolean): void => {
    if (!unknowns.includes(field)) unknowns.push(field);
    if (blocking && !blockingUnknowns.includes(field)) blockingUnknowns.push(field);
  };

  if (facts.priceEur === null) {
    noteUnknown("price", true);
  } else if (facts.priceEur > brief.budget.purchaseMaxEur) {
    hardFailures.push(`price ${facts.priceEur} € exceeds the ${brief.budget.purchaseMaxEur} € cap`);
  }

  const radiusKm = brief.location.radiusKm;
  if (facts.distanceKm === null) {
    // A missing distance cannot prove the radius gate either way; keep it
    // visible without blocking the whole evaluation.
    noteUnknown("distance", false);
  } else {
    const toleranceKm = distanceToleranceKm(radiusKm);
    if (facts.distanceKm > radiusKm + toleranceKm) {
      hardFailures.push(
        `distance ${facts.distanceKm} km exceeds the ${radiusKm} km radius (+${toleranceKm} km tolerance)`,
      );
    }
  }

  if (criteria.type !== "any") {
    if (facts.type === null) {
      noteUnknown("type", true);
    } else if (facts.type !== criteria.type) {
      hardFailures.push(`type ${facts.type} does not match the required ${criteria.type}`);
    }
  }

  if (criteria.brakes !== "any") {
    if (facts.brakes === null) {
      noteUnknown("brakes", true);
    } else if (facts.brakes !== criteria.brakes) {
      hardFailures.push(`${facts.brakes} brakes do not match the required ${criteria.brakes} brakes`);
    }
  }

  if (criteria.condition !== "any") {
    // A project-bike brief may explicitly require "defect"; do not reject it
    // merely because the listing is marked damaged.
    if (facts.damaged && criteria.condition !== "defect") {
      hardFailures.push("listed as damaged or defective");
    }
    if (facts.condition === null) {
      noteUnknown("condition", true);
    } else if (facts.condition !== criteria.condition) {
      hardFailures.push(`condition ${facts.condition} does not match the required ${criteria.condition}`);
    }
  }

  if (criteria.frameSizeCm !== null) {
    if (facts.frameSizeCm === null) {
      noteUnknown("frameSizeCm", true);
    } else if (Math.abs(facts.frameSizeCm - criteria.frameSizeCm) > FRAME_SIZE_TOLERANCE_CM) {
      hardFailures.push(
        `frame size ${facts.frameSizeCm} cm is outside the required ${criteria.frameSizeCm} cm ± ${FRAME_SIZE_TOLERANCE_CM} cm`,
      );
    }
  }

  if (criteria.wheelSizeInch !== null) {
    if (facts.wheelSizeInch === null) {
      noteUnknown("wheelSizeInch", true);
    } else if (Math.abs(facts.wheelSizeInch - criteria.wheelSizeInch) > WHEEL_SIZE_TOLERANCE_INCH) {
      hardFailures.push(
        `wheel size ${facts.wheelSizeInch} in is outside the required ${criteria.wheelSizeInch} in ± ${WHEEL_SIZE_TOLERANCE_INCH} in`,
      );
    }
  }

  const fit = fitComponent(criteria, facts);
  const condition = conditionComponent(facts);
  const price = priceComponent(facts.priceEur, brief.budget.purchaseMaxEur);
  const distance = distanceComponent(facts.distanceKm, radiusKm);

  const evidenceKnown: Record<string, boolean> = {
    source: generic.source.trim() !== "",
    title: generic.title.trim() !== "",
    url: generic.url.trim() !== "",
    description: generic.description !== null && generic.description.trim() !== "",
    price: facts.priceEur !== null,
    priceEur: facts.priceEur !== null,
    distance: facts.distanceKm !== null,
    distanceKm: facts.distanceKm !== null,
    type: facts.type !== null,
    frameSizeCm: facts.frameSizeCm !== null,
    wheelSizeInch: facts.wheelSizeInch !== null,
    brakes: facts.brakes !== null,
    condition: facts.condition !== null,
    damaged: facts.damagedKnown,
    brand: readString(generic.attributes, BRAND_ATTRIBUTE_KEYS) !== null,
    frameMaterial: readString(generic.attributes, FRAME_MATERIAL_ATTRIBUTE_KEYS) !== null,
    drivetrain: readString(generic.attributes, DRIVETRAIN_ATTRIBUTE_KEYS) !== null,
  };
  const requiredEvidence =
    brief.evidence.requiredFields.length > 0
      ? brief.evidence.requiredFields
      : [...DEFAULT_EVIDENCE_FIELDS];
  const knownEvidence = requiredEvidence.filter(
    (field) =>
      evidenceKnown[field] ??
      attributeValue(generic.attributes, [field]) !== null,
  ).length;
  const evidence = requiredEvidence.length === 0 ? 0 : clamp01(knownEvidence / requiredEvidence.length);

  const preference = preferenceBoost(brief, generic);
  const rawScore =
    100 *
      (COMPONENT_WEIGHTS.fit * fit +
        COMPONENT_WEIGHTS.condition * condition +
        COMPONENT_WEIGHTS.price * price +
        COMPONENT_WEIGHTS.distance * distance +
        COMPONENT_WEIGHTS.evidence * evidence) +
    preference;
  const score =
    hardFailures.length > 0 ? 0 : Math.round(Math.min(100, rawScore) * 10) / 10;
  const verdict: GenericVerdict =
    hardFailures.length > 0
      ? "reject"
      : blockingUnknowns.length > 0
        ? "ask"
        : score >= 65
          ? "inspect"
          : "watch";

  if (hardFailures.length > 0) {
    reasons.push(...hardFailures);
    reasons.push("rejected because at least one hard criterion failed");
  } else if (blockingUnknowns.length > 0) {
    reasons.push("passes the hard gates that could be checked");
    for (const field of blockingUnknowns) {
      reasons.push(`missing ${fieldLabel(field)}: ask the seller before deciding`);
    }
    for (const field of unknowns) {
      if (blockingUnknowns.includes(field)) continue;
      reasons.push(`unverified ${fieldLabel(field)}`);
    }
    reasons.push("ask until the blocking details are confirmed");
  } else {
    reasons.push("passes all hard gates");
    if (criteria.type !== "any" && facts.type !== null) {
      reasons.push(`type ${facts.type} matches the required ${criteria.type}`);
    }
    if (criteria.brakes !== "any" && facts.brakes !== null) {
      reasons.push(`${facts.brakes} brakes match the requirement`);
    }
    if (criteria.condition !== "any" && facts.condition !== null) {
      reasons.push(`condition ${facts.condition} matches the requirement`);
    }
    if (facts.damaged) {
      reasons.push("the listing is marked as damaged or defective");
    }
    if (verdict === "inspect") {
      reasons.push(`score ${score} is at or above the 65 inspect threshold`);
    } else {
      reasons.push(`score ${score} is below the 65 inspect threshold, so keep watching`);
    }
    for (const field of unknowns) {
      reasons.push(`unverified ${fieldLabel(field)}`);
    }
  }

  return {
    verdict,
    hardPass: hardFailures.length === 0,
    hardFailures,
    unknowns,
    score,
    confidence: round2(evidence),
    reasons,
    components: {
      fit: round2(fit),
      condition: round2(condition),
      price: round2(price),
      distance: round2(distance),
      evidence: round2(evidence),
      preference: round2(preference),
    },
  };
}

const bicycleQuestions: OnboardingQuestion[] = [
  {
    id: "type",
    prompt: "What type of bicycle are you looking for?",
    help: "Pick any if you are open to every style.",
    kind: "choice",
    required: true,
    options: [...BICYCLE_TYPES, "any"],
  },
  {
    id: "frameSizeCm",
    prompt: "Which frame size fits you (cm)?",
    help: "Frame size roughly tracks rider height; 54 cm suits many riders around 170–180 cm.",
    kind: "number",
    required: true,
    placeholder: "54",
  },
  {
    id: "wheelSizeInch",
    prompt: "Preferred wheel size (inch)?",
    help: "Leave empty to accept any wheel size.",
    kind: "number",
    required: false,
    placeholder: "28",
  },
  {
    id: "brakes",
    prompt: "Which brakes do you require?",
    kind: "choice",
    required: true,
    options: ["any", "disc", "rim"],
  },
  {
    id: "condition",
    prompt: "Do you want a new or a used bicycle?",
    kind: "choice",
    required: true,
    options: ["used", "new", "any"],
  },
  {
    id: "purchaseMaxEur",
    prompt: "Maximum purchase price (EUR)?",
    kind: "number",
    required: true,
    placeholder: String(BICYCLE_DEFAULTS.purchaseMaxEur),
  },
  {
    id: "zip",
    prompt: "Which postcode should the search start from?",
    kind: "text",
    required: true,
    placeholder: BICYCLE_DEFAULTS.zip,
  },
  {
    id: "radiusKm",
    prompt: "How far are you willing to travel (km)?",
    kind: "number",
    required: true,
    placeholder: String(BICYCLE_DEFAULTS.radiusKm),
  },
];

function bicycleDefaultBrief(): BuyingBrief {
  const purchaseMaxEur = BICYCLE_DEFAULTS.purchaseMaxEur;
  const reserveEur = BICYCLE_DEFAULTS.reserveEur;
  return {
    category: "bicycle",
    budget: {
      purchaseMaxEur,
      reserveEur,
      allInEur: purchaseMaxEur + reserveEur,
    },
    location: {
      zip: BICYCLE_DEFAULTS.zip,
      radiusKm: BICYCLE_DEFAULTS.radiusKm,
    },
    hard: {
      type: "any",
      frameSizeCm: null,
      wheelSizeInch: null,
      brakes: "any",
      condition: "used",
    },
    preferences: [],
    evidence: { requiredFields: [...DEFAULT_EVIDENCE_FIELDS] },
    search: { keywords: [], exclude: [] },
    sources: ["manual"],
    schedule: null,
  };
}

export const bicyclePack: CategoryPack = {
  id: "bicycle",
  label: "Bicycle",
  version: "1.0.0",
  questions: bicycleQuestions,
  defaultBrief: bicycleDefaultBrief,
  validateHard: validateBicycleHard,
  evaluate: evaluateBicycle,
};
