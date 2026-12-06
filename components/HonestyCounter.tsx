"use client";
// The honesty counter (06 § Components → HonestyCounter): pages read · links verified ·
// rejected. "rejected" opens the list of links the model claimed but no page backed up.
import { useState } from "react";
import type { Person, RejectedEdge, RunStats } from "@/lib/types";
import { domainOf } from "@/lib/client/labels";

const REASON: Record<RejectedEdge["reason"], string> = {
  quote_not_found: "quote not on the page",
  name_missing: "a name isn't in the quote",
  names_far_from_quote: "names too far from the quote",
  self_edge: "same person twice",
  quote_too_short: "quote too short",
};

export function HonestyCounter({ stats, people, loadRejected }: {
  stats?: RunStats; people: Record<string, Person>; loadRejected: () => Promise<RejectedEdge[]>;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<RejectedEdge[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const n = stats ?? { pagesRead: 0, edgesVerified: 0, edgesRejected: 0 };

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next) return;
    setError(null);
    try { setList(await loadRejected()); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const name = (id: string) => id === "a" ? "you" : people[id]?.name ?? id;

  return (
    <section aria-label="Honesty counter" className="card p-3">
      <div className="grid grid-cols-3 gap-2 text-center" aria-live="polite">
        <Stat n={n.pagesRead} label="pages read" />
        <Stat n={n.edgesVerified} label="links verified" tone="text-ok" />
        <button type="button" onClick={toggle} aria-expanded={open}
          className="rounded-2xl transition hover:bg-warn-soft">
          <Stat n={n.edgesRejected} label="rejected" tone="text-warn" underline />
        </button>
      </div>
      {open && (
        <div className="rise mt-2 max-h-56 overflow-y-auto border-t border-line px-1 pt-2 text-sm">
          <p className="mb-1.5 text-muted">Links no page backed up. Thrown out.</p>
          {error && <p className="text-muted">Not available for this run ({error}).</p>}
          {!error && !list && <p className="shimmer text-muted">Loading…</p>}
          {list && !list.length && <p className="text-muted">Nothing rejected yet.</p>}
          <ul className="flex flex-col gap-2">
            {list?.map((r, i) => (
              <li key={i} className="min-w-0">
                <span className="font-semibold">{name(r.from)} – {name(r.to)}</span>
                <span className="text-warn"> · {REASON[r.reason]}</span>
                <span className="block truncate text-muted" title={r.quote}>“{r.quote}”</span>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-[13px] text-muted underline">{domainOf(r.url) ?? r.url}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ n, label, tone = "", underline }: { n: number; label: string; tone?: string; underline?: boolean }) {
  return (
    <span className="flex flex-col items-center py-1.5">
      <b className={`font-display text-[26px] font-extrabold leading-none tabular-nums ${tone}`}>{n}</b>
      <span className={`mt-1 text-[13px] font-medium text-muted ${underline ? "underline decoration-dotted underline-offset-4" : ""}`}>{label}</span>
    </span>
  );
}
