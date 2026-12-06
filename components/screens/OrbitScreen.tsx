"use client";
// The Orbit screen (06 § Screens → Orbit, #19): the goal and target tabs on top, the orbit in
// the centre, and a right rail with the honesty counter, who you know, Find my path, the
// boosters and the research feed. On phones Find my path sits in a bar pinned to the bottom.
// Tapping a chip opens the KnowPopover.
import { useRef, useState } from "react";
import type { UIState } from "@/app/state";
import type { Connection, Edge, RejectedEdge, StepId } from "@/lib/types";
import { edgesBetween, firstName } from "@/lib/client/labels";
import { OrbitView } from "../OrbitView";
import { TargetTabs } from "../TargetTabs";
import { HonestyCounter } from "../HonestyCounter";
import { ResearchFeed } from "../ResearchFeed";
import { KnowPopover } from "../KnowPopover";
import { Boosters } from "../Boosters";
import { TopBar } from "../Brand";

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
  orbit: "Finding people around them", notes: "Reading your notes", rank: "Ranking paths",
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
  const nearCount = dId ? (s.near[dId] ?? []).length : 0;
  const findButton = (cls: string) => (
    <button type="button" onClick={h.onFindPaths} disabled={s.ranking || !s.runId} data-find
      className={`btn btn-primary ${cls} ${pulse ? "pulse" : ""}`}>
      {s.ranking && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
      {findLabel(s)}
    </button>
  );

  return (
    <div className="flex min-h-dvh flex-col pb-24 lg:h-dvh lg:overflow-hidden lg:pb-0">
      <h1 className="sr-only">Tap the people you know</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal}>
        <button type="button" onClick={h.onNewGoal} className="btn btn-ghost btn-sm">New goal</button>
      </TopBar>

      <div className="px-4 pt-3 sm:px-6">
        {s.targets.length
          ? <TargetTabs targets={s.targets} focusD={dId} knowsByD={byD} onFocus={h.onFocus} />
          : <SpecLine s={s} />}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-3 sm:px-6 lg:flex-row">
        <section aria-label="Orbit" className="card relative flex min-h-0 min-w-0 flex-col overflow-hidden max-[899px]:p-3 min-[900px]:h-[640px] lg:h-auto lg:flex-1">
          {target ? (
            <>
              <div className="pointer-events-none z-10 flex flex-wrap items-center gap-x-3 gap-y-1 min-[900px]:absolute min-[900px]:left-5 min-[900px]:top-4 max-[899px]:mb-3 max-[899px]:px-1">
                <p className="font-display text-[19px] font-bold">Tap anyone you know.</p>
                {Object.values(s.suggested).length > 0 && (
                  <span className="flex items-center gap-1.5 text-[14px] text-muted">
                    <span className="h-2.5 w-2.5 rounded-full bg-surface shadow-[0_0_0_2px_var(--accent-soft),0_0_8px_rgb(214_31_105/.6)]" aria-hidden />
                    Glow = you may know them
                  </span>
                )}
              </div>
              <OrbitView target={target} people={s.people} near={s.near[target.person.id] ?? []} edges={s.edges}
                knows={s.knows} suggested={s.suggested} dismissed={s.dismissed}
                onChip={open} onCentre={() => open(target.person.id)} />
              {!nearCount && (
                <p className={`pointer-events-none text-center text-[15px] text-muted min-[900px]:absolute min-[900px]:bottom-5 min-[900px]:left-0 min-[900px]:right-0 max-[899px]:py-6 ${s.researchDone ? "" : "shimmer"}`}>
                  {s.researchDone ? `No one found around ${firstName(target.person.name)}. Try another tab.` : `Finding people around ${firstName(target.person.name)}…`}
                </p>
              )}
            </>
          ) : <Waiting s={s} />}
        </section>

        <aside className="flex min-h-0 w-full flex-col gap-3 lg:w-[360px] lg:shrink-0 lg:overflow-y-auto lg:pb-1 [&>*]:shrink-0">
          {s.connectionLost && (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-warn-soft px-4 py-3 text-[15px] font-medium text-warn">
              Connection lost.
              <button type="button" className="btn btn-outline btn-sm" onClick={h.onRetry}>Retry</button>
            </div>
          )}
          <HonestyCounter stats={s.stats} people={s.people} loadRejected={h.onLoadRejected} />

          <section aria-label="Your taps" className="card hidden p-4 lg:block">
            <YouKnow s={s} knownIds={knownIds} open={open} />
            {findButton("mt-3 w-full btn-lg")}
            {!taps && !s.researchDone && <p className="mt-2 text-center text-[14px] text-muted">Tap people you know first.</p>}
          </section>

          {target && !s.ranking && (
            <Boosters key={dId} targetName={target.person.name} org={target.person.org}
              showKnowAnyone={!!target.person.org && s.researchDone && !byD[dId!]}
              onKnowName={h.onKnowName && (name => h.onKnowName!(dId!, name))}
              onMutuals={h.onMutuals && (image => h.onMutuals!(dId!, image))}
              onConnections={h.onConnections} />
          )}

          <div className="flex h-80 min-h-0 flex-col lg:h-auto lg:min-h-[220px] lg:flex-1">
            <ResearchFeed lines={s.feed} done={s.researchDone} status={runningStep(s)} />
          </div>
        </aside>
      </div>

      {/* Phones and tablets: the next action is always in reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          {taps > 0 && (
            <p className="min-w-0 flex-1 truncate text-[15px]">
              <span className="text-muted">You know </span><span className="font-semibold">{knownIds.map(id => firstName(s.people[id]?.name)).join(", ")}</span>
            </p>
          )}
          {findButton(taps ? "shrink-0" : "w-full")}
        </div>
      </div>
      {popover}
    </div>
  );
}

function YouKnow({ s, knownIds, open }: { s: UIState; knownIds: string[]; open: (id: string) => void }) {
  return (
    <div>
      <p className="eyebrow">You know</p>
      {knownIds.length ? (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {knownIds.map(id => (
            <li key={id}>
              <button type="button" onClick={() => open(id)}
                className="rounded-full bg-accent-soft px-3 py-1 text-[15px] font-semibold text-accent-strong transition hover:bg-accent hover:text-white">
                {s.people[id]?.name ?? id}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-1 text-[15px] text-muted">Nobody yet.</p>}
    </div>
  );
}

function SpecLine({ s }: { s: UIState }) {
  if (!s.spec) return <p className="shimmer flex h-[66px] items-center text-[16px] font-medium text-muted">Working out who can say yes…</p>;
  return (
    <div className="rise flex h-[66px] flex-wrap items-center gap-2 overflow-hidden text-[15px]">
      <span className="font-semibold text-muted">Looking for</span>
      {s.spec.roles.slice(0, 3).map(r => <span key={r} className="rounded-full bg-surface px-3 py-1 font-medium shadow-card ring-1 ring-line">{r}</span>)}
      {s.spec.exampleOrgs.length > 0 && <span className="text-muted">at places like {s.spec.exampleOrgs.slice(0, 3).join(", ")}</span>}
    </div>
  );
}

function Waiting({ s }: { s: UIState }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 p-8 text-center" role="status">
      <div className="relative h-[140px] w-[140px]" aria-hidden>
        <span className="spin-slow absolute inset-0 rounded-full border-2 border-dashed border-accent/40" />
        <span className="absolute inset-6 rounded-full bg-accent-soft" />
        <span className="shimmer absolute inset-[52px] rounded-full bg-accent" />
      </div>
      <p className="font-display text-[24px] font-bold">{runningStep(s) ?? "Starting"}…</p>
      <p className="max-w-sm text-muted">People show up here as each link is checked against a public page.</p>
    </div>
  );
}
