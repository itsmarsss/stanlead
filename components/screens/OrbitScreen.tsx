"use client";
// The Orbit screen (06 § Screens → Orbit, #19): a sticky top bar with the goal and a calm
// progress line while research runs. Then two views of one graph: your paths (You → the people
// you know → the people who can say yes, drawn as you tap) and the list of everyone found around
// the targets, filterable by target. Below, folds for the boosters and the sources checked.
// Find my path is pinned to the bottom. Tapping a person opens the KnowPopover.
import { useRef, useState } from "react";
import type { UIState } from "@/app/state";
import type { Connection, Edge, RejectedEdge, StepId } from "@/lib/types";
import { edgesBetween, firstName } from "@/lib/client/labels";
import { PathsGraph } from "../PathsGraph";
import { PeopleList } from "../PeopleList";
import { HonestyCounter } from "../HonestyCounter";
import { ResearchFeed } from "../ResearchFeed";
import { KnowPopover } from "../KnowPopover";
import { Fold } from "../Fold";
import { MiniBackdrop } from "../MiniBackdrop";
import { Boosters } from "../Boosters";
import { TopBar } from "../Brand";
import { gsap, reducedMotion, useGSAP, EASE } from "../motion";
import { Meta } from "../Meta";

export type OrbitHandlers = {
  onKnow: (personId: string, closeness: 1 | 2 | 3, voiceNote?: string, level?: 1 | 2 | 3 | 4 | 5) => void;
  onUnknow: (personId: string) => void;
  onDismiss: (personId: string) => void;
  onFocus: (dId: string) => void;
  onFindPaths: () => void;
  onRetry: () => void;
  onLoadRejected: () => Promise<RejectedEdge[]>;
  onNewGoal: () => void;
  onChangeGoal?: (goal: string) => void;          // the top bar's goal field: search again for an edited goal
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
  // One label throughout, so the button never reads as a different action; the count says who.
  return s.ranking ? "Finding your path…" : "Show me my path";
}

export function OrbitScreen({ s, h }: { s: UIState; h: OrbitHandlers }) {
  // The list's target filter; picking one also makes it the focus for a no-path plan.
  const [only, setOnly] = useState<string | undefined>();
  const onOnly = (d?: string) => { setOnly(d); if (d) h.onFocus(d); };
  const target = s.targets.find(t => t.person.id === (only ?? s.focusD)) ?? s.targets[0];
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
        onKnow={(c, note, level) => h.onKnow(openId, c, note, level)} onRemove={() => h.onUnknow(openId)}
        onDismiss={() => h.onDismiss(openId)} onClose={closePopover} />
    );
  })() : null;

  const findButton = (cls: string) => (
    <button type="button" onClick={h.onFindPaths} disabled={s.ranking || !s.runId} data-find className={`btn btn-primary ${cls}`}>
      {s.ranking && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
      {findLabel(s)}
      {!s.ranking && Object.keys(s.knows).length > 0 && <span className="count count-on" aria-label={`${Object.keys(s.knows).length} tapped`}>{Object.keys(s.knows).length}</span>}
    </button>
  );

  return (
    <div className="run min-h-dvh pb-32">
      <MiniBackdrop />
      <h1 className="sr-only">Tap the people you know</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal} onGoal={h.onChangeGoal} />
      <Progress s={s} />

      <main className="run-col run-col-wide flex flex-col gap-6 pt-6 lg:pt-8">
        {!s.targets.length && <SpecLine s={s} />}

        {s.connectionLost && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-ctl bg-warn-soft px-4 py-3 text-[15px] font-medium text-warn">
            Connection lost.
            <button type="button" className="btn btn-outline btn-sm" onClick={h.onRetry}>Retry</button>
          </div>
        )}

        {s.targets.length ? (
          <>
            <section aria-label="Your paths" className="card flex min-w-0 flex-col gap-3 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="run-h2">{s.ranking ? "Ranking your warmest paths…" : "Your paths"}</h2>
              </div>
              <PathsGraph targets={s.targets} people={s.people} near={s.near} edges={s.edges} knows={s.knows} onPerson={open} />
            </section>
            <section aria-label="People around them" className="card flex min-w-0 flex-col gap-4 p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 className="run-h2">Tap anyone you know</h2>
              </div>
              <PeopleList targets={s.targets} people={s.people} near={s.near} edges={s.edges} knows={s.knows}
                suggested={s.suggested} dismissed={s.dismissed} loading={!s.researchDone}
                only={only} onOnly={onOnly} onPerson={open} />
            </section>
          </>
        ) : (
          <section aria-label="Orbit" className="card flex min-w-0 flex-col"><Waiting s={s} /></section>
        )}

        {/* Everything else folds away: one quiet row each, opened only when wanted. */}
        <div className="flex flex-col gap-2">
          {target && !s.ranking && (
            <Fold title="Help us find more" meta="Each one can open a warmer path" open={!!target.person.org && s.researchDone && !byD[dId!]}>
              <Boosters key={dId} targetName={target.person.name} org={target.person.org}
                showKnowAnyone={!!target.person.org && s.researchDone && !byD[dId!]}
                onKnowName={h.onKnowName && (name => h.onKnowName!(dId!, name))}
                onMutuals={h.onMutuals && (image => h.onMutuals!(dId!, image))}
                onConnections={h.onConnections} />
            </Fold>
          )}
          {/* No buttons in the summary row (clicks there toggle the fold): the counter, with its
              rejected-links list, sits in the body. */}
          <Fold title="Sources checked" meta={<Meta parts={[`${s.stats?.pagesRead ?? 0} pages read`, `${s.stats?.edgesVerified ?? 0} links verified`]} />}>
            <div className="mb-4"><HonestyCounter stats={s.stats} people={s.people} loadRejected={h.onLoadRejected} /></div>
            <ResearchFeed lines={s.feed} />
          </Fold>
        </div>
      </main>

      {/* The next action is always in reach, pinned to the bottom. With nobody tapped it plans a
          way in (the fallback); each tap turns it into your path through them. */}
      {/* One dock, always the same parts: on the first tap the button slides into the corner and
          who you know fades in beside it (CSS transitions on .has-taps), and back again at zero. */}
      <div className={`run-dock ${taps ? "has-taps" : ""}`}>
        <div className="dock-row">
          <p className="dock-known" aria-hidden={!taps}>
            <span className="block truncate font-semibold">{taps} {taps === 1 ? "person" : "people"} you know</span>
            <span className="block truncate text-[14px] text-muted">{knownIds.map(id => firstName(s.people[id]?.name)).join(", ")}</span>
          </p>
          {findButton("dock-find")}
        </div>
      </div>
      {popover}
    </div>
  );
}

