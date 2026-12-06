/**
 * Category-neutral onboarding brief builder.
 *
 * Onboarding collects a small, stable set of answers (category, budget,
 * location, search text, schedule) plus category-specific `hard` criteria.
 * This module turns those answers into a `BuyingBrief` by starting from the
 * selected CategoryPack's `defaultBrief()` and overlaying only what the user
 * actually supplied. No car (or bicycle) field is named here: every
 * category-specific default comes from the pack, so adding a pack requires no
 * change to this file.
 *
 * The builder is pure: it reads no environment, clock, database, network or
 * filesystem, which also makes partial answers safe to persist and resume.
 * `mergeOnboardingAnswers` is the resumable counterpart: it overlays a patch
 * onto partial answers, so a multi-step wizard can save after each step.
 */

import type { AnalysisSettings, PreferenceRule } from "../core/types.js";
import { getCategoryPack, listCategoryPacks } from "../domain/categories/registry.js";
import type { BuyingBrief, CategoryId } from "../domain/categories/types.js";

export interface OnboardingAnswers {
  category: CategoryId;
  zip: string;
  radiusKm: number;
  purchaseMaxEur: number;
  reserveEur: number;
  hard?: Record<string, unknown>;
  preferences?: PreferenceRule[];
  evidence?: string[];
  keywords?: string[];
  exclude?: string[];
  sources?: string[];
  schedule?: string | null;
  analysis?: AnalysisSettings;
}

const PREFERENCE_FIELDS: readonly string[] = [
  "make",
  "model",
  "variant",
  "title",
  "equipment",
  "bodyType",
  "fuel",
  "transmission",
  "sellerType",
  "brand",
  "type",
  "drivetrain",
  "frameMaterial",
  "condition",
];

const MAX_RADIUS_KM = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Finite number or null; rejects NaN, infinities and numeric strings. */
function readFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function describeValue(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return "an array";
  if (value === null) return "null";
  return typeof value;
}

function knownCategoryIds(): CategoryId[] {
  return listCategoryPacks().map((pack) => pack.id);
}

function isKnownCategory(value: string): value is CategoryId {
  return knownCategoryIds().some((id) => id === value);
}

