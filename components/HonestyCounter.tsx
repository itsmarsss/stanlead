"use client";
// The honesty counter (06 § Components → HonestyCounter): pages read · links verified ·
// rejected. "rejected" opens the list of links the model claimed but no page backed up.
import { useState } from "react";
import type { Person, RejectedEdge, RunStats } from "@/lib/types";
import { domainOf } from "@/lib/client/labels";
import { useCountUp } from "./motion";

const REASON: Record<RejectedEdge["reason"], string> = {
  quote_not_found: "quote not on the page",
  name_missing: "a name isn't in the quote",
  names_far_from_quote: "names too far from the quote",
  self_edge: "same person twice",
  quote_too_short: "quote too short",
  target_no_org: "no org to tell them from namesakes",
  not_about_a: "page doesn't name your org, handle or links",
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
    <section aria-label="Honesty counter" className="text-[14px] text-muted">
      {/* The count-up is visual only; screen readers get the final numbers once, here. */}
      <p aria-live="polite" className="sr-only">
        {n.pagesRead} pages read, {n.edgesVerified} links verified, {n.edgesRejected} rejected
      </p>
      <p className="flex flex-wrap items-center gap-x-2">
        <span aria-hidden><b className="font-semibold tabular-nums text-ink"><Count n={n.pagesRead} /></b> pages read</span>
        <span aria-hidden className="hair" />
        <span aria-hidden><b className="font-semibold tabular-nums text-ink"><Count n={n.edgesVerified} /></b> links verified</span>
        <span aria-hidden className="hair" />
        <button type="button" onClick={toggle} aria-expanded={open} aria-label={`${n.edgesRejected} rejected`}
          className="inline-flex min-h-6 items-center gap-1 rounded underline decoration-dotted underline-offset-4 transition hover:text-ink">
          <b className="font-semibold tabular-nums text-ink"><Count n={n.edgesRejected} /></b> rejected
        </button>
      </p>
      {open && (
        <div className="rise mt-3 max-h-56 overflow-y-auto rounded-ctl border border-line p-3 text-sm text-ink">
          <p className="mb-2 text-muted">Links no page backed up. Thrown out.</p>
          {error && <p className="text-muted">Not available for this run ({error}).</p>}
          {!error && !list && <div className="flex flex-col gap-2" aria-label="Loading"><span className="skeleton h-4 w-3/4" /><span className="skeleton h-4 w-1/2" /></div>}
          {list && !list.length && <p className="text-muted">Nothing rejected yet.</p>}
          <ul className="flex flex-col gap-2">
            {list?.map((r, i) => (
              <li key={i} className="min-w-0">
                <span className="font-semibold">{r.from === "targets" ? name(r.to) : `${name(r.from)} – ${name(r.to)}`}</span>
                <span className="ml-2 text-warn">{REASON[r.reason]}</span>
                {r.detail && <span className="block text-ink/80">{r.detail}</span>}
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

function Count({ n }: { n: number }) {
  return <>{useCountUp(n)}</>;
}
