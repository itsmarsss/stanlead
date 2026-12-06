"use client";
// No warm path (06 § Components → FallbackPlan): the plan is the main content (three sourced
// steps to earn a link, as equal cards), and the other targets are one tap away, as a grid of
// equal cards below and a link at the top.
import type { Fallback, Person, Target } from "@/lib/types";
import { domainOf, firstName, pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { Meta } from "./Meta";

export function FallbackPlan({ fallback, targets, people, ranking, onTryTarget, onBack }: {
  fallback?: Fallback; targets: Target[]; people: Record<string, Person>; ranking: boolean;
  onTryTarget: (dId: string) => void; onBack?: () => void;
}) {
  const d = fallback ? people[fallback.dId]?.name ?? "them" : undefined;
  const others = targets.filter(t => t.person.id !== fallback?.dId);
  return (
    <section aria-label="Fallback plan" className="flex w-full flex-col gap-12">
      <header className="rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[15px] font-medium text-warn">No warm path yet.</p>
          {fallback ? (
            <>
              <h2 className="mt-2 text-[28px] font-semibold leading-tight">
                {fallback.steps.length ? <>Here&apos;s how to earn one with {d}.</> : <>Nothing sourced to plan from with {d} yet.</>}
              </h2>
              {fallback.note
                ? <p className="fallback-note mt-3 text-[16px]">{fallback.note}</p>
                : fallback.steps.length > 0 && <p className="mt-2 text-[16px] text-muted">{fallback.steps.length === 3 ? "Three steps" : "Steps"} to get on {firstName(d)}&apos;s radar.</p>}
            </>
          ) : ranking ? (
            <div className="mt-3 flex flex-col gap-3" role="status">
              <h2 className="text-[22px] font-semibold">Working out how to earn a link…</h2>
              <span aria-hidden className="skeleton h-4 w-80 max-w-full" />
            </div>
          ) : (
            <h2 className="mt-2 text-[22px] font-semibold leading-tight">Tap people you know, then find your path again.</h2>
          )}
        </div>
        {others.length > 0 && fallback && <a href="#other-targets" className="btn btn-outline shrink-0 self-start sm:self-auto">Try another target</a>}
      </header>

      {fallback?.steps.length ? (
        <ol className="grid gap-6 md:grid-cols-3">
          {fallback.steps.map((st, i) => (
            <li key={i} className="card rise flex flex-col p-6" style={{ animationDelay: `${i * 70}ms` }}>
              <span className="text-[14px] font-medium text-muted">Step {i + 1}</span>
              <p className="mt-2 text-[17px] font-semibold leading-snug">{st.action}</p>
              <p className="mt-2 text-[15px] text-muted"><Meta parts={[<span key="w" className="font-medium text-ink">{st.where}</span>, st.why]} /></p>
              <div className="mt-auto pt-5">
                <a href={st.url} target="_blank" rel="noopener noreferrer" data-source
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-ok-soft px-3 py-1 text-[13px] font-medium text-[#14532D] ring-1 ring-ok/15 hover:ring-ok/50">
                  <span aria-hidden>✓</span>{domainOf(st.url) ?? "source"}
                </a>
              </div>
            </li>
          ))}
        </ol>
      ) : ranking ? (
        <div className="grid gap-6 md:grid-cols-3" aria-hidden>
          {[0, 1, 2].map(i => <div key={i} className="card flex flex-col gap-3 p-6"><span className="skeleton h-4 w-16" /><span className="skeleton h-5 w-4/5" /><span className="skeleton h-4 w-3/5" /></div>)}
        </div>
      ) : null}

      {(others.length > 0 || onBack) && (
        <section id="other-targets" aria-labelledby="other-targets-title" className="scroll-mt-28 border-t border-line pt-10">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 id="other-targets-title" className="text-[22px] font-semibold">{others.length ? "Try another target" : "Know more people?"}</h3>
              <p className="mt-1 text-[15px] text-muted">{others.length ? "You may know someone near them." : "Tap more people near your target."}</p>
            </div>
            {onBack && <button type="button" onClick={onBack} className="btn btn-outline self-start sm:self-auto">Tap more people</button>}
          </div>
          {others.length > 0 && (
            <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {others.map(t => (
                <li key={t.person.id} className="flex">
                  <button type="button" onClick={() => onTryTarget(t.person.id)}
                    className="card hover-lift flex w-full items-center gap-4 p-5 text-left">
                    <Avatar name={t.person.name} photoUrl={t.person.photoUrl} className="h-14 w-14 rounded-full bg-soft text-[17px] font-semibold text-ink" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-semibold">{t.person.name}</span>
                      <span className="block truncate text-[14px] text-muted"><Meta parts={[t.person.org, `${pct(t.fit)} match`]} /></span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </section>
  );
}
