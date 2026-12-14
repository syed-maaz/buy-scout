import { useEffect, useMemo, useRef, useState } from "react";
import { flexRender, type SortingState } from "@tanstack/react-table";
import {
  getCoreRowModel,
  getSortedRowModel,
  useLegacyTable,
  type LegacyColumnDef,
} from "@tanstack/react-table/legacy";
import { useVirtualizer } from "@tanstack/react-virtual";
import { candidates, type Candidate, type Verdict } from "./data";

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

const VERDICT_LABEL: Record<Verdict, string> = {
  inspect: "Inspect",
  ask: "Ask",
  watch: "Watch",
  reject: "Reject",
};

function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return <span className={`verdict verdict-${verdict}`}>{VERDICT_LABEL[verdict]}</span>;
}

function Score({ score, verdict }: { score: number; verdict: Verdict }) {
  return (
    <div className="score-cell">
      <strong>{verdict === "reject" ? "—" : score.toFixed(1)}</strong>
      <span className="score-bar"><i style={{ width: `${verdict === "reject" ? 0 : score}%` }} /></span>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  const width = 220;
  const height = 54;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - ((value - min) / span) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Asking price across five observations">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function FilterRail({
  query,
  setQuery,
  verdict,
  setVerdict,
  maxPrice,
  setMaxPrice,
  maxDistance,
  setMaxDistance,
  minEvidence,
  setMinEvidence,
  count,
}: {
  query: string;
  setQuery: (value: string) => void;
  verdict: Verdict | "all";
  setVerdict: (value: Verdict | "all") => void;
  maxPrice: number;
  setMaxPrice: (value: number) => void;
  maxDistance: number;
  setMaxDistance: (value: number) => void;
  minEvidence: number;
  setMinEvidence: (value: number) => void;
  count: number;
}) {
  return (
    <aside className="rail" aria-label="Filters">
      <div className="rail-intro">
        <p className="label">Bicycle search</p>
        <h1>Find a trekking bike<br />near 69168.</h1>
        <p className="muted">Up to 800 €, within 50 km. Hard gates first, evidence second.</p>
        <a className="text-link" href="http://127.0.0.1:8124/onboarding" target="_blank" rel="noreferrer">Edit this brief</a>
      </div>

      <label className="search">
        <span className="sr-only">Search candidates</span>
        <span aria-hidden="true" className="search-icon">⌕</span>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Make, model, city" />
        {query && <button onClick={() => setQuery("")} aria-label="Clear search">×</button>}
      </label>

      <fieldset className="filter-group">
        <legend>Verdict</legend>
        <div className="segmented">
          {(["all", "inspect", "ask", "watch", "reject"] as const).map((value) => (
            <button
              key={value}
              className={verdict === value ? "active" : ""}
              onClick={() => setVerdict(value)}
              aria-pressed={verdict === value}
            >
              {value === "all" ? "All" : VERDICT_LABEL[value]}
            </button>
          ))}
        </div>
      </fieldset>

      <label className="filter-group range">
        <span>Maximum price <b>{eur.format(maxPrice)}</b></span>
        <input type="range" min="250" max="1000" step="25" value={maxPrice} onChange={(event) => setMaxPrice(Number(event.target.value))} />
      </label>

      <label className="filter-group range">
        <span>Maximum distance <b>{maxDistance} km</b></span>
        <input type="range" min="5" max="50" step="5" value={maxDistance} onChange={(event) => setMaxDistance(Number(event.target.value))} />
      </label>

      <label className="filter-group range">
        <span>Minimum evidence <b>{Math.round(minEvidence * 100)}%</b></span>
        <input type="range" min="0" max="1" step="0.05" value={minEvidence} onChange={(event) => setMinEvidence(Number(event.target.value))} />
      </label>

      <div className="rail-foot">
        <span className="count">{count}</span>
        <span>candidates pass these filters</span>
      </div>
    </aside>
  );
}

