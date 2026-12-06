import "../core/env.js";
import { writeFileSync } from "node:fs";
import { buildOnboardingBrief, type OnboardingAnswers } from "../onboarding/build.js";
import type { CategoryId } from "../domain/categories/types.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function jsonArg(name: string): Record<string, unknown> | undefined {
  const raw = arg(name);
  if (!raw) return undefined;
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`--${name} must be a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

try {
  const category = (arg("category") ?? "bicycle") as CategoryId;
  const answers: OnboardingAnswers = {
    category,
    zip: arg("zip") ?? "69168",
    radiusKm: Number(arg("radius") ?? "50"),
    purchaseMaxEur: Number(arg("purchase") ?? "800"),
    reserveEur: Number(arg("reserve") ?? "150"),
    hard: jsonArg("hard"),
    keywords: arg("keywords")?.split(",").map((item) => item.trim()).filter(Boolean) ?? [],
    sources: arg("sources")?.split(",").map((item) => item.trim()).filter(Boolean),
    schedule: arg("schedule") ?? null,
  };

  const brief = buildOnboardingBrief(answers);
  const out = arg("out");
  if (out) {
    writeFileSync(out, `${JSON.stringify(brief, null, 2)}\n`, "utf8");
    console.log(`Wrote ${out}`);
  } else {
    console.log(JSON.stringify(brief, null, 2));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
