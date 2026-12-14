import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { candidates, type Candidate, type Verdict } from "./data";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const TABS: Array<Verdict | "all"> = ["all", "inspect", "ask", "watch", "reject"];
const VERDICT_LABEL: Record<Verdict, string> = {
  inspect: "Inspect",
  ask: "Ask",
  watch: "Watch",
  reject: "Reject",
};
const VERDICT_RANK: Record<Verdict, number> = { inspect: 0, ask: 1, watch: 2, reject: 3 };

type Fit = "fit" | "unknown" | "nofit";
type Decision = Verdict;

function fitOf(candidate: Candidate): Fit {
  if (candidate.frameSizeCm === null) return "unknown";
  return candidate.frameSizeCm >= 52 && candidate.frameSizeCm <= 54 ? "fit" : "nofit";
}

function fitLabel(candidate: Candidate): string {
  if (candidate.frameSizeCm === null) return "size ?";
  return `${candidate.frameSizeCm} cm ${fitOf(candidate) === "fit" ? "FIT" : "NO FIT"}`;
}

function VerdictStamp({ verdict }: { verdict: Verdict }) {
  return <span className={`stamp stamp-${verdict}`}>{VERDICT_LABEL[verdict]}</span>;
}

function Stepper({
  label,
  value,
  min,
  max,
  step,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="stepper-row">
      <span className="stepper-label">{label}</span>
      <div className="stepper">
        <button type="button" onClick={() => onChange(Math.max(min, value - step))} aria-label={`Decrease ${label}`}>−</button>
        <output aria-live="polite">{value.toLocaleString("de-DE")} {suffix}</output>
        <button type="button" onClick={() => onChange(Math.min(max, value + step))} aria-label={`Increase ${label}`}>+</button>
      </div>
    </div>
  );
}

