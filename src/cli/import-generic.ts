import "../core/env.js";
import { readFileSync } from "node:fs";
import { openDb } from "../db/index.js";
import { upsertGenericListing } from "../db/generic.js";
import { getCategoryPack } from "../domain/categories/registry.js";
import { candidatesForCategory } from "../domain/generic/service.js";
import type { CategoryId, GenericListing } from "../domain/categories/types.js";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function isListing(value: unknown): value is GenericListing {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.source === "string" && typeof item.externalId === "string" && typeof item.title === "string";
}

try {
  const category = arg("category") as CategoryId | undefined;
  const file = arg("file");
  if (!category || !file) throw new Error("--category and --file are required");
  getCategoryPack(category);

  const payload: unknown = JSON.parse(readFileSync(file, "utf8"));
  const items = Array.isArray(payload) ? payload : [payload];
  if (!items.every(isListing)) throw new Error("file must contain a GenericListing or an array of them");

  const db = openDb(arg("db") ?? process.env.DB_PATH ?? "./data/buy-scout.db");
  try {
    for (const listing of items) upsertGenericListing(db, category, listing);
    console.log(JSON.stringify({ imported: items.length, candidates: candidatesForCategory(db, category) }, null, 2));
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