function validateStringArray(field: string, value: unknown, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array of strings`);
    return;
  }
  value.forEach((entry, index) => {
    if (typeof entry !== "string" || entry.trim() === "") {
      errors.push(`${field}[${index}] must be a non-empty string (got ${describeValue(entry)})`);
    }
  });
}

function validatePreferenceRule(rule: unknown, index: number, errors: string[]): void {
  const at = `preferences[${index}]`;
  if (!isRecord(rule)) {
    errors.push(`${at} must be an object`);
    return;
  }
  if (typeof rule.id !== "string" || rule.id.trim() === "") {
    errors.push(`${at}.id must be a non-empty string`);
  }
  if (typeof rule.label !== "string" || rule.label.trim() === "") {
    errors.push(`${at}.label must be a non-empty string`);
  }
  if (typeof rule.field !== "string" || !PREFERENCE_FIELDS.includes(rule.field)) {
    errors.push(`${at}.field must be one of ${PREFERENCE_FIELDS.join(", ")}`);
  }
  if (rule.match !== "contains" && rule.match !== "equals") {
    errors.push(`${at}.match must be "contains" or "equals"`);
  }
  if (typeof rule.value !== "string" || rule.value.trim() === "") {
    errors.push(`${at}.value must be a non-empty string`);
  }
  const weight = readFiniteNumber(rule.weight);
  if (weight === null || weight < 0) {
    errors.push(`${at}.weight must be a non-negative finite number`);
  }
  if (rule.enabled !== undefined && typeof rule.enabled !== "boolean") {
    errors.push(`${at}.enabled must be a boolean when present`);
  }
}

function validateAnalysisSettings(value: unknown, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push("analysis must be an object with minScore, minConfidence, maxCards and autoRun");
    return;
  }
  const minScore = readFiniteNumber(value.minScore);
  if (minScore === null || minScore < 0 || minScore > 100) {
    errors.push("analysis.minScore must be a number between 0 and 100");
  }
  const minConfidence = readFiniteNumber(value.minConfidence);
  if (minConfidence === null || minConfidence < 0 || minConfidence > 1) {
    errors.push("analysis.minConfidence must be a number between 0 and 1");
  }
  const maxCards = readFiniteNumber(value.maxCards);
  if (maxCards === null || !Number.isInteger(maxCards) || maxCards < 1) {
    errors.push("analysis.maxCards must be a positive integer");
  }
  if (typeof value.autoRun !== "boolean") {
    errors.push("analysis.autoRun must be a boolean");
  }
}

/**
 * Reports everything that is wrong or still missing, in a stable order.
 *
 * An empty array means the answers are complete and safe to build. Missing
 * required fields are errors: use this between wizard steps to tell the user
 * what remains. `allInEur` is never accepted from input — it is derived in
 * `buildOnboardingBrief` — so only the two components are validated here.
 */
export function validateOnboardingAnswers(answers: Partial<OnboardingAnswers>): string[] {
  const errors: string[] = [];

  const category: unknown = answers.category;
  if (category === undefined || category === null) {
    errors.push("category is required");
  } else if (typeof category !== "string") {
    errors.push(`category must be a string (got ${describeValue(category)})`);
  } else if (!isKnownCategory(category)) {
    errors.push(
      `category must be one of ${knownCategoryIds().join(", ")} (got ${describeValue(category)})`,
    );
  }

  const zip: unknown = answers.zip;
  if (zip === undefined || zip === null) {
    errors.push("zip is required");
  } else if (typeof zip !== "string") {
    errors.push(`zip must be a five-digit German postcode (got ${describeValue(zip)})`);
  } else if (!/^\d{5}$/.test(zip)) {
    errors.push(`zip must be a five-digit German postcode (got ${describeValue(zip)})`);
  }

  const radiusKm = readFiniteNumber(answers.radiusKm);
  if (answers.radiusKm === undefined || answers.radiusKm === null) {
    errors.push("radiusKm is required");
  } else if (radiusKm === null) {
    errors.push("radiusKm must be a finite number");
  } else if (radiusKm <= 0 || radiusKm > MAX_RADIUS_KM) {
    errors.push(`radiusKm must be greater than 0 and at most ${MAX_RADIUS_KM} (got ${radiusKm})`);
  }

  const purchaseMaxEur = readFiniteNumber(answers.purchaseMaxEur);
  if (answers.purchaseMaxEur === undefined || answers.purchaseMaxEur === null) {
    errors.push("purchaseMaxEur is required");
  } else if (purchaseMaxEur === null) {
    errors.push("purchaseMaxEur must be a finite number");
  } else if (purchaseMaxEur <= 0) {
    errors.push(`purchaseMaxEur must be greater than 0 (got ${purchaseMaxEur})`);
  }

  const reserveEur = readFiniteNumber(answers.reserveEur);
  if (answers.reserveEur === undefined || answers.reserveEur === null) {
    errors.push("reserveEur is required");
  } else if (reserveEur === null) {
    errors.push("reserveEur must be a finite number");
  } else if (reserveEur < 0) {
    errors.push(`reserveEur must be zero or more (got ${reserveEur})`);
  }

  if (purchaseMaxEur !== null && reserveEur !== null) {
    const allInEur = purchaseMaxEur + reserveEur;
    if (!Number.isFinite(allInEur) || allInEur <= 0) {
      errors.push("purchaseMaxEur + reserveEur must add up to a positive finite all-in budget");
    }
  }

  const hard: unknown = answers.hard;
  if (hard !== undefined && hard !== null && !isRecord(hard)) {
    errors.push("hard must be an object of category criteria");
  }

  const preferences: unknown = answers.preferences;
  if (preferences !== undefined && preferences !== null) {
    if (!Array.isArray(preferences)) {
      errors.push("preferences must be an array of preference rules");
    } else {
      preferences.forEach((rule, index) => validatePreferenceRule(rule, index, errors));
    }
  }

  validateStringArray("evidence", answers.evidence, errors);
  validateStringArray("keywords", answers.keywords, errors);
  validateStringArray("exclude", answers.exclude, errors);
  validateStringArray("sources", answers.sources, errors);

  const schedule: unknown = answers.schedule;
  if (schedule !== undefined && schedule !== null) {
    if (typeof schedule !== "string") {
      errors.push(`schedule must be a string or null (got ${describeValue(schedule)})`);
    } else if (schedule.trim() === "") {
      errors.push("schedule must not be an empty string; use null for manual runs");
    }
  }

  if (answers.analysis !== undefined && answers.analysis !== null) {
    validateAnalysisSettings(answers.analysis, errors);
  }

  if (typeof category === "string" && isKnownCategory(category) && isRecord(hard)) {
    const pack = getCategoryPack(category);
    for (const error of pack.validateHard?.(hard) ?? []) errors.push(`hard.${error}`);
  }

  return errors;
}

function clonePreferences(rules: readonly PreferenceRule[]): PreferenceRule[] {
  return rules.map((rule) => ({ ...rule }));
}

/**
 * Shallow per-key merge for `hard`. A `null` value is meaningful (it clears an
 * optional criterion such as a frame size), so only `undefined` is treated as
 * "not supplied"; everything else overwrites, and base-only keys survive.
 */
function mergeHard(
  base: Record<string, unknown> | undefined,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...(base ?? {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) merged[key] = value;
  }
  return merged;
}

/**
 * Builds the brief for the selected pack.
 *
 * Throws when the answers do not validate, so callers cannot persist a brief
 * with a broken budget or an unknown category. Omitted optional values keep
 * the pack defaults; supplied arrays replace (never append to) them because a
 * wizard resubmission states the full list.
 */
export function buildOnboardingBrief(answers: OnboardingAnswers): BuyingBrief {
  const errors = validateOnboardingAnswers(answers);
  if (errors.length > 0) {
    throw new Error(`Invalid onboarding answers: ${errors.join("; ")}`);
  }

  const pack = getCategoryPack(answers.category);
  const base = pack.defaultBrief();
  const purchaseMaxEur = answers.purchaseMaxEur;
  const reserveEur = answers.reserveEur;
  const hard = mergeHard(base.hard, answers.hard ?? {});
  const hardErrors = pack.validateHard?.(hard) ?? [];
  if (hardErrors.length > 0) {
    throw new Error(`Invalid onboarding answers: ${hardErrors.map((error) => `hard.${error}`).join("; ")}`);
  }

  return {
    category: pack.id,
    budget: {
      purchaseMaxEur,
      reserveEur,
      allInEur: purchaseMaxEur + reserveEur,
    },
    location: {
      zip: answers.zip,
      radiusKm: answers.radiusKm,
    },
    hard,
    preferences: clonePreferences(answers.preferences ?? base.preferences),
    evidence: { requiredFields: [...(answers.evidence ?? base.evidence.requiredFields)] },
    search: {
      keywords: [...(answers.keywords ?? base.search.keywords)],
      exclude: [...(answers.exclude ?? base.search.exclude)],
    },
    sources: [...(answers.sources ?? base.sources)],
    schedule: answers.schedule === undefined ? base.schedule : answers.schedule,
    analysis: answers.analysis === undefined ? base.analysis : { ...answers.analysis },
  };
}

/**
 * Overlays a patch onto partial answers, for resumable onboarding.
 *
 * Numeric and text fields replace. `hard` merges key by key (base criteria
 * survive a patch that only changes one criterion). Array fields
 * (`preferences`, `evidence`, `keywords`, `exclude`, `sources`) are replaced
 * wholesale when present and left untouched when absent — a saved step must
 * never silently erase an earlier step's list. `schedule: null` explicitly
 * clears a schedule; omitting `schedule` keeps the previous value.
 *
 * Neither argument is mutated, and nothing is validated here: drafts may be
 * partial. Call `validateOnboardingAnswers` before building the brief.
 */
export function mergeOnboardingAnswers(
  base: Partial<OnboardingAnswers>,
  patch: Partial<OnboardingAnswers>,
): Partial<OnboardingAnswers> {
  const merged: Partial<OnboardingAnswers> = { ...base };

  if (patch.category !== undefined) merged.category = patch.category;
  if (patch.zip !== undefined) merged.zip = patch.zip;
  if (patch.radiusKm !== undefined) merged.radiusKm = patch.radiusKm;
  if (patch.purchaseMaxEur !== undefined) merged.purchaseMaxEur = patch.purchaseMaxEur;
  if (patch.reserveEur !== undefined) merged.reserveEur = patch.reserveEur;

  if (patch.hard !== undefined) merged.hard = mergeHard(base.hard, patch.hard);
  if (patch.preferences !== undefined) merged.preferences = clonePreferences(patch.preferences);
  if (patch.evidence !== undefined) merged.evidence = [...patch.evidence];
  if (patch.keywords !== undefined) merged.keywords = [...patch.keywords];
  if (patch.exclude !== undefined) merged.exclude = [...patch.exclude];
  if (patch.sources !== undefined) merged.sources = [...patch.sources];

  if (patch.schedule !== undefined) merged.schedule = patch.schedule;
  if (patch.analysis !== undefined) merged.analysis = { ...patch.analysis };

  return merged;
}
