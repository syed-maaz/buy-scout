import type { Action, BriefSummary, Candidate, Fact, ListingSummary, ScoreBar, Verdict } from "./types";

interface ApiListing {
  source: string;
  externalId: string;
  url: string;
  title: string;
  priceEur: number | null;
  currency: string;
  make?: string | null;
  model?: string | null;
  variant?: string | null;
  firstRegistration?: string | null;
  mileageKm?: number | null;
  fuel?: string | null;
  transmission?: string | null;
  bodyType?: string | null;
  seats?: number | null;
  doors?: number | null;
  hasIsofix?: boolean | null;
  sellerType?: string | null;
  city?: string | null;
  zip?: string | null;
  distanceKm?: number | null;
  priceMedianEur?: number | null;
  damaged?: boolean | null;
  commercialOnly?: boolean | null;
  description?: string | null;
  imageUrl?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  delistedAt?: string | null;
}

interface ApiEvaluation {
  verdict: Verdict;
  hardPass: boolean;
  hardFailures: string[];
  unknowns: string[];
  score: number;
  confidence: number;
  reasons: string[];
  components: Record<string, number>;
}

interface ApiItem {
  listing: ApiListing;
  evaluation: ApiEvaluation;
  action?: { action: Action } | null;
  isNew?: boolean;
}

interface ApiListings {
  items: ApiItem[];
  summary: ListingSummary;
  criteriaVersion?: number;
}

interface ApiCriteria {
  brief: {
    category: string;
    budgetAllInEur: number;
    purchaseMaxEur: number;
    reserveEur: number;
    location: { zip: string; radiusKm: number };
    hard: Record<string, unknown>;
  };
}

const COMPONENT_LABELS: Record<string, string> = {
  family: "Family",
  deal: "Price",
  age: "Age",
  mileage: "Mileage",
  distance: "Distance",
  evidence: "Evidence",
  preference: "Preference",
};

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function euros(value: number): string {
  return `${value.toLocaleString("de-DE")} €`;
}

