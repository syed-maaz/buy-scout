import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOnboardingBrief,
  mergeOnboardingAnswers,
  validateOnboardingAnswers,
} from "../src/onboarding/build.js";
import type { OnboardingAnswers } from "../src/onboarding/build.js";
import { carPack } from "../src/domain/categories/car.js";
import { bicyclePack } from "../src/domain/bicycle/pack.js";
import type { PreferenceRule } from "../src/core/types.js";
import type { CategoryId } from "../src/domain/categories/types.js";

const CAR_ANSWERS: OnboardingAnswers = {
  category: "car",
  zip: "69168",
  radiusKm: 200,
  purchaseMaxEur: 7000,
  reserveEur: 800,
  hard: { minSeats: 7 },
};

const BICYCLE_ANSWERS: OnboardingAnswers = {
  category: "bicycle",
  zip: "10115",
  radiusKm: 25,
  purchaseMaxEur: 600,
  reserveEur: 100,
  hard: { type: "city", frameSizeCm: 52, brakes: "disc", condition: "new" },
};

function rule(id: string, value: string): PreferenceRule {
  return { id, label: value, field: "make", match: "contains", value, weight: 10 };
}

test("car brief overrides pack defaults and derives the all-in budget", () => {
  const brief = buildOnboardingBrief(CAR_ANSWERS);
  const packDefault = carPack.defaultBrief();

  assert.equal(brief.category, "car");
  assert.deepEqual(brief.budget, { purchaseMaxEur: 7000, reserveEur: 800, allInEur: 7800 });
  assert.deepEqual(brief.location, { zip: "69168", radiusKm: 200 });

  // Supplied hard criterion wins; untouched car criteria keep pack defaults.
  assert.equal(brief.hard.minSeats, 7);
  assert.equal(brief.hard.minDoors, packDefault.hard.minDoors);
  assert.equal(brief.hard.maxMileageKm, packDefault.hard.maxMileageKm);
  assert.equal(brief.hard.excludeDamaged, packDefault.hard.excludeDamaged);

  // Pack-level defaults survive for omitted optional answers.
  assert.deepEqual(brief.sources, packDefault.sources);
  assert.deepEqual(brief.preferences, packDefault.preferences);
  assert.deepEqual(brief.evidence, packDefault.evidence);
  assert.deepEqual(brief.search, { keywords: [], exclude: [] });
  assert.equal(brief.schedule, null);
  assert.deepEqual(brief.analysis, packDefault.analysis);
});

test("bicycle brief comes from the bicycle pack and contains no car fields", () => {
  const brief = buildOnboardingBrief(BICYCLE_ANSWERS);
  const packDefault = bicyclePack.defaultBrief();

  assert.equal(brief.category, "bicycle");
  assert.deepEqual(brief.budget, { purchaseMaxEur: 600, reserveEur: 100, allInEur: 700 });
  assert.equal(brief.hard.type, "city");
  assert.equal(brief.hard.frameSizeCm, 52);
  assert.equal(brief.hard.brakes, "disc");
  assert.equal(brief.hard.condition, "new");
  // Omitted criterion keeps the pack's own default (null, not a car value).
  assert.equal(brief.hard.wheelSizeInch, packDefault.hard.wheelSizeInch);
  assert.equal(brief.hard.wheelSizeInch, null);

  // Nothing car-specific may leak into a non-car brief.
  assert.equal("minSeats" in brief.hard, false);
  assert.equal("maxMileageKm" in brief.hard, false);
  assert.equal("fuel" in brief.hard, false);

  assert.deepEqual(brief.evidence, packDefault.evidence);
  assert.deepEqual(brief.sources, ["manual"]);
  assert.deepEqual(brief.search, { keywords: [], exclude: [] });
  assert.equal(brief.schedule, null);
});