function BriefRail({
  maxPrice,
  setMaxPrice,
  maxDistance,
  setMaxDistance,
  fitOnly,
  setFitOnly,
  minEvidence,
  setMinEvidence,
  count,
}: {
  maxPrice: number;
  setMaxPrice: (value: number) => void;
  maxDistance: number;
  setMaxDistance: (value: number) => void;
  fitOnly: boolean;
  setFitOnly: (value: boolean) => void;
  minEvidence: number;
  setMinEvidence: (value: number) => void;
  count: number;
}) {
  return (
    <aside className="brief" aria-label="Search brief">
      <div className="brief-intro">
        <p className="brief-kicker">Bicycle brief</p>
        <h1>Find a trekking bike near 69168.</h1>
        <p>Up to 800 €, within 50 km. Hard gates first, evidence second.</p>
        <a className="text-link" href="http://127.0.0.1:8124/onboarding" target="_blank" rel="noreferrer">Edit this brief</a>
      </div>

      <div className="brief-gates">
        <Stepper label="Maximum price" value={maxPrice} min={250} max={1000} step={25} suffix="€" onChange={setMaxPrice} />
        <Stepper label="Distance" value={maxDistance} min={5} max={50} step={5} suffix="km" onChange={setMaxDistance} />

        <fieldset className="brief-group">
          <legend>Fit window</legend>
          <div className="segmented">
            <button className={fitOnly ? "" : "active"} onClick={() => setFitOnly(false)} aria-pressed={!fitOnly}>Any</button>
            <button className={fitOnly ? "active" : ""} onClick={() => setFitOnly(true)} aria-pressed={fitOnly}>52–54 cm</button>
          </div>
        </fieldset>

        <fieldset className="brief-group">
          <legend>Evidence floor</legend>
          <div className="segmented">
            {[0, 0.6, 0.8].map((value) => (
              <button key={value} className={minEvidence === value ? "active" : ""} onClick={() => setMinEvidence(value)} aria-pressed={minEvidence === value}>
                {value === 0 ? "Any" : `${value * 100}%`}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="brief-foot">
        <strong>{count}</strong>
        <span>candidates pass these gates</span>
      </div>
    </aside>
  );
}

function Ticket({
  candidate,
  selected,
  compared,
  onSelect,
  onCompare,
}: {
  candidate: Candidate;
  selected: boolean;
  compared: boolean;
  onSelect: () => void;
  onCompare: () => void;
}) {
  const fit = fitOf(candidate);
  return (
    <article className={`ticket${selected ? " selected" : ""}`} style={{ height: 96 }}>
      <button className="ticket-open" onClick={onSelect} aria-label={`Open ${candidate.title}`}>
        <img className="ticket-photo" src={candidate.photo} alt="" loading="lazy" />
        <div className="ticket-copy">
          <div className="ticket-title">
            <h3>{candidate.title}</h3>
            <VerdictStamp verdict={candidate.verdict} />
          </div>
          <p className="ticket-subtitle">{candidate.subtitle}</p>
          <div className="ticket-facts">
            <span className={`fit-tag fit-${fit}`}>{fitLabel(candidate)}</span>
            <span>{candidate.distanceKm} km</span>
            <span className={`source source-${candidate.source}`}>{candidate.source}</span>
            <span className="evidence-mini">
              <i><b style={{ width: `${candidate.evidence * 100}%` }} /></i>
              {Math.round(candidate.evidence * 100)}%
            </span>
          </div>
        </div>
        <div className="ticket-price">
          <strong>{eur.format(candidate.priceEur)}</strong>
          <span>{candidate.posted}</span>
        </div>
      </button>
      <div className="ticket-side">
        <button className={`compare-button${compared ? " active" : ""}`} onClick={onCompare} aria-pressed={compared}>
          {compared ? "Comparing" : "Compare"}
        </button>
      </div>
    </article>
  );
}

function Queue({
  candidates: visible,
  counts,
  tab,
  setTab,
  selectedId,
  compare,
  onSelect,
  onCompare,
  query,
  setQuery,
  searchOpen,
  setSearchOpen,
  order,
  setOrder,
  onOpenFilters,
}: {
  candidates: Candidate[];
  counts: Record<Verdict | "all", number>;
  tab: Verdict | "all";
  setTab: (tab: Verdict | "all") => void;
  selectedId: string | null;
  compare: Set<string>;
  onSelect: (candidate: Candidate) => void;
  onCompare: (id: string) => void;
  query: string;
  setQuery: (query: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  order: "verdict" | "distance" | "price";
  setOrder: (order: "verdict" | "distance" | "price") => void;
  onOpenFilters: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: visible.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 96,
    overscan: 8,
  });

  return (
    <section className="queue" aria-label="Candidate queue">
      <div className="queue-head">
        <div>
          <h2>Queue <span>{visible.length}</span></h2>
          <p>Verdict first. Open a ticket to inspect.</p>
        </div>
        <div className="queue-tools">
          <button className="icon-button mobile-filter-button" onClick={onOpenFilters} aria-label="Open filters">Filters</button>
          <button className="icon-button" onClick={() => setSearchOpen(!searchOpen)} aria-label={searchOpen ? "Close search" : "Search candidates"}>
            {searchOpen ? "×" : "⌕"}
          </button>
          <label className="order-select">
            <span className="sr-only">Queue order</span>
            <select value={order} onChange={(event) => setOrder(event.target.value as typeof order)}>
              <option value="verdict">Verdict first</option>
              <option value="distance">Nearest</option>
              <option value="price">Cheapest</option>
            </select>
          </label>
        </div>
      </div>

      {searchOpen && (
        <div className="queue-search">
          <span aria-hidden="true">⌕</span>
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Make, model, city" />
          {query && <button onClick={() => setQuery("")} aria-label="Clear search">×</button>}
        </div>
      )}

      <div className="queue-tabs" role="tablist" aria-label="Verdict">
        {TABS.map((value) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "active" : ""}
            onClick={() => setTab(value)}
          >
            {value === "all" ? "All" : VERDICT_LABEL[value]}
            <span>{counts[value]}</span>
          </button>
        ))}
      </div>

      <div className="queue-scroll" ref={scrollRef}>
        {visible.length === 0 ? (
          <div className="queue-empty">
            <h3>No candidates pass these gates.</h3>
            <p>Widen the price or distance, or lower the evidence floor.</p>
          </div>
        ) : (
          <div className="queue-virtual" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const candidate = visible[virtualRow.index];
              return (
                <div
                  key={candidate.id}
                  className="ticket-slot"
                  style={{ transform: `translateY(${virtualRow.start}px)`, height: `${virtualRow.size}px` }}
                >
                  <Ticket
                    candidate={candidate}
                    selected={selectedId === candidate.id}
                    compared={compare.has(candidate.id)}
                    onSelect={() => onSelect(candidate)}
                    onCompare={() => onCompare(candidate.id)}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="queue-foot">
        <span>Only visible tickets are mounted.</span>
        <span>Compare up to 3.</span>
      </div>
    </section>
  );
}

function PriceBand({ candidate }: { candidate: Candidate }) {
  const span = Math.max(1, candidate.marketHigh - candidate.marketLow);
  const position = Math.min(100, Math.max(0, ((candidate.priceEur - candidate.marketLow) / span) * 100));
  const below = Math.round(((candidate.marketHigh - candidate.priceEur) / span) * 100);
  return (
    <div className="price-band">
      <div className="price-track" aria-hidden="true"><span className="price-marker" style={{ left: `${position}%` }} /></div>
      <div className="price-labels">
        <span>{eur.format(candidate.marketLow)}</span>
        <strong>This listing {eur.format(candidate.priceEur)}</strong>
        <span>{eur.format(candidate.marketHigh)}</span>
      </div>
      <p className="meta">About {below}% below the top of the comparable range.</p>
    </div>
  );
}

function Loupe({
  candidate,
  decision,
  compared,
  onCompare,
  onDecide,
}: {
  candidate: Candidate | null;
  decision: Decision | null;
  compared: boolean;
  onCompare: () => void;
  onDecide: (decision: Decision) => void;
}) {
  if (!candidate) {
    return (
      <aside className="loupe empty">
        <div className="empty-mark" aria-hidden="true">⌖</div>
        <h2>Open a ticket</h2>
        <p>Read the photo, the hard gates and the price position before deciding.</p>
      </aside>
    );
  }

  return (
    <aside className="loupe" aria-label="Candidate loupe">
      <PhotoLead candidate={candidate} />
      <div className="loupe-scroll">
        <div className="loupe-meta">
          <span>{candidate.id}</span>
          <span className={`source source-${candidate.source}`}>{candidate.source}</span>
        </div>
        <h2>{candidate.title}</h2>
        <p className="loupe-subtitle">{candidate.subtitle}</p>
        <p className="loupe-location">{candidate.city} · {candidate.posted} · {candidate.sellerType} seller</p>

        <div className="loupe-price">
          <strong>{eur.format(candidate.priceEur)}</strong>
          <span className="loupe-delta">↓ {eur.format(candidate.priceHistory[0] - candidate.priceEur)} since first seen</span>
        </div>
        <div className="loupe-readings">
          <VerdictStamp verdict={candidate.verdict} />
          <span>Score {candidate.score.toFixed(0)}</span>
          <span>{Math.round(candidate.evidence * 100)}% evidence</span>
          <button className={`compare-inline${compared ? " active" : ""}`} onClick={onCompare} aria-pressed={compared}>
            {compared ? "Comparing" : "Compare"}
          </button>
          {decision && <span className="decision-tag">Your action: {VERDICT_LABEL[decision]}</span>}
        </div>

        <section className="loupe-section">
          <h3>Listing facts</h3>
          <dl className="spec-grid">
            <div><dt>Frame</dt><dd>{candidate.frameSizeCm ? `${candidate.frameSizeCm} cm` : "Not stated"}</dd></div>
            <div><dt>Wheel</dt><dd>{candidate.wheelSize}</dd></div>
            <div><dt>Brakes</dt><dd>{candidate.brakes === "unknown" ? "Not stated" : candidate.brakes}</dd></div>
            <div><dt>Condition</dt><dd>{candidate.condition}</dd></div>
            <div><dt>Drive</dt><dd>{candidate.drive}</dd></div>
            <div><dt>Seller</dt><dd>{candidate.sellerType}</dd></div>
            <div><dt>Posted</dt><dd>{candidate.posted}</dd></div>
            <div><dt>Distance</dt><dd>{candidate.distanceKm} km</dd></div>
          </dl>
          <a className="text-link" href={candidate.listingUrl} target="_blank" rel="noreferrer">Open source listing</a>
        </section>

        <section className="loupe-section">
          <div className="section-title"><h3>Price position</h3><span className="meta">comparable listings</span></div>
          <PriceBand candidate={candidate} />
        </section>

        <section className="loupe-section">
          <h3>Why this verdict</h3>
          <p>{candidate.reason}</p>
          <div className="bars">
            <div><span>Fit</span><i><b style={{ width: "88%" }} /></i><small>88%</small></div>
            <div><span>Condition</span><i><b style={{ width: "76%" }} /></i><small>76%</small></div>
            <div><span>Price</span><i><b style={{ width: "64%" }} /></i><small>64%</small></div>
            <div><span>Evidence</span><i><b style={{ width: `${candidate.evidence * 100}%` }} /></i><small>{Math.round(candidate.evidence * 100)}%</small></div>
          </div>
        </section>

        <section className="loupe-section">
          <h3>Seller notes</h3>
          <p className="seller-note">{candidate.description}</p>
        </section>

        <section className="loupe-section">
          <h3>Ask the seller</h3>
          <ul className="questions">
            {candidate.questions.slice(0, 2).map((question) => <li key={question}>{question}</li>)}
          </ul>
        </section>
      </div>

      <div className="loupe-actions">
        {(["inspect", "ask", "watch", "reject"] as const).map((value) => (
          <button key={value} className={decision === value ? "button primary" : "button quiet"} onClick={() => onDecide(value)}>
            {VERDICT_LABEL[value]}
          </button>
        ))}
      </div>
    </aside>
  );
}

function PhotoLead({ candidate }: { candidate: Candidate }) {
  const [activePhoto, setActivePhoto] = useState(candidate.photo);
  const [lightbox, setLightbox] = useState(false);
  useEffect(() => setActivePhoto(candidate.photo), [candidate.id, candidate.photo]);
  useEffect(() => {
    if (!lightbox) return;
    function close(event: KeyboardEvent): void {
      if (event.key === "Escape") setLightbox(false);
    }
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [lightbox]);
  const activeIndex = Math.max(0, candidate.photos.indexOf(activePhoto));
  return (
    <div className="photo-lead">
      <button className="hero-button" onClick={() => setLightbox(true)} aria-label="Open larger listing photo">
        <img className="hero-photo" src={activePhoto} alt={`${candidate.title} listing`} />
        <span className="hero-count">Photo {activeIndex + 1} of {candidate.photos.length} · View larger</span>
      </button>
      <div className="photo-thumbs" aria-label="Listing photos">
        {candidate.photos.map((photo, index) => (
          <button
            key={photo + index}
            className={activePhoto === photo ? "photo-thumb active" : "photo-thumb"}
            onClick={() => setActivePhoto(photo)}
            aria-label={`Show photo ${index + 1}`}
            aria-pressed={activePhoto === photo}
          >
            <img src={photo} alt="" loading="lazy" />
            <span className="thumb-num">{index + 1}</span>
          </button>
        ))}
      </div>
      {lightbox && (
        <div className="photo-lightbox" role="dialog" aria-modal="true" aria-label="Listing photo" onClick={() => setLightbox(false)}>
          <img src={activePhoto} alt={`${candidate.title} listing, photo ${activeIndex + 1}`} onClick={(event) => event.stopPropagation()} />
          <button className="button quiet" onClick={() => setLightbox(false)}>Close photo</button>
        </div>
      )}
    </div>
  );
}

function CompareDrawer({ selected, onRemove, onClear }: { selected: Candidate[]; onRemove: (id: string) => void; onClear: () => void }) {
  if (selected.length === 0) return null;
  return (
    <aside className="compare-drawer" aria-label="Compare candidates">
      <div className="compare-head">
        <h2>Compare <span>{selected.length} of 3</span></h2>
        <button className="text-link" onClick={onClear}>Clear</button>
      </div>
      <div className="compare-cards">
        {selected.map((candidate) => (
          <div className="compare-card" key={candidate.id}>
            <img src={candidate.photo} alt="" />
            <div>
              <strong>{candidate.title}</strong>
              <span>{eur.format(candidate.priceEur)} · {fitLabel(candidate)} · {Math.round(candidate.evidence * 100)}% evidence</span>
            </div>
            <button onClick={() => onRemove(candidate.id)} aria-label={`Remove ${candidate.title}`}>×</button>
          </div>
        ))}
      </div>
      <button className="button dark" disabled={selected.length < 2}>Open comparison</button>
    </aside>
  );
}

export default function App() {
  const [maxPrice, setMaxPrice] = useState(800);
  const [maxDistance, setMaxDistance] = useState(50);
  const [fitOnly, setFitOnly] = useState(false);
  const [minEvidence, setMinEvidence] = useState(0);
  const [tab, setTab] = useState<Verdict | "all">("all");
  const [order, setOrder] = useState<"verdict" | "distance" | "price">("verdict");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const best = [...candidates].sort((a, b) => VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] || b.score - a.score)[0];
    return best?.id ?? null;
  });
  const [compare, setCompare] = useState<Set<string>>(new Set());
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loupeOpen, setLoupeOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        setLoupeOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const base = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (candidate.priceEur > maxPrice) return false;
      if (candidate.distanceKm > maxDistance) return false;
      if (fitOnly && fitOf(candidate) !== "fit") return false;
      if (candidate.evidence < minEvidence) return false;
      if (needle && !`${candidate.title} ${candidate.subtitle} ${candidate.city} ${candidate.source}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [maxPrice, maxDistance, fitOnly, minEvidence, query]);

  const counts = useMemo(() => {
    const result: Record<Verdict | "all", number> = { all: base.length, inspect: 0, ask: 0, watch: 0, reject: 0 };
    for (const candidate of base) result[candidate.verdict] += 1;
    return result;
  }, [base]);

  const visible = useMemo(() => {
    const result = tab === "all" ? base : base.filter((candidate) => candidate.verdict === tab);
    return [...result].sort((a, b) => {
      if (order === "distance") return a.distanceKm - b.distanceKm;
      if (order === "price") return a.priceEur - b.priceEur;
      return VERDICT_RANK[a.verdict] - VERDICT_RANK[b.verdict] || b.score - a.score;
    });
  }, [base, tab, order]);

  const selected = candidates.find((candidate) => candidate.id === selectedId) ?? null;
  const compareItems = candidates.filter((candidate) => compare.has(candidate.id)).slice(0, 3);

  function toggleCompare(id: string): void {
    setCompare((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < 3) next.add(id);
      return next;
    });
  }

  function select(candidate: Candidate): void {
    setSelectedId(candidate.id);
    if (window.matchMedia("(max-width: 1180px)").matches) setLoupeOpen(true);
  }

  return (
    <div className={`app${compareItems.length ? " has-compare" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">b</span>
          <div><strong>buy-scout</strong><span>Buying ledger</span></div>
        </div>
        <div className="brief-chip">
          <span className="status-dot" />
          <span>Bicycle</span><span>69168</span><span>50 km</span>
          <button aria-label="Change search brief">⌄</button>
        </div>
        <div className="top-actions">
          <span className="run-status"><i /> Last fetch 2h ago</span>
          <button className="button quiet">Fetch now</button>
          <a className="button primary" href="http://127.0.0.1:8124/onboarding" target="_blank" rel="noreferrer">New search</a>
        </div>
      </header>

      <main className="workspace">
        <BriefRail
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          maxDistance={maxDistance}
          setMaxDistance={setMaxDistance}
          fitOnly={fitOnly}
          setFitOnly={setFitOnly}
          minEvidence={minEvidence}
          setMinEvidence={setMinEvidence}
          count={base.length}
        />
        <Queue
          candidates={visible}
          counts={counts}
          tab={tab}
          setTab={setTab}
          selectedId={selectedId}
          compare={compare}
          onSelect={select}
          onCompare={toggleCompare}
          query={query}
          setQuery={setQuery}
          searchOpen={searchOpen}
          setSearchOpen={setSearchOpen}
          order={order}
          setOrder={setOrder}
          onOpenFilters={() => setFiltersOpen(true)}
        />
        <Loupe
          candidate={selected}
          decision={selectedId ? decisions[selectedId] ?? null : null}
          compared={selected ? compare.has(selected.id) : false}
          onCompare={() => selected && toggleCompare(selected.id)}
          onDecide={(decision) => selectedId && setDecisions((current) => ({ ...current, [selectedId]: decision }))}
        />
      </main>

      {filtersOpen && (
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="sheet-head">
            <strong>Filters</strong>
            <button className="button quiet" onClick={() => setFiltersOpen(false)}>Close</button>
          </div>
          <BriefRail
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            maxDistance={maxDistance}
            setMaxDistance={setMaxDistance}
            fitOnly={fitOnly}
            setFitOnly={setFitOnly}
            minEvidence={minEvidence}
            setMinEvidence={setMinEvidence}
            count={base.length}
          />
        </div>
      )}

      {loupeOpen && (
        <div className="sheet loupe-sheet" role="dialog" aria-modal="true" aria-label="Candidate details">
          <div className="sheet-head">
            <strong>Candidate</strong>
            <button className="button quiet" onClick={() => setLoupeOpen(false)}>Close</button>
          </div>
          <Loupe
            candidate={selected}
            decision={selectedId ? decisions[selectedId] ?? null : null}
            compared={selected ? compare.has(selected.id) : false}
            onCompare={() => selected && toggleCompare(selected.id)}
            onDecide={(decision) => selectedId && setDecisions((current) => ({ ...current, [selectedId]: decision }))}
          />
        </div>
      )}

      <CompareDrawer selected={compareItems} onRemove={toggleCompare} onClear={() => setCompare(new Set())} />

      <div className="prototype-note">Prototype with sample data. Same API contract as the local app.</div>
    </div>
  );
}
