import test from "node:test";
import assert from "node:assert/strict";
import { bicyclePack } from "../src/domain/bicycle/pack.js";
import { bicycleFixture, buildManualBicycleListing } from "../src/domain/bicycle/manual.js";
import { getCategoryPack, listCategoryPacks } from "../src/domain/categories/registry.js";
import { carPack } from "../src/domain/categories/car.js";
import type { BuyingBrief, CategoryId } from "../src/domain/categories/types.js";

const MATCHING_HARD = {
  type: "trekking",
  frameSizeCm: 54,
  wheelSizeInch: 28,
  brakes: "disc",
  condition: "used",
};

function bicycleBrief(
  hard: Record<string, unknown> = {},
  purchaseMaxEur = 800,
  radiusKm = 50,
): BuyingBrief {
  const base = bicyclePack.defaultBrief();
  return {
    ...base,
    budget: {
      purchaseMaxEur,
      reserveEur: base.budget.reserveEur,
      allInEur: purchaseMaxEur + base.budget.reserveEur,
    },
    location: { ...base.location, radiusKm },
    hard: { ...base.hard, ...hard },
  };
}

test("bicycle pack exposes the generic category contract", () => {
  assert.equal(bicyclePack.id, "bicycle");
  assert.equal(bicyclePack.label, "Bicycle");
  assert.equal(bicyclePack.version, "1.0.0");

  const questionIds = bicyclePack.questions.map((question) => question.id);
  for (const id of ["type", "frameSizeCm", "wheelSizeInch", "brakes", "condition"]) {
    assert.ok(questionIds.includes(id), `missing onboarding question ${id}`);
  }

  const brief = bicyclePack.defaultBrief();
  assert.equal(brief.category, "bicycle");
  assert.equal(brief.budget.allInEur, brief.budget.purchaseMaxEur + brief.budget.reserveEur);
  assert.deepEqual(
    Object.keys(brief.hard).sort(),
    ["brakes", "condition", "frameSizeCm", "type", "wheelSizeInch"],
  );

  // Every call must return an independent brief, not a shared mutable object.
  brief.hard.type = "road";
  assert.equal(bicyclePack.defaultBrief().hard.type, "any");
});

test("inspects a bicycle that matches every hard criterion", () => {
  const result = bicyclePack.evaluate(bicycleBrief(MATCHING_HARD), bicycleFixture());

  assert.equal(result.verdict, "inspect");
  assert.equal(result.hardPass, true);
  assert.deepEqual(result.hardFailures, []);
  assert.deepEqual(result.unknowns, []);
  assert.ok(result.score >= 65 && result.score <= 100, `unexpected score ${result.score}`);
  assert.equal(result.confidence, 1);

  for (const component of ["fit", "condition", "price", "distance", "evidence"]) {
    const value = result.components[component];
    assert.equal(typeof value, "number", `missing component ${component}`);
    assert.ok(value >= 0 && value <= 1, `${component} outside 0..1: ${value}`);
  }
  assert.equal(result.components.fit, 1);
  assert.equal(result.components.evidence, 1);

  const reasons = result.reasons.join(" ");
  assert.match(reasons, /passes all hard gates/);
  assert.match(reasons, /type trekking/);
  assert.match(reasons, /disc brakes/);
  assert.match(reasons, /condition used/);
  assert.match(reasons, /65 inspect threshold/);
});

test("asks instead of guessing when the frame size is missing", () => {
  const result = bicyclePack.evaluate(
    bicycleBrief(MATCHING_HARD),
    bicycleFixture({ frameSizeCm: null }),
  );

  assert.equal(result.verdict, "ask");
  assert.equal(result.hardPass, true);
  assert.deepEqual(result.hardFailures, []);
  assert.ok(result.unknowns.includes("frameSizeCm"));
  assert.ok(result.reasons.some((reason) => reason.toLowerCase().includes("frame size")));
});

test("rejects a frame size outside the tolerance", () => {
  const result = bicyclePack.evaluate(
    bicycleBrief(MATCHING_HARD),
    bicycleFixture({ frameSizeCm: 48 }),
  );

  assert.equal(result.verdict, "reject");
  assert.equal(result.hardPass, false);
  assert.ok(result.hardFailures.some((failure) => failure.includes("frame size")));
});

test("rejects a bicycle above the global purchase cap", () => {
  const result = bicyclePack.evaluate(
    bicycleBrief(MATCHING_HARD, 800),
    bicycleFixture({ priceEur: 1200 }),
  );

  assert.equal(result.verdict, "reject");
  assert.equal(result.hardPass, false);
  assert.equal(result.score, 0);
  assert.ok(result.hardFailures.some((failure) => failure.includes("price") && failure.includes("cap")));
  assert.ok(result.reasons.length > 0);
  assert.match(result.reasons.join(" "), /hard criterion failed/);
});