export function relativeDateLabel(value: string | null | undefined): string {
  if (!value) return "unknown date";
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "unknown date";
  const days = Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
  if (days === 0) return "today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

function firstRegistration(value: string | null | undefined): string {
  if (!value) return "year unknown";
  return value.slice(0, 7);
}

function sumValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "Not stated";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function factsFor(listing: ApiListing): Fact[] {
  return [
    { label: "First registered", value: firstRegistration(listing.firstRegistration) },
    { label: "Mileage", value: listing.mileageKm !== null && listing.mileageKm !== undefined ? `${listing.mileageKm.toLocaleString("de-DE")} km` : "Not stated" },
    { label: "Fuel", value: sumValue(listing.fuel) },
    { label: "Transmission", value: sumValue(listing.transmission) },
    { label: "Body", value: sumValue(listing.bodyType) },
    { label: "Seats", value: sumValue(listing.seats) },
    { label: "Doors", value: sumValue(listing.doors) },
    { label: "ISOFIX", value: sumValue(listing.hasIsofix) },
    { label: "Seller", value: sumValue(listing.sellerType) },
    { label: "City", value: sumValue(listing.city) },
  ];
}

function barsFor(evaluation: ApiEvaluation): ScoreBar[] {
  const bars = Object.entries(evaluation.components ?? {})
    .filter(([, value]) => typeof value === "number" && Number.isFinite(value))
    .map(([key, value]) => ({ label: COMPONENT_LABELS[key] ?? key, value: Math.max(0, Math.min(1, value)) }));
  return bars.sort((a, b) => b.value - a.value).slice(0, 5);
}

function questionsFor(evaluation: ApiEvaluation): string[] {
  const questions = [
    "Can you send the service history and a photo of the registration document?",
    "Has the vehicle been in any accidents, and is that visible in the documents?",
  ];
  for (const unknown of evaluation.unknowns.slice(0, 2)) {
    questions.unshift(`Can you confirm the ${unknown.replace(/([A-Z])/g, " $1").toLowerCase()}?`);
  }
  return questions.slice(0, 3);
}

function mapCandidate(item: ApiItem): Candidate {
  const { listing, evaluation, action, isNew } = item;
  const price = numberOrNull(listing.priceEur);
  const median = numberOrNull(listing.priceMedianEur);
  const marketLow = median ? Math.round(median * 0.85) : price ? Math.round(price * 0.85) : 0;
  const marketHigh = median ? Math.round(median * 1.1) : price ? Math.round(price * 1.15) : 0;
  const photo = listing.imageUrl ?? null;
  const subtitle = [
    listing.firstRegistration?.slice(0, 4),
    listing.mileageKm !== null && listing.mileageKm !== undefined ? `${listing.mileageKm.toLocaleString("de-DE")} km` : null,
    listing.fuel,
    listing.transmission,
  ].filter(Boolean).join(" · ");

  return {
    id: `${listing.source}:${listing.externalId}`,
    source: listing.source,
    externalId: listing.externalId,
    title: listing.title,
    subtitle,
    priceEur: price,
    distanceKm: numberOrNull(listing.distanceKm),
    score: evaluation.score,
    verdict: evaluation.verdict,
    evidence: Math.max(0, Math.min(1, evaluation.confidence ?? 0)),
    reasons: evaluation.reasons,
    reason: evaluation.reasons.slice(0, 3).join(" · ") || "No rule explanation was returned.",
    photo,
    photos: photo ? [photo] : [],
    posted: relativeDateLabel(listing.firstSeenAt),
    sellerType: listing.sellerType ?? "unknown",
    city: listing.city ?? "Unknown city",
    description: (() => {
      const text = listing.description ?? "No seller description was provided.";
      return text.length > 900 ? `${text.slice(0, 900)}…` : text;
    })(),
    listingUrl: listing.url,
    fitLabel: `${listing.seats ?? "?"} seats${listing.hasIsofix ? " · ISOFIX" : ""}`,
    fitTone: evaluation.hardPass ? (evaluation.unknowns.length > 0 ? "unknown" : "fit") : "nofit",
    facts: factsFor(listing),
    componentBars: barsFor(evaluation),
    questions: questionsFor(evaluation),
    marketLow,
    marketHigh,
    action: action?.action ?? null,
    isNew,
  };
}

export async function loadCandidates(signal?: AbortSignal): Promise<{
  candidates: Candidate[];
  summary: ListingSummary;
  brief: BriefSummary;
}> {
  const [listingResponse, criteriaResponse] = await Promise.all([
    fetch("/api/listings", { signal, headers: { accept: "application/json" } }),
    fetch("/api/criteria", { signal, headers: { accept: "application/json" } }),
  ]);
  if (!listingResponse.ok) throw new Error(`Listings API returned HTTP ${listingResponse.status}`);
  if (!criteriaResponse.ok) throw new Error(`Criteria API returned HTTP ${criteriaResponse.status}`);
  const listingData = (await listingResponse.json()) as ApiListings;
  const criteriaData = (await criteriaResponse.json()) as ApiCriteria;
  const brief = criteriaData.brief;
  return {
    candidates: listingData.items.map(mapCandidate),
    summary: listingData.summary,
    brief: {
      category: brief.category,
      purchaseMaxEur: brief.purchaseMaxEur,
      budgetAllInEur: brief.budgetAllInEur,
      reserveEur: brief.reserveEur,
      zip: brief.location.zip,
      radiusKm: brief.location.radiusKm,
    },
  };
}

export async function recordAction(candidate: Candidate, decision: "inspect" | "ask" | "watch" | "reject"): Promise<void> {
  const action: Action = decision === "ask" ? "inspect" : decision === "reject" ? "skip" : decision;
  const response = await fetch("/api/action", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      source: candidate.source,
      externalId: candidate.externalId,
      action,
      note: decision === "ask" ? "Ask seller before deciding" : null,
    }),
  });
  if (!response.ok) throw new Error(`Action API returned HTTP ${response.status}`);
}

export function priceLabel(candidate: Candidate): string {
  return candidate.priceEur === null ? "—" : euros(candidate.priceEur);
}

export function distanceLabel(candidate: Candidate): string {
  return candidate.distanceKm === null ? "—" : `${candidate.distanceKm} km`;
}