const RESEARCH: StepId[] = ["profile", "spec", "targets", "orbit"];

// A calm progress line under the top bar while research runs: one label and a thin bar. The
// bar eases to each step with GSAP.
function Progress({ s }: { s: UIState }) {
  const bar = useRef<HTMLDivElement>(null);
  const show = !(s.researchDone && !s.ranking);
  const done = RESEARCH.filter(k => s.steps[k] && s.steps[k]!.status !== "running").length;
  const width = `${Math.max(8, (done / RESEARCH.length) * 100)}%`;
  useGSAP(() => {
    if (!bar.current || s.ranking) return;
    if (reducedMotion()) { gsap.set(bar.current, { width }); return; }
    gsap.to(bar.current, { width, duration: 0.6, ease: EASE });
  }, { dependencies: [width, s.ranking, show] });
  if (!show) return null;
  const label = runningStep(s) ?? (s.ranking ? "Ranking paths" : "Starting");
  return (
    <div className="page pt-4" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-4 text-[14px]">
        <span className="font-medium">{label}…</span>
        {!s.ranking && <span className="tabular-nums text-muted">Step {Math.min(done + 1, RESEARCH.length)} of {RESEARCH.length}</span>}
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-soft" aria-hidden>
        {s.ranking
          ? <div className="indeterminate h-full w-2/5 rounded-full bg-ink" />
          : <div ref={bar} className="h-full w-[8%] rounded-full bg-ink" />}
      </div>
    </div>
  );
}

function SpecLine({ s }: { s: UIState }) {
  if (!s.spec) return (
    <div className="flex gap-3" aria-hidden>
      {[0, 1, 2].map(i => <span key={i} className="skeleton h-[70px] w-[240px] shrink-0 !rounded-card" />)}
    </div>
  );
  return (
    <div className="rise flex min-h-[70px] flex-wrap items-center gap-x-2 gap-y-1 text-[15px]">
      <span className="text-muted">Looking for</span>
      <span className="font-medium">{s.spec.roles.slice(0, 3).join(", ")}</span>
      {s.spec.exampleOrgs.length > 0 && <span className="text-muted">at places like {s.spec.exampleOrgs.slice(0, 3).join(", ")}</span>}
    </div>
  );
}

function Waiting({ s }: { s: UIState }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center" role="status">
      <div className="relative h-[200px] w-[200px]" aria-hidden>
        <span className="absolute inset-0 rounded-full border border-dashed border-line" />
        <span className="absolute inset-10 rounded-full border border-dashed border-line" />
        <span className="skeleton absolute inset-[72px] !rounded-full" />
      </div>
      <div>
        <p className="text-[18px] font-semibold">{runningStep(s) ?? "Starting"}…</p>
        <p className="mx-auto mt-1 max-w-sm text-[15px] text-muted">People appear here as each link is checked against a public page.</p>
      </div>
    </div>
  );
}
