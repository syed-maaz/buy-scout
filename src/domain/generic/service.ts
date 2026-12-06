import type { Db } from "../../db/index.js";
import { getGenericBrief, listGenericListings } from "../../db/generic.js";
import { getCategoryPack } from "../categories/registry.js";
import type { CategoryId, GenericEvaluation, GenericListing } from "../categories/types.js";

export interface GenericCandidate {
  listing: GenericListing;
  evaluation: GenericEvaluation;
}

export function briefForCategory(db: Db, category: CategoryId) {
  return getGenericBrief(db, category) ?? getCategoryPack(category).defaultBrief();
}

export function candidatesForCategory(db: Db, category: CategoryId): GenericCandidate[] {
  const brief = briefForCategory(db, category);
  const pack = getCategoryPack(category);
  return listGenericListings(db, category)
    .map((listing) => ({
      listing,
      evaluation: pack.evaluate(brief, listing),
    }))
    .sort((a, b) => b.evaluation.score - a.evaluation.score);
}