test("rejects a specific type mismatch", () => {
  const result = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, type: "city" }),
    bicycleFixture(),
  );

  assert.equal(result.verdict, "reject");
  assert.equal(result.hardPass, false);
  assert.ok(result.hardFailures.some((failure) => failure.includes("type trekking")));
  assert.ok(result.hardFailures.some((failure) => failure.includes("required city")));
});

test("brake requirements are a hard gate but a matching type passes", () => {
  const rimListing = bicycleFixture({ brakes: "rim" });

  const discRequired = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, brakes: "disc" }),
    rimListing,
  );
  assert.equal(discRequired.verdict, "reject");
  assert.ok(discRequired.hardFailures.some((failure) => failure.includes("rim brakes")));

  const rimRequired = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, brakes: "rim" }),
    rimListing,
  );
  assert.equal(rimRequired.verdict, "inspect");
  assert.equal(rimRequired.hardPass, true);
});

test("condition and damage gates distinguish new, used and defective bikes", () => {
  const newRequired = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, condition: "new" }),
    bicycleFixture(),
  );
  assert.equal(newRequired.verdict, "reject");
  assert.ok(newRequired.hardFailures.some((failure) => failure.includes("condition used")));

  const usedRequired = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, condition: "used" }),
    bicycleFixture({ damaged: true }),
  );
  assert.equal(usedRequired.verdict, "reject");
  assert.ok(usedRequired.hardFailures.some((failure) => failure.includes("damaged")));

  const defectCondition = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, condition: "used" }),
    bicycleFixture({ damaged: false, condition: "defect" }),
  );
  assert.equal(defectCondition.verdict, "reject");
  assert.ok(defectCondition.hardFailures.some((failure) => failure.includes("damaged or defective")));

  // With condition "any" a damaged bike is not a hard failure, but the
  // condition component records the damage.
  const anyCondition = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, condition: "any" }),
    bicycleFixture({ damaged: true }),
  );
  assert.equal(anyCondition.hardPass, true);
  assert.ok(anyCondition.components.condition <= 0.05);
});

test("asks when the required condition is not stated", () => {
  const result = bicyclePack.evaluate(
    bicycleBrief({ ...MATCHING_HARD, condition: "used" }),
    bicycleFixture({ condition: null }),
  );

  assert.equal(result.verdict, "ask");
  assert.equal(result.hardPass, true);
  assert.ok(result.unknowns.includes("condition"));
  assert.ok(result.reasons.some((reason) => reason.toLowerCase().includes("missing condition")));
});

test("wheel size is gated when required and asked for when absent", () => {
  const brief = bicycleBrief({ ...MATCHING_HARD, wheelSizeInch: 28 });

  const mismatch = bicyclePack.evaluate(brief, bicycleFixture({ wheelSizeInch: 26 }));
  assert.equal(mismatch.verdict, "reject");
  assert.ok(mismatch.hardFailures.some((failure) => failure.includes("wheel size")));

  const missing = bicyclePack.evaluate(brief, bicycleFixture({ wheelSizeInch: null }));
  assert.equal(missing.verdict, "ask");
  assert.ok(missing.unknowns.includes("wheelSizeInch"));
});

test("watches a complete listing whose score stays below the inspect threshold", () => {
  const listing = buildManualBicycleListing({
    title: "Used mountain bike",
    priceEur: 790,
    distanceKm: 48,
    attributes: { type: "mountain", brakes: "rim", condition: "used" },
  });
  const brief = bicycleBrief({
    type: "any",
    frameSizeCm: null,
    wheelSizeInch: null,
    brakes: "any",
    condition: "any",
  });

  const result = bicyclePack.evaluate(brief, listing);

  assert.equal(result.hardPass, true);
  assert.equal(result.verdict, "watch");
  assert.ok(result.score < 65, `expected a low score, got ${result.score}`);
  assert.match(result.reasons.join(" "), /keep watching/);
});

test("category registry resolves the car and bicycle packs and rejects unknown ids", () => {
  assert.equal(getCategoryPack("car"), carPack);
  assert.equal(getCategoryPack("bicycle"), bicyclePack);
  assert.deepEqual(
    listCategoryPacks().map((pack) => pack.id),
    ["car", "bicycle"],
  );
  assert.throws(() => getCategoryPack("laptop" as CategoryId), /unknown category/i);

  const viaRegistry = getCategoryPack("bicycle").evaluate(
    bicycleBrief(MATCHING_HARD),
    bicycleFixture(),
  );
  assert.equal(viaRegistry.verdict, "inspect");
});
