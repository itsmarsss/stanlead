"use client";
// No warm path (06 § Components → FallbackPlan): three sourced steps to earn a link, and a way
// to try another target.
import type { Fallback, Person, Target } from "@/lib/types";
import { domainOf, pct } from "@/lib/client/labels";

export function FallbackPlan({ fallback, targets, people, ranking, onTryTarget }: {
  fallback?: Fallback; targets: Target[]; people: Record<string, Person>; ranking: boolean; onTryTarget: (dId: string) => void;
}) {
  const d = fallback ? people[fallback.dId]?.name ?? "them" : undefined;
  const others = targets.filter(t => t.person.id !== fallback?.dId);
  return (
    <section aria-label="Fallback plan" className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div>
        <h2 className="text-[26px] font-semibold">No warm path yet.</h2>
        <p className="text-[17px] text-muted">
          {fallback ? <>Here&apos;s how to earn one with <span className="font-semibold text-ink">{d}</span>:</>
            : ranking ? <span className="shimmer">Working out how to earn a link…</span>
            : "Tap people you know, then find your path again."}
        </p>
      </div>
      {fallback && (
        <ol className="flex flex-col gap-3">
          {fallback.steps.map((st, i) => (
            <li key={i} className="rise flex gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
              <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-semibold">{st.action}</p>
                <p className="text-[15px] text-muted">{st.where} · {st.why}</p>
                <a href={st.url} target="_blank" rel="noopener noreferrer" data-source
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[13px] font-medium text-ink/80 hover:border-ink/40">
                  <span className="text-ok" aria-hidden>✓</span>{domainOf(st.url) ?? "source"} ↗
                </a>
              </div>
            </li>
          ))}
        </ol>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] font-semibold">Try another target:</span>
          {others.map(t => (
            <button key={t.person.id} type="button" onClick={() => onTryTarget(t.person.id)}
              className="rounded-full border border-line bg-surface px-3 py-1 text-[15px] hover:border-ink/40">
              {t.person.name} <span className="text-muted">· {t.person.org ?? ""} · fit {pct(t.fit)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
