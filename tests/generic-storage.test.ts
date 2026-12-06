import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db/index.js";
import { getGenericBrief, getGenericListing, listGenericListings, saveGenericBrief, upsertGenericListing } from "../src/db/generic.js";
import { buildManualGenericListing } from "../src/domain/generic/manual.js";
import { bicycleFixture } from "../src/domain/bicycle/manual.js";
import { buildOnboardingBrief } from "../src/onboarding/build.js";
import { candidatesForCategory } from "../src/domain/generic/service.js";

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), "buy-scout-generic-"));
  return { db: openDb(join(dir, "test.db")), dir };
}

test("generic listings persist per category", () => {
  const { db, dir } = tempDb();
  try {
    const bike = bicycleFixture({ externalId: "bike-1" });
    upsertGenericListing(db, "bicycle", bike);
    assert.equal(getGenericListing(db, "bicycle", "manual", "bike-1")?.title, bike.title);
    assert.equal(getGenericListing(db, "car", "manual", "bike-1"), null);
    assert.equal(listGenericListings(db, "bicycle").length, 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("generic briefs persist and drive candidate evaluation", () => {
  const { db, dir } = tempDb();
  try {
    const brief = buildOnboardingBrief({
      category: "bicycle",
      zip: "69168",
      radiusKm: 50,
      purchaseMaxEur: 800,
      reserveEur: 150,
      hard: { type: "trekking", frameSizeCm: 54, wheelSizeInch: 28, brakes: "disc", condition: "used" },
      sources: ["manual"],
    });
    saveGenericBrief(db, brief);
    assert.equal(getGenericBrief(db, "bicycle")?.location.zip, "69168");
    upsertGenericListing(db, "bicycle", bicycleFixture());
    const candidates = candidatesForCategory(db, "bicycle");
    assert.equal(candidates.length, 1);
    assert.equal(candidates[0].evaluation.verdict, "inspect");
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("manual generic builder keeps unknown attributes and has stable identity", () => {
  const listing = buildManualGenericListing({
    category: "bicycle",
    title: "Cargo bike",
    priceEur: 700,
    attributes: { type: "cargo", frameSizeCm: 56, custom: "kept" },
  });
  assert.equal(listing.attributes.custom, "kept");
  assert.match(listing.externalId, /^manual-/);
  assert.equal(listing.priceEur, 700);
});
