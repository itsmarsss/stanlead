"use client";
// The Orbit screen (06 § Screens → Orbit, #19): the goal and target tabs on top, the orbit in
// the centre, and a right rail with the honesty counter, who you know, Find my path and the
// research feed. Tapping a chip opens the KnowPopover.
import { useRef, useState } from "react";
import type { UIState } from "@/app/state";
import type { Connection, Edge, RejectedEdge, StepId } from "@/lib/types";
import { edgesBetween } from "@/lib/client/labels";
import { OrbitView } from "../OrbitView";
import { TargetTabs } from "../TargetTabs";
import { HonestyCounter } from "../HonestyCounter";
import { ResearchFeed } from "../ResearchFeed";
import { KnowPopover } from "../KnowPopover";
import { ConnectionsUpload, KnowAnyone, MutualsPaste } from "../Boosters";

export type OrbitHandlers = {
  onKnow: (personId: string, closeness: 1 | 2 | 3, voiceNote?: string) => void;
  onUnknow: (personId: string) => void;
  onDismiss: (personId: string) => void;
  onFocus: (dId: string) => void;
  onFindPaths: () => void;
  onRetry: () => void;
  onLoadRejected: () => Promise<RejectedEdge[]>;
  onNewGoal: () => void;
  onKnowName?: (dId: string, name: string) => Promise<string | null>;   // #29; resolves to an error or null
  onConnections?: (list: Connection[]) => Promise<string>;              // #31; resolves to a summary line
  onMutuals?: (dId: string, image: string) => Promise<string>;            // #30; resolves to a summary line
};

const STEP_LABEL: Record<StepId, string> = {
  profile: "Reading about you", spec: "Working out who can say yes", targets: "Finding who can say yes",
  orbit: "Mapping who's around them", notes: "Reading your notes", rank: "Ranking paths",
  messages: "Writing your messages", fallback: "Planning a way in",
};

export function runningStep(s: UIState): string | undefined {
  const running = (Object.keys(s.steps) as StepId[]).filter(k => s.steps[k]?.status === "running");
  return running.length ? STEP_LABEL[running[running.length - 1]] : undefined;
}

// Taps near each target (the target itself counts), for the tab dots.
export function knowsByTarget(s: UIState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of s.targets) {
    const id = t.person.id;
    out[id] = (s.near[id] ?? []).filter(n => s.knows[n.personId]).length + (s.knows[id] ? 1 : 0);
  }
  return out;
}

export function findLabel(s: UIState): string {
  const taps = Object.keys(s.knows).length;
  if (s.ranking) return taps ? "Finding your path…" : "Planning a way in…";
  if (!taps) return s.researchDone ? "Show me how to earn a link" : "Find my path";
  return `Find my path · ${taps} tapped`;
}

