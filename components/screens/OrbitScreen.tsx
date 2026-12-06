"use client";
// The Orbit screen (06 § Screens → Orbit, #19): a sticky top bar with the goal, a calm progress
// line while research runs, the target tabs, then the orbit beside a sticky action panel (who
// you know, Find my path, the honesty counter). Below, two equal cards: the boosters and the
// sources checked. On phones Find my path sits in a bar pinned to the bottom. Tapping a chip
// opens the KnowPopover.
import { useRef, useState } from "react";
import type { UIState } from "@/app/state";
import type { Connection, Edge, RejectedEdge, StepId } from "@/lib/types";
import { edgesBetween, firstName } from "@/lib/client/labels";
import { OrbitView } from "../OrbitView";
import { TargetTabs } from "../TargetTabs";
import { HonestyCounter } from "../HonestyCounter";
import { ResearchFeed } from "../ResearchFeed";
import { KnowPopover } from "../KnowPopover";
import { Bubble } from "../talk/TalkScene";
import { Npc } from "../talk/Npc";
import { Boosters } from "../Boosters";
import { TopBar } from "../Brand";
import { gsap, reducedMotion, useCountUp, useGSAP, useStaggerIn, EASE } from "../motion";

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

  const nearCount = dId ? (s.near[dId] ?? []).length : 0;
  const findButton = (cls: string) => (
    <button type="button" onClick={h.onFindPaths} disabled={s.ranking || !s.runId} data-find className={`btn btn-primary ${cls}`}>
      {s.ranking && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
      {findLabel(s)}
    </button>
  );

  return (
    <div className="min-h-dvh pb-28 lg:pb-16">
      <h1 className="sr-only">Tap the people you know</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal}>
        <button type="button" onClick={h.onNewGoal} className="btn btn-ghost btn-sm">New goal</button>
      </TopBar>
      <Progress s={s} />

      <main className="page flex flex-col gap-8 pt-6 lg:pt-8">
        <div>
          {s.targets.length
            ? <TargetTabs targets={s.targets} focusD={dId} knowsByD={byD} onFocus={h.onFocus} />
            : <SpecLine s={s} />}
        </div>

        {s.connectionLost && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-ctl bg-warn-soft px-4 py-3 text-[15px] font-medium text-warn">
            Connection lost.
            <button type="button" className="btn btn-outline btn-sm" onClick={h.onRetry}>Retry</button>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="font-display text-[24px] font-extrabold">Tap anyone you know</h2>
            {Object.values(s.suggested).length > 0 && (
              <span className="flex items-center gap-2 text-[14px] text-muted">
                <span className="h-2.5 w-2.5 rounded-full bg-surface shadow-[0_0_0_2px_var(--accent-soft),0_0_6px_rgb(214_31_105/.5)]" aria-hidden />
                Glow = you may know them
              </span>
            )}
          </div>
          <section aria-label="Orbit" className="card relative flex min-w-0 flex-col overflow-hidden max-[899px]:p-4 min-[900px]:h-[max(520px,min(680px,calc(100dvh-280px)))]">
            {target ? (
              <>
                <OrbitView target={target} people={s.people} near={s.near[target.person.id] ?? []} edges={s.edges}
                  knows={s.knows} suggested={s.suggested} dismissed={s.dismissed} loading={!s.researchDone}
                  onChip={open} onCentre={() => open(target.person.id)} />
                {!nearCount && (
                  s.researchDone
                    ? <p className="pointer-events-none text-center text-[15px] text-muted min-[900px]:absolute min-[900px]:bottom-6 min-[900px]:inset-x-0 max-[899px]:py-6">No one found around {firstName(target.person.name)}. Try another target.</p>
                    : <ListSkeleton className="min-[900px]:hidden" />
                )}
              </>
            ) : <Waiting s={s} />}
          </section>
          </div>

          {/* The action panel: sticky beside the orbit on desktop; a bottom bar on phones. */}
          <aside aria-label="Your taps" className="card-raised hidden flex-col gap-5 p-6 lg:sticky lg:top-[104px] lg:mt-[46px] lg:flex">
            <h2 className="font-display text-[22px] font-extrabold">{taps ? <>You know <TapCount n={taps} /></> : "Who do you know?"}</h2>
            {/* The guide keeps talking here (D34): one line that changes with what you've done. */}
            <div className="-mt-2 flex items-start gap-1 [&_.talk-bubble]:!px-5 [&_.talk-bubble]:!pb-5 [&_.talk-bubble]:!pt-6 [&_.talk-name]:!text-[13px] [&_.talk-text]:!min-h-0 [&_.talk-text]:!text-[17px]">
              <Npc talking={false} emote={taps} className="mt-5 w-12 shrink-0" />
              <div className="min-w-0 flex-1">
                <Bubble speaker="Bridge" lineId="orbit-line" stepKey={`${s.ranking}:${taps > 0}`}
                  line={s.ranking ? "Ranking the **warmest paths…**" : taps ? "Nice. I'll find the **warmest path** through them." : "Tap anyone **you know** in the orbit."} />
              </div>
            </div>
            {s.ranking ? <PathSkeleton /> : <YouKnow s={s} knownIds={knownIds} open={open} />}
            {findButton("btn-lg w-full")}
            <div className="border-t-[2.5px] border-dashed border-ink/30 pt-4">
              <HonestyCounter stats={s.stats} people={s.people} loadRejected={h.onLoadRejected} />
            </div>
          </aside>
        </div>

        <div className="lg:hidden">
          <HonestyCounter stats={s.stats} people={s.people} loadRejected={h.onLoadRejected} />
        </div>

        <div className={`grid gap-8 ${target && !s.ranking ? "md:grid-cols-2" : ""}`}>
          {target && !s.ranking && (
            <Boosters key={dId} targetName={target.person.name} org={target.person.org}
              showKnowAnyone={!!target.person.org && s.researchDone && !byD[dId!]}
              onKnowName={h.onKnowName && (name => h.onKnowName!(dId!, name))}
              onMutuals={h.onMutuals && (image => h.onMutuals!(dId!, image))}
              onConnections={h.onConnections} />
          )}
          <ResearchFeed lines={s.feed} />
        </div>
      </main>

      {/* Phones and tablets: the next action is always in reach. */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 lg:hidden">
        <div className="mx-auto flex max-w-2xl items-center gap-4">
          {taps > 0 && (
            <p className="min-w-0 flex-1 truncate text-[15px]">
              <span className="font-semibold">You know {taps}</span>
              <span className="block truncate text-[14px] text-muted">{knownIds.map(id => firstName(s.people[id]?.name)).join(", ")}</span>
            </p>
          )}
          {findButton(taps ? "shrink-0" : "w-full")}
        </div>
      </div>
      {popover}
    </div>
  );
}

const RESEARCH: StepId[] = ["profile", "spec", "targets", "orbit"];

function TapCount({ n }: { n: number }) {
  return <span className="tabular-nums">{useCountUp(n, 0.3)}</span>;
}

// While paths are ranked: the shape of the path cards that are coming.
function PathSkeleton() {
  const ref = useRef<HTMLUListElement>(null);
  useStaggerIn(ref, "li", []);
  return (
    <ul ref={ref} className="flex flex-col gap-3" aria-hidden>
      {[0, 1, 2].map(i => (
        <li key={i} className="rounded-ctl border border-line p-4">
          <span className="skeleton block h-3 w-12" />
          <span className="skeleton mt-2 block h-5" style={{ width: `${85 - i * 12}%` }} />
          <span className="skeleton mt-3 block h-3 w-2/5" />
        </li>
      ))}
    </ul>
  );
}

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

function ListSkeleton({ className = "" }: { className?: string }) {
  return (
    <ul className={`flex flex-col gap-3 ${className}`} aria-hidden>
      {[0, 1, 2, 3].map(i => (
        <li key={i} className="flex items-center gap-3"><span className="skeleton h-11 w-11 !rounded-full" /><span className="flex flex-1 flex-col gap-2"><span className="skeleton h-4 w-1/2" /><span className="skeleton h-3 w-1/3" /></span></li>
      ))}
    </ul>
  );
}

function YouKnow({ s, knownIds, open }: { s: UIState; knownIds: string[]; open: (id: string) => void }) {
  if (!knownIds.length) return null;
  return (
    <ul className="flex flex-col divide-y divide-line rounded-ctl border border-line">
      {knownIds.map(id => (
        <li key={id}>
          <button type="button" onClick={() => open(id)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-[15px] transition hover:bg-soft">
            <span className="truncate font-medium">{s.people[id]?.name ?? id}</span>
            <span className="shrink-0 text-[14px] text-muted">{s.knows[id]?.closeness === 3 ? "Know well" : "Know a bit"}</span>
          </button>
        </li>
      ))}
    </ul>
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
