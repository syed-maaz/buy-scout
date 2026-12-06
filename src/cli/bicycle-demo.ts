import "../core/env.js";
import { bicycleFixture } from "../domain/bicycle/manual.js";
import { bicyclePack } from "../domain/bicycle/pack.js";
import { buildOnboardingBrief } from "../onboarding/build.js";

const brief = buildOnboardingBrief({
  category: "bicycle",
  zip: "69168",
  radiusKm: 50,
  purchaseMaxEur: 800,
  reserveEur: 150,
  hard: {
    type: "trekking",
    frameSizeCm: 54,
    wheelSizeInch: 28,
    brakes: "disc",
    condition: "used",
  },
  keywords: ["trekking", "disc"],
  sources: ["manual"],
});

const evaluation = bicyclePack.evaluate(brief, bicycleFixture());
console.log(JSON.stringify({ brief, evaluation }, null, 2));
if (evaluation.verdict === "reject") process.exitCode = 1;