export function OrbitScreen({ s, h }: { s: UIState; h: OrbitHandlers }) {
  const target = s.targets.find(t => t.person.id === s.focusD) ?? s.targets[0];
  const dId = target?.person.id;
  const [openId, setOpenId] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const knownIds = Object.keys(s.knows);
  const taps = knownIds.length;
  const byD = knowsByTarget(s);

  const open = (id: string) => { opener.current = document.activeElement as HTMLElement | null; setOpenId(id); };
  const closePopover = () => {
    setOpenId(null);
    const el = opener.current;
    // The chip may have re-rendered; find it again by person id.
    setTimeout(() => (el?.isConnected ? el : document.querySelector<HTMLElement>(`[data-person="${openId}"]`))?.focus(), 0);
  };

  const popover = openId && s.people[openId] ? (() => {
    const person = s.people[openId];
    const target = s.targets.find(t => t.person.id === openId);
    const evidence: Edge[] = s.targets.flatMap(t => edgesBetween(s.edges, openId, t.person.id));
    const sug = s.suggested[openId]?.[0];
    return (
      <KnowPopover key={openId} person={person} evidence={evidence} know={s.knows[openId]} isTarget={!!target}
        orgEvidence={target ? { url: target.sourceUrl, quote: target.sourceQuote } : person.orgEvidence}
        suggestion={sug ? { edge: s.edges[sug.edgeId], dismissed: !!s.dismissed[openId] } : undefined}
        onKnow={(c, note) => h.onKnow(openId, c, note)} onRemove={() => h.onUnknow(openId)}
        onDismiss={() => h.onDismiss(openId)} onClose={closePopover} />
    );
  })() : null;

  const pulse = s.researchDone && !taps && !s.ranking;
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3 sm:px-6">
        <span className="text-lg font-bold tracking-tight">Bridge</span>
        <p className="order-last min-w-0 basis-full truncate text-[17px] sm:order-none sm:basis-0 sm:flex-1" title={s.goal}>
          <span className="text-muted">Goal: </span><span className="font-medium">{s.goal || "…"}</span>
        </p>
        <button type="button" onClick={h.onNewGoal} className="shrink-0 text-[15px] text-muted underline underline-offset-4 hover:text-ink">New goal</button>
      </header>

      <div className="px-4 pt-3 sm:px-6">
        {s.targets.length
          ? <TargetTabs targets={s.targets} focusD={dId} knowsByD={byD} onFocus={h.onFocus} />
          : <SpecLine s={s} />}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-3 sm:px-6 lg:flex-row">
        <section aria-label="Orbit" className="relative flex min-h-0 min-w-0 flex-col rounded-2xl border border-line bg-bg max-[899px]:p-3 min-[900px]:h-[640px] lg:h-auto lg:flex-1">
          {target ? (
            <>
              <p className="pointer-events-none z-10 flex items-center gap-3 text-[16px] min-[900px]:absolute min-[900px]:left-4 min-[900px]:top-3 max-[899px]:mb-3">
                <span className="font-semibold">Tap anyone you know.</span>
                {Object.values(s.suggested).length > 0 && (
                  <span className="hidden items-center gap-1.5 text-sm text-muted sm:flex">
                    <span className="h-2.5 w-2.5 rounded-full bg-surface shadow-[0_0_0_2px_var(--accent-soft),0_0_8px_rgb(79_70_229/.6)]" aria-hidden />
                    glow = we think you know them
                  </span>
                )}
              </p>
              <OrbitView target={target} people={s.people} near={s.near[target.person.id] ?? []} edges={s.edges}
                knows={s.knows} suggested={s.suggested} dismissed={s.dismissed}
                onChip={open} onCentre={() => open(target.person.id)} />
              {!(s.near[target.person.id] ?? []).length && (
                <p className="shimmer pointer-events-none absolute bottom-4 left-0 right-0 text-center text-muted">
                  {s.researchDone ? "No one found around this target." : "Mapping who's around them…"}
                </p>
              )}
            </>
          ) : <Waiting s={s} />}
        </section>

        <aside className="flex min-h-0 w-full flex-col gap-3 lg:w-[340px] lg:shrink-0">
          {s.connectionLost && (
            <div role="alert" className="rounded-card border border-warn bg-surface p-3 text-[15px]">
              Connection lost. <button type="button" className="font-semibold underline" onClick={h.onRetry}>Retry</button>
            </div>
          )}
          <HonestyCounter stats={s.stats} people={s.people} loadRejected={h.onLoadRejected} />

          <section aria-label="Your taps" className="rounded-card border border-line bg-surface p-3 shadow-card">
            <p className="text-[15px]">
              <span className="text-muted">You know: </span>
              {taps ? knownIds.map((id, i) => (
                <span key={id}>
                  {i > 0 && ", "}
                  <button type="button" onClick={() => open(id)} className="font-semibold hover:text-accent">{s.people[id]?.name ?? id}</button>
                </span>
              )) : <span className="text-muted">nobody yet</span>}
            </p>
            <button type="button" onClick={h.onFindPaths} disabled={s.ranking || !s.runId} data-find
              className={`mt-3 flex w-full items-center justify-center gap-2 rounded-card bg-accent px-4 py-3 text-[17px] font-semibold text-white shadow-card transition hover:brightness-110 disabled:opacity-70 ${pulse ? "pulse" : ""}`}>
              {s.ranking && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
              {findLabel(s)}
            </button>
            {!taps && !s.researchDone && <p className="mt-2 text-sm text-muted">Tap the people you know, then find your path.</p>}
          </section>

          {dId && target.person.org && s.researchDone && !byD[dId] && !s.ranking && h.onKnowName && (
            <KnowAnyone key={dId} org={target.person.org} onSubmit={name => h.onKnowName!(dId, name)} />
          )}
          {dId && !s.ranking && h.onMutuals && (
            <MutualsPaste key={dId} targetName={target.person.name} onSubmit={image => h.onMutuals!(dId, image)} />
          )}
          {s.targets.length > 0 && !s.ranking && h.onConnections && <ConnectionsUpload onUpload={h.onConnections} />}

          <div className="flex h-80 min-h-0 flex-col lg:h-auto lg:flex-1">
            <ResearchFeed lines={s.feed} done={s.researchDone} status={runningStep(s)} />
          </div>
        </aside>
      </div>
      {popover}
    </div>
  );
}

function SpecLine({ s }: { s: UIState }) {
  if (!s.spec) return <p className="shimmer h-[62px] text-[15px] text-muted">Working out who can say yes…</p>;
  return (
    <div className="rise flex h-[62px] flex-wrap items-center gap-2 text-[15px]">
      <span className="text-muted">Looking for</span>
      {s.spec.roles.slice(0, 3).map(r => <span key={r} className="rounded-full border border-line bg-surface px-2.5 py-0.5">{r}</span>)}
      {s.spec.exampleOrgs.length > 0 && <span className="text-muted">at places like {s.spec.exampleOrgs.slice(0, 3).join(", ")}</span>}
    </div>
  );
}

function Waiting({ s }: { s: UIState }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="shimmer h-[120px] w-[120px] rounded-full border-4 border-dashed border-line" aria-hidden />
      <p className="text-xl font-semibold">{runningStep(s) ?? "Starting"}…</p>
      <p className="max-w-md text-muted">Bridge is finding the person who can say yes. The people around them will appear here as each link is verified.</p>
    </div>
  );
}