test("invalid German postcodes are rejected", () => {
  for (const zip of ["6916", "691688", "ABCDE", "6916a", ""]) {
    const answers = { ...CAR_ANSWERS, zip };
    const errors = validateOnboardingAnswers(answers);
    assert.ok(
      errors.some((error) => error.includes("zip")),
      `expected a zip error for ${JSON.stringify(zip)}, got ${JSON.stringify(errors)}`,
    );
    assert.throws(() => buildOnboardingBrief(answers), /zip/);
  }
});

test("unknown categories are rejected by validation and by build", () => {
  const answers = { ...CAR_ANSWERS, category: "boat" as CategoryId };

  const errors = validateOnboardingAnswers(answers);
  assert.ok(errors.some((error) => error.includes("category")), JSON.stringify(errors));
  assert.throws(() => buildOnboardingBrief(answers), /category/);
});

test("validation accepts complete answers and reports every missing field", () => {
  assert.deepEqual(validateOnboardingAnswers(CAR_ANSWERS), []);

  const missing = validateOnboardingAnswers({});
  for (const field of ["category", "zip", "radiusKm", "purchaseMaxEur", "reserveEur"]) {
    assert.ok(
      missing.some((error) => error.startsWith(field)),
      `expected a missing ${field} error, got ${JSON.stringify(missing)}`,
    );
  }
});

test("validation rejects out-of-range budgets, radii and malformed lists", () => {
  const cases: Array<{ patch: Partial<OnboardingAnswers>; field: string }> = [
    { patch: { radiusKm: 0 }, field: "radiusKm" },
    { patch: { radiusKm: 1001 }, field: "radiusKm" },
    { patch: { radiusKm: Number.NaN }, field: "radiusKm" },
    { patch: { purchaseMaxEur: 0 }, field: "purchaseMaxEur" },
    { patch: { reserveEur: -1 }, field: "reserveEur" },
    { patch: { keywords: "cheap" as unknown as string[] }, field: "keywords" },
    { patch: { sources: ["autoscout24", 7 as unknown as string] }, field: "sources" },
    { patch: { schedule: "" }, field: "schedule" },
    {
      patch: { preferences: [{ id: "", label: "x", field: "make", match: "contains", value: "", weight: -1 }] as unknown as PreferenceRule[] },
      field: "preferences",
    },
  ];

  for (const { patch, field } of cases) {
    const errors = validateOnboardingAnswers({ ...CAR_ANSWERS, ...patch });
    assert.ok(
      errors.some((error) => error.includes(field)),
      `expected a ${field} error for ${JSON.stringify(patch)}, got ${JSON.stringify(errors)}`,
    );
  }
});

test("all-in budget is purchase + reserve and ignores a supplied all-in value", () => {
  assert.equal(
    buildOnboardingBrief({ ...CAR_ANSWERS, purchaseMaxEur: 1200.5, reserveEur: 99.5 }).budget.allInEur,
    1300,
  );

  // A zero reserve is allowed and the all-in figure collapses to the purchase cap.
  const noReserve = buildOnboardingBrief({ ...CAR_ANSWERS, purchaseMaxEur: 5000, reserveEur: 0 });
  assert.equal(noReserve.budget.allInEur, 5000);

  // allInEur is derived, never read from input.
  const withFakeAllIn = { ...CAR_ANSWERS, allInEur: 99999 } as unknown as OnboardingAnswers;
  assert.equal(buildOnboardingBrief(withFakeAllIn).budget.allInEur, 7800);
});

