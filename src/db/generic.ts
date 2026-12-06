import type { Db } from "./index.js";
import type { BuyingBrief, CategoryId, GenericListing } from "../domain/categories/types.js";

export interface GenericListingRecord extends GenericListing {
  category: CategoryId;
}

function parseAttributes(json: string): GenericListing["attributes"] {
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return parsed as GenericListing["attributes"];
  } catch {
    return {};
  }
}

function mapRow(row: Record<string, unknown>): GenericListingRecord {
  return {
    category: String(row.category) as CategoryId,
    source: String(row.source),
    externalId: String(row.external_id),
    url: String(row.url),
    title: String(row.title),
    priceEur: row.price_eur === null || row.price_eur === undefined ? null : Number(row.price_eur),
    currency: "EUR",
    city: row.city === null ? null : String(row.city),
    zip: row.zip === null ? null : String(row.zip),
    distanceKm: row.distance_km === null || row.distance_km === undefined ? null : Number(row.distance_km),
    description: row.description === null ? null : String(row.description),
    attributes: parseAttributes(String(row.attributes_json)),
    firstSeenAt: String(row.first_seen_at),
    lastSeenAt: String(row.last_seen_at),
  };
}

export function upsertGenericListing(
  db: Db,
  category: CategoryId,
  listing: GenericListing,
): void {
  db.prepare(
    `INSERT INTO generic_listings
       (category, source, external_id, url, title, price_eur, currency, city, zip,
        distance_km, description, attributes_json, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(category, source, external_id) DO UPDATE SET
       url = excluded.url,
       title = excluded.title,
       price_eur = excluded.price_eur,
       city = excluded.city,
       zip = excluded.zip,
       distance_km = excluded.distance_km,
       description = excluded.description,
       attributes_json = excluded.attributes_json,
       last_seen_at = excluded.last_seen_at`,
  ).run(
    category,
    listing.source,
    listing.externalId,
    listing.url,
    listing.title,
    listing.priceEur,
    "EUR",
    listing.city,
    listing.zip,
    listing.distanceKm,
    listing.description,
    JSON.stringify(listing.attributes),
    listing.firstSeenAt,
    listing.lastSeenAt,
  );
}

export function listGenericListings(
  db: Db,
  category?: CategoryId,
  limit = 200,
): GenericListingRecord[] {
  const rows = category
    ? db
        .prepare(
          `SELECT * FROM generic_listings
            WHERE category = ?
            ORDER BY last_seen_at DESC, id DESC LIMIT ?`,
        )
        .all(category, limit)
    : db
        .prepare(
          `SELECT * FROM generic_listings
            ORDER BY last_seen_at DESC, id DESC LIMIT ?`,
        )
        .all(limit);
  return (rows as Array<Record<string, unknown>>).map(mapRow);
}

export function getGenericListing(
  db: Db,
  category: CategoryId,
  source: string,
  externalId: string,
): GenericListingRecord | null {
  const row = db
    .prepare(
      `SELECT * FROM generic_listings
        WHERE category = ? AND source = ? AND external_id = ?`,
    )
    .get(category, source, externalId) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : null;
}

export function saveGenericBrief(db: Db, brief: BuyingBrief): void {
  db.prepare(
    `INSERT INTO generic_briefs (category, brief_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(category) DO UPDATE SET
       brief_json = excluded.brief_json,
       updated_at = excluded.updated_at`,
  ).run(brief.category, JSON.stringify(brief), new Date().toISOString());
}

export function getGenericBrief(db: Db, category: CategoryId): BuyingBrief | null {
  const row = db
    .prepare(`SELECT brief_json FROM generic_briefs WHERE category = ?`)
    .get(category) as { brief_json: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.brief_json) as BuyingBrief;
  } catch {
    return null;
  }
}