function CandidateTable({
  data,
  selectedId,
  onSelect,
  compare,
  toggleCompare,
  onOpenFilters,
}: {
  data: Candidate[];
  selectedId: string | null;
  onSelect: (candidate: Candidate) => void;
  compare: Set<string>;
  toggleCompare: (id: string) => void;
  onOpenFilters: () => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "score", desc: true }]);
  const columns = useMemo<LegacyColumnDef<Candidate>[]>(() => [
    {
      id: "compare",
      header: "",
      size: 36,
      cell: ({ row }) => (
        <input
          type="checkbox"
          aria-label={`Compare ${row.original.title}`}
          checked={compare.has(row.original.id)}
          onChange={() => toggleCompare(row.original.id)}
          onClick={(event) => event.stopPropagation()}
        />
      ),
    },
    {
      id: "score",
      accessorKey: "score",
      header: "Score",
      size: 78,
      cell: ({ row }) => <Score score={row.original.score} verdict={row.original.verdict} />,
    },
    {
      id: "verdict",
      accessorKey: "verdict",
      header: "Verdict",
      size: 86,
      cell: ({ row }) => <VerdictBadge verdict={row.original.verdict} />,
    },
    {
      id: "item",
      accessorKey: "title",
      header: "Candidate",
      size: 240,
      cell: ({ row }) => (
        <div className="item-cell">
          <strong>{row.original.title}</strong>
          <span>{row.original.subtitle}</span>
        </div>
      ),
    },
    {
      id: "price",
      accessorKey: "priceEur",
      header: "Price",
      size: 76,
      cell: ({ row }) => <span className="num">{eur.format(row.original.priceEur)}</span>,
    },
    {
      id: "distance",
      accessorKey: "distanceKm",
      header: "Distance",
      size: 70,
      cell: ({ row }) => `${row.original.distanceKm} km`,
    },
    {
      id: "fit",
      accessorKey: "frameSizeCm",
      header: "Fit",
      size: 110,
      cell: ({ row }) => (
        <div className="fit-cell">
          <span>{row.original.frameSizeCm ? `${row.original.frameSizeCm} cm` : "size ?"}</span>
          <small>{row.original.brakes === "unknown" ? "brakes ?" : `${row.original.brakes} · ${row.original.condition}`}</small>
        </div>
      ),
    },
    {
      id: "evidence",
      accessorKey: "evidence",
      header: "Evidence",
      size: 78,
      cell: ({ row }) => <span className={row.original.evidence >= 0.75 ? "evidence good" : "evidence"}>{Math.round(row.original.evidence * 100)}%</span>,
    },
    {
      id: "source",
      accessorKey: "source",
      header: "Source",
      size: 92,
      cell: ({ row }) => <span className="source">{row.original.source}</span>,
    },
  ], [compare, toggleCompare]);

  const table = useLegacyTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const rows = table.getRowModel().rows;
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 58,
    overscan: 10,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const template = "36px 78px 86px minmax(220px,1fr) 76px 70px 110px 78px 92px";

  return (
    <section className="candidate-panel" aria-label="Candidates">
      <div className="panel-head">
        <div>
          <h2>Candidates <span>{rows.length}</span></h2>
          <p>Sorted by score. Select a row to inspect it.</p>
        </div>
        <div className="panel-actions">
          <button className="button quiet mobile-filter-button" onClick={onOpenFilters}>Filters</button>
          <button className="button quiet" onClick={() => setSorting([{ id: "evidence", desc: true }])}>Evidence first</button>
          <button className="button quiet" onClick={() => setSorting([{ id: "priceEur", desc: false }])}>Lowest price</button>
        </div>
      </div>

      <div className="table-header" style={{ gridTemplateColumns: template }} role="row">
        {table.getHeaderGroups()[0]?.headers.map((header) => (
          <button
            key={header.id}
            className={`th ${header.column.getIsSorted() ? "sorted" : ""}`}
            onClick={header.column.getToggleSortingHandler()}
            style={{ textAlign: header.id === "item" ? "left" : undefined }}
          >
            {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
            {header.column.getIsSorted() ? <span aria-hidden="true">{header.column.getIsSorted() === "desc" ? "↓" : "↑"}</span> : null}
          </button>
        ))}
      </div>

      <div className="table-scroll" ref={scrollRef} role="rowgroup">
        <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
          {virtualRows.map((virtualRow) => {
            const row = rows[virtualRow.index];
            const candidate = row.original;
            return (
              <div
                key={row.id}
                role="row"
                tabIndex={0}
                aria-selected={selectedId === candidate.id}
                className={`candidate-row ${selectedId === candidate.id ? "selected" : ""}`}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(candidate);
                  }
                }}
                style={{ gridTemplateColumns: template, transform: `translateY(${virtualRow.start}px)`, height: `${virtualRow.size}px` }}
                onClick={() => onSelect(candidate)}
              >
                {row.getVisibleCells().map((cell) => (
                  <div key={cell.id} role="cell" className={`td td-${cell.column.id}`}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <div className="table-foot">
        <span>Only visible rows are mounted.</span>
        <span>Check two or more to compare.</span>
      </div>
    </section>
  );
}

function Inspector({ candidate }: { candidate: Candidate | null }) {
  if (!candidate) {
    return (
      <aside className="inspector empty">
        <div className="empty-mark" aria-hidden="true">⌖</div>
        <h2>Select a candidate</h2>
        <p>Read the rule evidence, price signal and seller questions without leaving the shortlist.</p>
      </aside>
    );
  }
  const delta = candidate.priceHistory[0] - candidate.priceEur;
  return (
    <aside className="inspector" aria-label="Candidate inspector">
      <div className="specimen-head">
        <div className="specimen-meta">
          <span>{candidate.id}</span>
          <span>{candidate.source}</span>
        </div>
        <h2>{candidate.title}</h2>
        <p>{candidate.subtitle}</p>
        <div className="specimen-price">
          <strong>{eur.format(candidate.priceEur)}</strong>
          {delta > 0 && <span className="price-drop">↓ {eur.format(delta)} since first seen</span>}
        </div>
        <div className="specimen-badges">
          <VerdictBadge verdict={candidate.verdict} />
          <span className="chip">Score {candidate.verdict === "reject" ? "—" : candidate.score.toFixed(1)}</span>
          <span className="chip">{Math.round(candidate.evidence * 100)}% evidence</span>
        </div>
      </div>

      <section className="inspector-section">
        <h3>Why this verdict</h3>
        <p>{candidate.reason}</p>
        <div className="bars">
          <div><span>Fit</span><i><b style={{ width: "88%" }} /></i><small>88%</small></div>
          <div><span>Condition</span><i><b style={{ width: "76%" }} /></i><small>76%</small></div>
          <div><span>Price</span><i><b style={{ width: "64%" }} /></i><small>64%</small></div>
          <div><span>Evidence</span><i><b style={{ width: `${candidate.evidence * 100}%` }} /></i><small>{Math.round(candidate.evidence * 100)}%</small></div>
        </div>
      </section>

      <section className="inspector-section">
        <div className="section-title"><h3>Price signal</h3><span className="meta">5 observations</span></div>
        <Sparkline values={candidate.priceHistory} />
        <p className="meta">The asking price has moved {delta > 0 ? `down ${eur.format(delta)}` : "little"} since the first observation.</p>
      </section>

      <section className="inspector-section">
        <h3>Ask the seller</h3>
        <ul className="questions">
          {candidate.questions.slice(0, 2).map((question) => <li key={question}>{question}</li>)}
        </ul>
      </section>

      <div className="inspector-actions">
        <button className="button primary">Open full brief</button>
        <button className="button quiet">Draft message</button>
      </div>
    </aside>
  );
}

function CompareTray({ selected, onClear, onRemove }: { selected: Candidate[]; onClear: () => void; onRemove: (id: string) => void }) {
  if (selected.length === 0) return null;
  return (
    <div className="compare-tray" role="region" aria-label="Compare candidates">
      <div className="compare-title"><strong>Compare</strong><span>{selected.length} of 4</span></div>
      <div className="compare-items">
        {selected.map((candidate) => (
          <span key={candidate.id} className="compare-chip">
            {candidate.title}
            <button onClick={() => onRemove(candidate.id)} aria-label={`Remove ${candidate.title} from comparison`}>×</button>
          </span>
        ))}
      </div>
      <button className="button dark" disabled={selected.length < 2}>Compare {selected.length >= 2 ? selected.length : ""}</button>
      <button className="button quiet" onClick={onClear}>Clear</button>
    </div>
  );
}

export default function App() {
  const [query, setQuery] = useState("");
  const [verdict, setVerdict] = useState<Verdict | "all">("all");
  const [maxPrice, setMaxPrice] = useState(1000);
  const [maxDistance, setMaxDistance] = useState(50);
  const [minEvidence, setMinEvidence] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const best = [...candidates].sort((a, b) => b.score - a.score)[0];
    return best?.id ?? null;
  });
  const [compare, setCompare] = useState<Set<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        setFiltersOpen(false);
        setInspectorOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return candidates.filter((candidate) => {
      if (verdict !== "all" && candidate.verdict !== verdict) return false;
      if (candidate.priceEur > maxPrice) return false;
      if (candidate.distanceKm > maxDistance) return false;
      if (candidate.evidence < minEvidence) return false;
      if (needle && !`${candidate.title} ${candidate.subtitle} ${candidate.source}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [query, verdict, maxPrice, maxDistance, minEvidence]);

  const selected = candidates.find((candidate) => candidate.id === selectedId) ?? null;
  const compareItems = candidates.filter((candidate) => compare.has(candidate.id)).slice(0, 4);

  function toggleCompare(id: string): void {
    setCompare((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else if (next.size < 4) next.add(id);
      return next;
    });
  }

  return (
    <div className={`app${compareItems.length > 0 ? " has-compare" : ""}`}>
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
        <FilterRail
          query={query}
          setQuery={setQuery}
          verdict={verdict}
          setVerdict={setVerdict}
          maxPrice={maxPrice}
          setMaxPrice={setMaxPrice}
          maxDistance={maxDistance}
          setMaxDistance={setMaxDistance}
          minEvidence={minEvidence}
          setMinEvidence={setMinEvidence}
          count={filtered.length}
        />
        <CandidateTable
          data={filtered}
          selectedId={selectedId}
          onSelect={(candidate) => {
            setSelectedId(candidate.id);
            if (window.matchMedia("(max-width: 1120px)").matches) setInspectorOpen(true);
          }}
          compare={compare}
          toggleCompare={toggleCompare}
          onOpenFilters={() => setFiltersOpen(true)}
        />
        <Inspector candidate={selected} />
      </main>

      {filtersOpen && (
        <div className="mobile-sheet" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="sheet-head">
            <strong>Filters</strong>
            <button className="button quiet" onClick={() => setFiltersOpen(false)}>Close</button>
          </div>
          <FilterRail
            query={query}
            setQuery={setQuery}
            verdict={verdict}
            setVerdict={setVerdict}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            maxDistance={maxDistance}
            setMaxDistance={setMaxDistance}
            minEvidence={minEvidence}
            setMinEvidence={setMinEvidence}
            count={filtered.length}
          />
        </div>
      )}

      {inspectorOpen && (
        <div className="inspector-sheet" role="dialog" aria-modal="true" aria-label="Candidate details">
          <div className="sheet-head">
            <strong>Candidate details</strong>
            <button className="button quiet" onClick={() => setInspectorOpen(false)}>Close</button>
          </div>
          <Inspector candidate={selected} />
        </div>
      )}

      <CompareTray selected={compareItems} onClear={() => setCompare(new Set())} onRemove={(id) => toggleCompare(id)} />

      <div className="prototype-note">Prototype with sample data. Same API contract as the local app.</div>
    </div>
  );
}