test("resumable merge keeps earlier steps, pack defaults and hard-criteria siblings", () => {
  const draft: Partial<OnboardingAnswers> = { category: "bicycle" };

  const step1 = mergeOnboardingAnswers(draft, {
    zip: "10115",
    radiusKm: 30,
    purchaseMaxEur: 500,
    reserveEur: 100,
  });
  const step2 = mergeOnboardingAnswers(step1, { hard: { type: "city", frameSizeCm: 52 } });
  const step3 = mergeOnboardingAnswers(step2, { keywords: ["city bike"], sources: ["manual"] });

  assert.deepEqual(step3, {
    category: "bicycle",
    zip: "10115",
    radiusKm: 30,
    purchaseMaxEur: 500,
    reserveEur: 100,
    hard: { type: "city", frameSizeCm: 52 },
    keywords: ["city bike"],
    sources: ["manual"],
  });

  // The original draft is never mutated by any merge.
  assert.deepEqual(draft, { category: "bicycle" });

  const brief = buildOnboardingBrief(step3 as OnboardingAnswers);
  assert.equal(brief.hard.type, "city");
  assert.equal(brief.hard.frameSizeCm, 52);
  assert.equal(brief.hard.brakes, "any"); // pack default survives step 2
  assert.equal(brief.hard.condition, "used"); // pack default survives step 2
  assert.deepEqual(brief.search.keywords, ["city bike"]);
  assert.deepEqual(brief.sources, ["manual"]);

  // A later step changing one criterion must not drop its siblings.
  const refined = mergeOnboardingAnswers(step3, { hard: { condition: "new" } });
  const refinedBrief = buildOnboardingBrief(refined as OnboardingAnswers);
  assert.equal(refinedBrief.hard.type, "city");
  assert.equal(refinedBrief.hard.frameSizeCm, 52);
  assert.equal(refinedBrief.hard.condition, "new");
  assert.deepEqual(step3.hard, { type: "city", frameSizeCm: 52 });
});

test("merge replaces list fields instead of appending and clones preferences", () => {
  const preferenceA = rule("a", "Volkswagen");
  const preferenceB = rule("b", "Toyota");
  const base: Partial<OnboardingAnswers> = {
    category: "car",
    keywords: ["a"],
    sources: ["autoscout24"],
    hard: { minSeats: 5 },
    preferences: [preferenceA],
  };

  const next = mergeOnboardingAnswers(base, {
    keywords: ["b"],
    sources: [],
    preferences: [preferenceB],
  });

  assert.deepEqual(next.keywords, ["b"]);
  assert.deepEqual(next.sources, []);
  assert.deepEqual(next.preferences, [preferenceB]);
  assert.notEqual(next.preferences?.[0], preferenceB); // cloned, not aliased
  assert.deepEqual(base.keywords, ["a"]);
  assert.deepEqual(base.sources, ["autoscout24"]);
  assert.deepEqual(base.preferences, [preferenceA]);
});

test("schedule is retained, replaced and explicitly cleared", () => {
  const scheduled = buildOnboardingBrief({ ...CAR_ANSWERS, schedule: "0 9 * * 1" });
  assert.equal(scheduled.schedule, "0 9 * * 1");

  assert.equal(buildOnboardingBrief({ ...CAR_ANSWERS, schedule: null }).schedule, null);

  const merged = mergeOnboardingAnswers({ schedule: "0 9 * * 1" }, { radiusKm: 50 });
  assert.equal(merged.schedule, "0 9 * * 1");

  const replaced = mergeOnboardingAnswers(merged, { schedule: "30 7 * * *" });
  assert.equal(replaced.schedule, "30 7 * * *");

  const cleared = mergeOnboardingAnswers(replaced, { schedule: null });
  assert.equal(cleared.schedule, null);
});

test("omitted optional answers keep pack defaults; explicit empty lists clear them", () => {
  const defaults = buildOnboardingBrief({
    category: "bicycle",
    zip: "10115",
    radiusKm: 25,
    purchaseMaxEur: 600,
    reserveEur: 100,
  });
  assert.deepEqual(defaults.sources, ["manual"]);
  assert.deepEqual(defaults.search, { keywords: [], exclude: [] });
  assert.deepEqual(defaults.preferences, []);

  const cleared = buildOnboardingBrief({
    category: "bicycle",
    zip: "10115",
    radiusKm: 25,
    purchaseMaxEur: 600,
    reserveEur: 100,
    sources: [],
    keywords: [],
    exclude: ["defekt"],
    evidence: ["type"],
  });
  assert.deepEqual(cleared.sources, []);
  assert.deepEqual(cleared.search, { keywords: [], exclude: ["defekt"] });
  assert.deepEqual(cleared.evidence, { requiredFields: ["type"] });
});
