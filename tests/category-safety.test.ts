import test from "node:test";
import assert from "node:assert/strict";
import { buildOnboardingBrief, validateOnboardingAnswers } from "../src/onboarding/build.js";
import { bicyclePack } from "../src/domain/bicycle/pack.js";
import { bicycleFixture, buildManualBicycleListing } from "../src/domain/bicycle/manual.js";
import { carPack } from "../src/domain/categories/car.js";
import type { BuyingBrief } from "../src/domain/categories/types.js";

function bicycleBrief(hard: Record<string, unknown> = {}): BuyingBrief {
  return buildOnboardingBrief({
    category: "bicycle",
    zip: "69168",
    radiusKm: 50,
    purchaseMaxEur: 800,
    reserveEur: 150,
    hard: { type: "trekking", frameSizeCm: 54, wheelSizeInch: 28, brakes: "disc", condition: "used", ...hard },
    keywords: ["trekking"],
    sources: ["manual"],
  });
}

test("unknown bicycle hard criteria are validation errors, not 'any'", () => {
  const errors = validateOnboardingAnswers({
    category: "bicycle",
    zip: "69168",
    radiusKm: 50,
    purchaseMaxEur: 800,
    reserveEur: 150,
    hard: { type: "e-bike", brakes: "coaster", frameSizeCm: "large" },
  });
  assert.ok(errors.some((error) => error.includes("hard.type")));
  assert.ok(errors.some((error) => error.includes("hard.brakes")));
  assert.ok(errors.some((error) => error.includes("hard.frameSizeCm")));
  assert.throws(() => bicycleBrief({ type: "e-bike" }), /invalid brief criterion|Invalid onboarding/i);
});

test("unknown hard keys are rejected and cannot widen a gate", () => {
  const errors = validateOnboardingAnswers({
    category: "bicycle",
    zip: "69168",
    radiusKm: 50,
    purchaseMaxEur: 800,
    reserveEur: 150,
    hard: { tipe: "trekking", frameSizeCm: 54, wheelSizeInch: 28, brakes: "disc", condition: "used" },
  });
  assert.ok(errors.some((error) => error.includes('unknown hard criterion "tipe"')));

  const carErrors = validateOnboardingAnswers({
    category: "car",
    zip: "69168",
    radiusKm: 200,
    purchaseMaxEur: 7000,
    reserveEur: 800,
    hard: { minSeat: 7 },
  });
  assert.ok(carErrors.some((error) => error.includes('unknown hard criterion "minSeat"')));
});

test("an invalid brief cannot silently pass evaluation", () => {
  const brief = { ...bicycleBrief(), hard: { ...bicycleBrief().hard, type: "e-bike" } };
  const result = bicyclePack.evaluate(brief, bicycleFixture());
  assert.equal(result.verdict, "reject");
  assert.equal(result.hardPass, false);
  assert.ok(result.hardFailures.some((failure) => failure.includes("invalid brief criterion")));
});

test("condition=defect is a real requirement, not a widening to any", () => {
  const brief = bicycleBrief({ condition: "defect" });
  const perfect = bicyclePack.evaluate(brief, bicycleFixture());
  assert.equal(perfect.verdict, "reject");
  assert.ok(perfect.hardFailures.some((failure) => failure.includes("condition")));

  const defective = bicyclePack.evaluate(
    brief,
    buildManualBicycleListing({ ...bicycleFixture(), condition: "defect", damaged: true }),
  );
  assert.equal(defective.hardPass, true);
  assert.notEqual(defective.verdict, "reject");
});

test("bicycle preferences affect ranking", () => {
  const brief = {
    ...bicycleBrief({ type: "any", frameSizeCm: null, wheelSizeInch: null, brakes: "any" }),
    preferences: [{ id: "brand-a", label: "Brand A", field: "brand" as const, match: "equals" as const, value: "Brand A", weight: 25 }],
  };
  const a = bicyclePack.evaluate(brief, bicycleFixture({ externalId: "a", brand: "Brand A" }));
  const b = bicyclePack.evaluate(brief, bicycleFixture({ externalId: "b", brand: "Brand B" }));
  assert.ok(a.score > b.score, `${a.score} should exceed ${b.score}`);
  assert.equal(a.components.preference, 25);
});

test("bicycle onboarding accepts bicycle preference fields", () => {
  const brief = buildOnboardingBrief({
    category: "bicycle",
    zip: "69168",
    radiusKm: 50,
    purchaseMaxEur: 800,
    reserveEur: 150,
    hard: { type: "trekking", frameSizeCm: 54, wheelSizeInch: 28, brakes: "disc", condition: "used" },
    preferences: [
      { id: "brand-a", label: "Brand A", field: "brand", match: "equals", value: "Brand A", weight: 20 },
      { id: "drivetrain", label: "Deore", field: "drivetrain", match: "contains", value: "Deore", weight: 5 },
    ],
  });
  assert.equal(brief.preferences.length, 2);
  assert.equal(brief.preferences[0].field, "brand");
  assert.equal(brief.preferences[1].field, "drivetrain");
});

test("car pack reads env defaults at call time and clones mutable arrays", () => {
  const originalZip = process.env.SEARCH_ZIP;
  process.env.SEARCH_ZIP = "12345";
  try {
    assert.equal(carPack.defaultBrief().location.zip, "12345");
    const first = carPack.defaultBrief();
    first.preferences.push({ id: "x", label: "x", field: "make", match: "equals", value: "x", weight: 1 });
    assert.equal(carPack.defaultBrief().preferences.length, first.preferences.length - 1);
  } finally {
    if (originalZip === undefined) delete process.env.SEARCH_ZIP;
    else process.env.SEARCH_ZIP = originalZip;
  }
});
