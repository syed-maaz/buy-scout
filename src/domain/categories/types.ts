import type { AnalysisSettings, NormalisedListing, PreferenceRule } from "../../core/types.js";

export type CategoryId = "car" | "bicycle";

export type GenericVerdict = "inspect" | "ask" | "watch" | "reject";

export interface BuyingBudget {
  purchaseMaxEur: number;
  reserveEur: number;
  allInEur: number;
}

export interface BuyingLocation {
  zip: string;
  radiusKm: number;
}

export interface BuyingSearch {
  keywords: string[];
  exclude: string[];
}

/**
 * Category-neutral brief. Category-specific hard criteria live in `hard` and are
 * validated by the selected CategoryPack.
 */
export interface BuyingBrief {
  category: CategoryId;
  budget: BuyingBudget;
  location: BuyingLocation;
  hard: Record<string, unknown>;
  preferences: PreferenceRule[];
  evidence: { requiredFields: string[] };
  search: BuyingSearch;
  sources: string[];
  schedule: string | null;
  analysis?: AnalysisSettings;
}

/**
 * Common shape for non-car categories. Car listings keep using NormalisedListing.
 */
export interface GenericListing {
  source: string;
  externalId: string;
  url: string;
  title: string;
  priceEur: number | null;
  currency: "EUR";
  city: string | null;
  zip: string | null;
  distanceKm: number | null;
  description: string | null;
  attributes: Record<string, string | number | boolean | null>;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface GenericEvaluation {
  verdict: GenericVerdict;
  hardPass: boolean;
  hardFailures: string[];
  unknowns: string[];
  score: number;
  confidence: number;
  reasons: string[];
  components: Record<string, number>;
}

export interface OnboardingQuestion {
  id: string;
  prompt: string;
  help?: string;
  kind: "text" | "number" | "choice" | "multi-choice" | "boolean";
  required: boolean;
  options?: string[];
  placeholder?: string;
}

export type AnyListing = NormalisedListing | GenericListing;

export interface CategoryPack {
  id: CategoryId;
  label: string;
  version: string;
  questions: OnboardingQuestion[];
  defaultBrief: () => BuyingBrief;
  /** Reject typo'd or unsupported hard criteria instead of widening them. */
  validateHard?: (hard: Record<string, unknown>) => string[];
  evaluate: (brief: BuyingBrief, listing: AnyListing, now?: Date) => GenericEvaluation;
}

export function isGenericListing(listing: AnyListing): listing is GenericListing {
  return "attributes" in listing;
}
