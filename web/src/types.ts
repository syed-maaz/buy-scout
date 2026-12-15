export type Verdict = "inspect" | "ask" | "watch" | "reject";
export type FitTone = "fit" | "unknown" | "nofit";
export type Action = "inspect" | "watch" | "skip";

export interface Fact {
  label: string;
  value: string;
}

export interface ScoreBar {
  label: string;
  value: number;
}

export interface Candidate {
  id: string;
  source: string;
  externalId: string;
  title: string;
  subtitle: string;
  priceEur: number | null;
  distanceKm: number | null;
  score: number;
  verdict: Verdict;
  evidence: number;
  reasons: string[];
  reason: string;
  photo: string | null;
  photos: string[];
  posted: string;
  sellerType: string;
  city: string;
  description: string;
  listingUrl: string;
  fitLabel: string;
  fitTone: FitTone;
  facts: Fact[];
  componentBars: ScoreBar[];
  questions: string[];
  marketLow: number;
  marketHigh: number;
  priceDelta?: number;
  action?: Action | null;
  isNew?: boolean;
}

export interface BriefSummary {
  category: string;
  purchaseMaxEur: number;
  budgetAllInEur: number;
  reserveEur: number;
  zip: string;
  radiusKm: number;
}

export interface ListingSummary {
  total: number;
  inspect: number;
  ask: number;
  watch: number;
  reject: number;
  newTotal: number;
  latestRunAt: string | null;
  skippedTotal: number;
}
