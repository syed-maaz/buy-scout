import { bicyclePack } from "../bicycle/pack.js";
import { carPack } from "./car.js";
import type { CategoryId, CategoryPack } from "./types.js";

const PACKS: Record<string, CategoryPack> = {
  car: carPack,
  bicycle: bicyclePack,
};

/** Stable order used by onboarding and the API/MCP listing endpoints. */
const PACK_ORDER: readonly CategoryId[] = ["car", "bicycle"];

/** Resolves a category pack, throwing for categories that are not installed. */
export function getCategoryPack(id: CategoryId): CategoryPack {
  const pack: CategoryPack | undefined = PACKS[id];
  if (pack === undefined) {
    throw new Error(`Unknown category pack: ${String(id)}`);
  }
  return pack;
}

/** All installed packs in stable order. */
export function listCategoryPacks(): CategoryPack[] {
  return PACK_ORDER.map((id) => getCategoryPack(id));
}
