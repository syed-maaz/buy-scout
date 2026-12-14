export type Verdict = "inspect" | "ask" | "watch" | "reject";

export interface Candidate {
  id: string;
  title: string;
  subtitle: string;
  priceEur: number;
  distanceKm: number;
  frameSizeCm: number | null;
  condition: "new" | "used" | "unknown";
  brakes: "disc" | "rim" | "unknown";
  evidence: number;
  score: number;
  verdict: Verdict;
  source: "kleinanzeigen" | "manual" | "shop";
  reason: string;
  priceHistory: number[];
  questions: string[];
  photo: string;
  photos: string[];
  posted: string;
  sellerType: "private" | "shop";
  wheelSize: string;
  drive: string;
  listingUrl: string;
  city: string;
  description: string;
  marketLow: number;
  marketHigh: number;
}

const titles = [
  ["KTM Macina Sport", "Trekking · 28\" · Shimano Deore"],
  ["Cube Kathmandu Hybrid", "Trekking · 28\" · Bosch Performance"],
  ["Velo de Ville AEB", "City · 28\" · belt drive"],
  ["Canyon Commuter 7", "Urban · 27.5\" · Shimano Nexus"],
  ["Specialized Sirrus X", "Fitness · 28\" · hydraulic disc"],
  ["Giant Explore E+", "Trekking · 28\" · Yamaha motor"],
  ["Riese & Müller Nevo", "Comfort · 26\" · full suspension"],
  ["Bergamont Vitess", "City · 28\" · low step"],
  ["Stevens E-Triton", "Trekking · 28\" · Bosch CX"],
  ["Winora Sinus", "City · 28\" · hub gear"],
  ["Orbea Kemen", "SUV · 28\" · Shimano Steps"],
  ["Scott Sub Cross", "Fitness · 28\" · rim brake"],
];

const sources: Candidate["source"][] = ["kleinanzeigen", "manual", "shop"];
const photoIds = [1, 3, 4, 6, 7, 9, 10];
const wheels = ["28\"", "28\"", "27.5\"", "28\"", "26\"", "28\""];
const drives = ["Shimano Deore", "Bosch Performance", "Shimano Nexus", "Belt drive", "Yamaha PW", "Shimano Steps"];
const cities = ["Freiburg", "Mannheim", "Heidelberg", "Karlsruhe", "Wiesloch", "Sinsheim"];
const notes = [
  "Regularly serviced, new chain and brake pads last spring. Selling because I switched to a smaller frame.",
  "One owner, kept indoors. Battery health report available. Small paint chip on the top tube.",
  "Recently tuned at a local shop. Comes with mudguards, rack and the original charger.",
  "Light use on weekend rides. Cassette and chain replaced at 1,200 km. No accidents.",
];
const verdicts: Verdict[] = ["inspect", "inspect", "inspect", "ask", "watch", "reject"];

function seeded(index: number): number {
  return Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1;
}

export const candidates: Candidate[] = Array.from({ length: 120 }, (_, index) => {
  const title = titles[index % titles.length];
  const verdict = verdicts[index % verdicts.length];
  const score = verdict === "reject" ? 18 : Math.round((62 + seeded(index) * 38) * 10) / 10;
  const priceEur = 340 + Math.round(seeded(index + 1) * 440);
  const base = priceEur + Math.round(seeded(index + 2) * 80);
  return {
    id: `B-${String(index + 1).padStart(3, "0")}`,
    title: title[0],
    subtitle: title[1],
    priceEur,
    distanceKm: Math.round(seeded(index + 3) * 50),
    frameSizeCm: verdict === "inspect" ? [52, 53, 54][index % 3] : index % 7 === 0 ? null : 48 + (index % 5) * 2,
    condition: index % 9 === 0 ? "unknown" : index % 5 === 0 ? "new" : "used",
    brakes: index % 6 === 0 ? "unknown" : index % 2 === 0 ? "disc" : "rim",
    evidence: Math.round((0.4 + seeded(index + 4) * 0.6) * 100) / 100,
    score,
    verdict,
    source: sources[index % sources.length],
    reason:
      verdict === "inspect"
        ? "Passes hard gates; frame, brakes and condition are known."
        : verdict === "ask"
          ? "Frame size or brake type is missing; ask before deciding."
          : verdict === "watch"
            ? "Passes gates, but evidence is thin for this price."
            : "Frame size is outside the required range.",
    priceHistory: [base + 40, base + 25, base + 10, base, priceEur],
    questions: [
      "Can you send the frame number and a photo of the bottom bracket?",
      "When were the brake pads and chain last replaced?",
      "Is the battery health report available for this e-bike?",
    ],
    photo: `/images/bike-${photoIds[index % photoIds.length]}.jpg`,
    photos: [
      `/images/bike-${photoIds[index % photoIds.length]}.jpg`,
      `/images/bike-${photoIds[(index + 2) % photoIds.length]}.jpg`,
      `/images/bike-${photoIds[(index + 4) % photoIds.length]}.jpg`,
    ],
    posted: `${1 + (index % 14)} days ago`,
    sellerType: index % 3 === 0 ? "shop" : "private",
    wheelSize: wheels[index % wheels.length],
    drive: drives[index % drives.length],
    listingUrl: "https://www.kleinanzeigen.de/s-fahrraeder/k0c217",
    city: cities[index % cities.length],
    description: notes[index % notes.length],
    marketLow: Math.max(250, priceEur - 55 - Math.round(seeded(index + 5) * 45)),
    marketHigh: priceEur + 70 + Math.round(seeded(index + 6) * 90),
  };
});
