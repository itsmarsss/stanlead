"use client";
// Placeholder Results screen (#10): paths and messages as plain lists, so the flow is
// clickable end to end. #20 (the results screen) replaces it.
import type { MessageField, UIState } from "@/app/state";
import { domainOf, msgKey } from "@/app/state";
import type { Path } from "@/lib/types";

export type ResultsHandlers = {
  onSelect: (id: string) => void;
  onStyle: (style: "mine" | "generic") => void;
  onEdit: (pathId: string, field: MessageField, value: string) => void;
  onBack: () => void;
  onNewGoal: () => void;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const FLAG_LABEL = { unsure: "you seemed unsure", dormant: "dormant tie" } as const;

function Chain({ path, s }: { path: Path; s: UIState }) {
  const names = path.nodes.map((id, i) => i === 0 ? "You" : s.people[id]?.name ?? id);
  return <span className="break-words text-lg font-semibold">{names.join(" → ")}</span>;
}

const FIELDS: { field: MessageField; label: (b: string, d: string) => string }[] = [
  { field: "toB", label: b => `Ask ${b}` },
  { field: "forwardable", label: (_b, d) => `Forward to ${d}` },
  { field: "toD", label: (_b, d) => `Opener for ${d}` },
];

export function ResultsScreen({ s, h }: { s: UIState; h: ResultsHandlers }) {
  const path = s.paths.find(p => p.id === s.selectedPathId) ?? s.paths[0];
  const msgs = path ? s.messages[msgKey(path.id, s.style)] : undefined;
  const bName = path && path.kind !== "known" ? s.people[path.nodes[1]]?.name ?? "them" : "";
  const dName = path ? s.people[path.nodes.at(-1)!]?.name ?? "them" : "";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-muted">Your goal</p>
          <h1 className="break-words text-2xl font-semibold">{s.goal}</h1>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={h.onBack} className="rounded-card border border-line bg-surface px-3 py-2">Tap more people</button>
          <button type="button" onClick={h.onNewGoal} className="rounded-card border border-line bg-surface px-3 py-2">New goal</button>
        </div>
      </header>

      {!s.paths.length && (
        <section className="rounded-card border border-line bg-surface p-4 shadow-card" aria-label="Fallback plan">
          <h2 className="text-xl font-semibold">No warm path yet.</h2>
          {s.fallback ? (
            <>
              <p className="text-muted">Here&apos;s how to earn one:</p>
              <ol className="mt-2 list-decimal pl-5">
                {s.fallback.steps.map((st, i) => (
                  <li key={i} className="break-words">
                    {st.action} <span className="text-muted">({st.where})</span>{" "}
                    <a className="text-accent underline" href={st.url} target="_blank" rel="noreferrer">source</a>
                    <span className="block text-sm text-muted">{st.why}</span>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="text-muted">{s.ranking ? "Working out how to earn a link…" : "Tap people you know, then find your path again."}</p>
          )}
        </section>
      )}

      {path && (
        <div className="flex flex-col gap-4 lg:flex-row">
          <ol className="flex min-w-0 flex-col gap-2 lg:w-2/5" aria-label="Paths">
            {s.paths.map(p => (
              <li key={p.id}>
                <button type="button" onClick={() => h.onSelect(p.id)} aria-pressed={p.id === path.id} data-path={p.id}
                  className={`w-full rounded-card border p-3 text-left ${p.id === path.id ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
                  <Chain path={p} s={s} />
                  <span className="block text-sm text-muted">Fit {pct(p.fit)} · score {p.score.toFixed(2)} · {p.kind}</span>
                  <span className="block break-words text-sm">Weakest link: {p.weakest.label}</span>
                  {p.why && <span className="block break-words text-sm text-muted">{p.why}</span>}
                  {p.flags.length > 0 && <span className="block text-sm text-warn">{p.flags.map(f => FLAG_LABEL[f]).join(" · ")}</span>}
                </button>
              </li>
            ))}
          </ol>

          <section className="flex min-w-0 flex-1 flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-card" aria-label="Messages">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Chain path={path} s={s} />
              <span className="flex gap-1 text-sm">
                {(["mine", "generic"] as const).map(st => (
                  <button key={st} type="button" onClick={() => h.onStyle(st)} aria-pressed={s.style === st}
                    className={`rounded-full border px-2 py-0.5 ${s.style === st ? "border-accent bg-accent text-white" : "border-line"}`}>
                    {st === "mine" ? "Your voice" : "Generic"}
                  </button>
                ))}
              </span>
            </div>
            <ul className="flex flex-wrap gap-2 text-sm" aria-label="Sources">
              {path.edges.map(e => (
                <li key={e.id}><a className="text-accent underline" href={e.evidenceUrl} target="_blank" rel="noreferrer" title={e.evidenceQuote}>
                  {domainOf(e.evidenceUrl)} · {e.relation.replace(/_/g, " ")}</a></li>
              ))}
              {path.orgEvidence && (
                <li><a className="text-accent underline" href={path.orgEvidence.url} target="_blank" rel="noreferrer" title={path.orgEvidence.quote}>
                  {domainOf(path.orgEvidence.url)} · works at</a></li>
              )}
            </ul>

            {!msgs && <p className="text-muted">{s.ranking ? "Writing your messages…" : "No messages for this path yet."}</p>}
            {msgs && (
              <>
                <div>
                  <h3 className="font-semibold">Things to talk about</h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {bName && (
                      <div className="min-w-0"><p className="text-sm text-muted">With {bName}</p>
                        <ul className="list-disc pl-5">{msgs.talkingPoints.withB.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ul></div>
                    )}
                    <div className="min-w-0"><p className="text-sm text-muted">With {dName}</p>
                      <ul className="list-disc pl-5">{msgs.talkingPoints.withD.map((t, i) => (
                        <li key={i} className="break-words">{t.url ? <a className="underline" href={t.url} target="_blank" rel="noreferrer">{t.point}</a> : t.point}</li>
                      ))}</ul></div>
                  </div>
                </div>
                {FIELDS.map(({ field, label }) => {
                  const value = msgs[field];
                  if (value === undefined) return null;
                  return (
                    <label key={field} className="flex flex-col gap-1">
                      <span className="text-sm font-semibold">{label(bName, dName)}</span>
                      <textarea value={value} rows={4} onChange={e => h.onEdit(path.id, field, e.target.value)}
                        className="w-full rounded-card border border-line px-3 py-2 outline-none focus:border-accent" />
                    </label>
                  );
                })}
                {msgs.flagged?.length ? <p className="text-sm text-warn">Check this: {msgs.flagged.join(", ")}</p> : null}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
