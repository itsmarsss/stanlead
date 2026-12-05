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
    <section aria-label="Honesty counter" className="rounded-card border border-line bg-surface p-3 shadow-card">
      <p className="flex flex-wrap items-baseline gap-x-2 text-[15px]" aria-live="polite">
        <span><b className="text-lg tabular-nums">{n.pagesRead}</b> pages read</span>
        <span className="text-line">·</span>
        <span><b className="text-lg tabular-nums text-ok">{n.edgesVerified}</b> links verified</span>
        <span className="text-line">·</span>
        <button type="button" onClick={toggle} aria-expanded={open}
          className="underline decoration-dotted underline-offset-4 hover:text-warn">
          <b className="text-lg tabular-nums text-warn">{n.edgesRejected}</b> rejected
        </button>
      </p>
      {open && (
        <div className="rise mt-2 max-h-56 overflow-y-auto border-t border-line pt-2 text-sm">
          <p className="mb-1 text-muted">Links the model claimed that no page backed up. Thrown out.</p>
          {error && <p className="text-muted">The rejected list isn&apos;t available for this run ({error}).</p>}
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
