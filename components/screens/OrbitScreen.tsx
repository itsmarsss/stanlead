"use client";
// Placeholder Orbit screen (#10): the state as plain lists, so the flow is clickable end to
// end. #18 (OrbitView) and #19 (the orbit screen) replace it.
import type { UIState } from "@/app/state";
import { domainOf } from "@/app/state";
import type { Person } from "@/lib/types";

export type OrbitHandlers = {
  onKnow: (personId: string, closeness: 1 | 2 | 3) => void;
  onUnknow: (personId: string) => void;
  onDismiss: (personId: string) => void;
  onFocus: (dId: string) => void;
  onFindPaths: () => void;
  onRetry: () => void;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

function KnowButtons({ id, s, h }: { id: string; s: UIState; h: OrbitHandlers }) {
  const k = s.knows[id];
  const btn = (on: boolean) => `rounded-full border px-2 py-0.5 text-sm ${on ? "border-accent bg-accent text-white" : "border-line bg-surface hover:border-accent"}`;
  return (
    <span className="flex flex-wrap gap-1">
      <button type="button" className={btn(k?.closeness === 3)} onClick={() => h.onKnow(id, 3)}>Know well</button>
      <button type="button" className={btn(k?.closeness === 2)} onClick={() => h.onKnow(id, 2)}>Know a bit</button>
      {k && <button type="button" className={btn(false)} onClick={() => h.onUnknow(id)}>Remove</button>}
    </span>
  );
}

function subLine(s: UIState, dId: string, p: Person) {
  const edge = Object.values(s.edges).find(e => (e.from === dId && e.to === p.id) || (e.to === dId && e.from === p.id));
  if (edge) return `${edge.relation.replace(/_/g, " ")} · ${domainOf(edge.evidenceUrl) ?? "source"}`;
  if (p.org) return `at ${p.org}`;
  return p.handles[0] ?? p.headline ?? "";
}

export function OrbitScreen({ s, h }: { s: UIState; h: OrbitHandlers }) {
  const target = s.targets.find(t => t.person.id === s.focusD) ?? s.targets[0];
  const dId = target?.person.id;
  const near = dId ? s.near[dId] ?? [] : [];
  const knownIds = Object.keys(s.knows);
  const stats = s.stats;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-4 lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        <header className="min-w-0">
          <p className="text-sm text-muted">Your goal</p>
          <h1 className="break-words text-2xl font-semibold">{s.goal || "…"}</h1>
          {s.spec && <p className="mt-1 break-words text-sm text-muted">Looking for: {s.spec.roles.join(", ")}</p>}
        </header>

        <nav className="flex flex-wrap gap-2" aria-label="Targets">
          {s.targets.length === 0 && <p className="text-muted">{s.researchDone ? "No targets found yet." : "Finding who can say yes…"}</p>}
          {s.targets.map(t => {
            const id = t.person.id;
            const dot = (s.near[id] ?? []).some(n => s.knows[n.personId]) || !!s.knows[id];
            return (
              <button key={id} type="button" onClick={() => h.onFocus(id)} aria-pressed={id === dId}
                className={`max-w-full rounded-card border px-3 py-2 text-left ${id === dId ? "border-accent bg-accent-soft" : "border-line bg-surface"}`}>
                <span className="block truncate font-semibold">{t.person.name}{dot && <span className="ml-1 text-accent">•</span>}</span>
                <span className="block truncate text-sm text-muted">{t.person.org ?? t.person.headline} · fit {pct(t.fit)}{t.named ? " · named" : ""}</span>
              </button>
            );
          })}
        </nav>

        {target && (
          <div className="rounded-card border border-line bg-surface p-4 shadow-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">{target.person.name}</h2>
                <p className="break-words text-sm text-muted">{[target.person.headline, target.person.org].filter(Boolean).join(" · ")}</p>
                <p className="break-words text-sm">{target.fitReason}</p>
              </div>
              <span className="text-sm text-muted">I know them: <KnowButtons id={target.person.id} s={s} h={h} /></span>
            </div>
            <p className="mt-3 text-sm text-muted">Tap anyone you know.</p>
            {(["linked", "org"] as const).map(ring => {
              const list = near.filter(n => n.ring === ring);
              if (!list.length) return null;
              return (
                <div key={ring} className="mt-3">
                  <h3 className="text-sm font-semibold text-muted">
                    {ring === "linked" ? `Linked to ${target.person.name}` : `At ${target.person.org ?? "their org"}`} ({list.length})
                  </h3>
                  <ul className="mt-1 divide-y divide-line">
                    {list.map(n => {
                      const p = s.people[n.personId];
                      if (!p) return null;
                      const suggested = !!s.suggested[p.id]?.length && !s.dismissed[p.id];
                      return (
                        <li key={p.id} data-person={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                          <span className="min-w-0">
                            <span className="font-semibold">{p.name}</span>
                            {s.knows[p.id] && <span className="ml-1 text-accent">✓</span>}
                            <span className="block break-words text-sm text-muted">{subLine(s, target.person.id, p)}</span>
                            {suggested && (
                              <span className="text-sm text-accent">
                                We think you know them{" "}
                                <button type="button" className="text-muted underline" onClick={() => h.onDismiss(p.id)}>Dismiss</button>
                              </span>
                            )}
                          </span>
                          <KnowButtons id={p.id} s={s} h={h} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {!near.length && <p className="mt-3 text-muted">{s.researchDone ? "No one found around this target." : "Mapping who's around them…"}</p>}
          </div>
        )}
      </section>

      <aside className="flex w-full min-w-0 flex-col gap-3 lg:w-80">
        {s.connectionLost && (
          <div role="alert" className="rounded-card border border-warn bg-surface p-3 text-sm">
            Connection lost. <button type="button" className="underline" onClick={h.onRetry}>Retry</button>
          </div>
        )}
        <p className="rounded-card border border-line bg-surface p-3 text-sm" aria-label="Honesty counter">
          <b>{stats?.pagesRead ?? 0}</b> pages read · <b>{stats?.edgesVerified ?? 0}</b> links verified · <b>{stats?.edgesRejected ?? 0}</b> rejected
        </p>
        <p className="text-sm">
          You know: {knownIds.length ? knownIds.map(id => s.people[id]?.name ?? id).join(", ") : <span className="text-muted">nobody yet</span>}
        </p>
        <button type="button" onClick={h.onFindPaths} disabled={s.ranking || !s.runId}
          className={`rounded-card bg-accent px-4 py-3 font-semibold text-white shadow-card disabled:opacity-60 ${s.researchDone && !knownIds.length ? "animate-pulse" : ""}`}>
          {s.ranking ? "Finding your path…" : "Find my path"}
        </button>
        <ol className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm" aria-label="Research feed">
          {s.researchDone && <li className="text-ok">Done researching</li>}
          {[...s.feed].reverse().slice(0, 40).map(l => (
            <li key={l.seq} className={`break-words ${l.kind === "warn" ? "text-warn" : l.kind === "lead" ? "italic" : "text-muted"}`}>
              {l.message}{l.domain && <span className="text-muted"> · {l.domain}</span>}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
