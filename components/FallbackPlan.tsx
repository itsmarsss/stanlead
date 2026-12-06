"use client";
// No warm path (06 § Components → FallbackPlan): the plan is the main content (three sourced
// steps to earn a link), and the other targets are one tap away.
import type { Fallback, Person, Target } from "@/lib/types";
import { domainOf, firstName, pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";

export function FallbackPlan({ fallback, targets, people, ranking, onTryTarget, onBack }: {
  fallback?: Fallback; targets: Target[]; people: Record<string, Person>; ranking: boolean;
  onTryTarget: (dId: string) => void; onBack?: () => void;
}) {
  const d = fallback ? people[fallback.dId]?.name ?? "them" : undefined;
  const others = targets.filter(t => t.person.id !== fallback?.dId);
  return (
    <section aria-label="Fallback plan" className="mx-auto flex w-full max-w-3xl flex-col gap-8">
      <div className="rise">
        <p className="inline-flex rounded-full bg-warn-soft px-3 py-1 text-[14px] font-bold text-warn">No warm path yet.</p>
        {fallback ? (
          <>
            <h2 className="mt-3 font-display text-[34px] font-extrabold leading-[1.08] sm:text-[44px]">
              Here&apos;s how to earn one with <span className="text-accent">{d}</span>.
            </h2>
            <p className="mt-2 text-[18px] text-muted">Three steps to get on {firstName(d)}&apos;s radar.</p>
            {others.length > 0 && (
              <p className="mt-4 flex flex-wrap items-center gap-2 text-[15px]">
                <span className="font-semibold text-muted">Or try</span>
                {others.map(t => (
                  <button key={t.person.id} type="button" onClick={() => onTryTarget(t.person.id)} className="btn btn-outline btn-sm">
                    {t.person.name} <span aria-hidden>→</span>
                  </button>
                ))}
              </p>
            )}
          </>
        ) : (
          <h2 className={`mt-3 font-display text-[30px] font-extrabold leading-tight ${ranking ? "shimmer" : ""}`}>
            {ranking ? "Working out how to earn a link…" : "Tap people you know, then find your path again."}
          </h2>
        )}
      </div>

      {fallback && (
        <ol className="flex flex-col gap-3">
          {fallback.steps.map((st, i) => (
            <li key={i} className="card rise flex gap-4 p-4 sm:p-5" style={{ animationDelay: `${i * 70}ms` }}>
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink font-display text-[17px] font-bold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-bold leading-snug sm:text-[18px]">{st.action}</p>
                <p className="mt-1 text-[15px] text-muted"><span className="font-semibold text-ink/80">{st.where}</span> · {st.why}</p>
                <a href={st.url} target="_blank" rel="noopener noreferrer" data-source
                  className="mt-2.5 inline-flex min-h-8 items-center gap-1 rounded-full bg-ok-soft px-3 py-1 text-[13px] font-semibold text-[#14532D] ring-1 ring-ok/15 hover:ring-ok/50">
                  <span aria-hidden>✓</span>{domainOf(st.url) ?? "source"} <span aria-hidden>↗</span>
                </a>
              </div>
            </li>
          ))}
        </ol>
      )}

      {(others.length > 0 || onBack) && (
        <div className="rounded-[28px] bg-ink p-5 text-white sm:p-6">
          <h3 className="font-display text-[24px] font-bold">{others.length ? "Try another target" : "Know more people?"}</h3>
          <p className="mt-1 text-[15px] text-white/75">{others.length ? "You may know someone near them." : "Tap more people near your target."}</p>
          {others.length > 0 && (
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {others.map(t => (
                <li key={t.person.id}>
                  <button type="button" onClick={() => onTryTarget(t.person.id)}
                    className="flex w-full items-center gap-3 rounded-2xl bg-white/10 p-3 text-left transition hover:bg-white/20 active:scale-[.98]">
                    <Avatar name={t.person.name} photoUrl={t.person.photoUrl} className="h-12 w-12 rounded-full bg-white font-display text-[16px] font-bold text-ink" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold">{t.person.name}</span>
                      <span className="block truncate text-[14px] text-white/75">{[t.person.org, `${pct(t.fit)} match`].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span aria-hidden className="text-[20px]">→</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {onBack && (
            <button type="button" onClick={onBack} className="btn btn-sm mt-4 bg-white text-ink hover:bg-white/90">
              Tap more people
            </button>
          )}
        </div>
      )}
    </section>
  );
}
