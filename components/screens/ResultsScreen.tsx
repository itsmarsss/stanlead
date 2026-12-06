"use client";
// The Results screen (06 § Screens → Results, #20): one calm column. The ranked paths, then
// what to say for the chosen one (open) and its Path Card (folded). With no paths, the
// earn-a-link plan.
import type { MessageField, UIState } from "@/app/state";
import { msgKey } from "@/app/state";
import { shownPaths } from "@/lib/client/people-list";
import { firstName } from "@/lib/client/labels";
import { PathItem } from "../PathItem";
import { MessagePanel } from "../MessagePanel";
import type { RegenStatus } from "../MessagePanel";
import { CardPanel } from "../CardPanel";
import { FallbackPlan } from "../FallbackPlan";
import { useRef, useState } from "react";
import { NewGoal } from "../NewGoal";
import { TopBar } from "../Brand";
import { OutreachSteps } from "../OutreachSteps";
import { MiniBackdrop } from "../MiniBackdrop";
import { useStaggerIn } from "../motion";

export type ResultsHandlers = {
  onSelect: (id: string) => void;
  onStyle: (style: "mine" | "generic") => void;
  onEdit: (pathId: string, field: MessageField, value: string) => void;
  onBack: () => void;
  onNewGoal: () => void;
  onChangeGoal?: (goal: string) => void;          // the top bar's goal field: search again for an edited goal
  onRegenerate: (pathId: string, tone: "casual" | "formal") => void;
  onCreateCard: (pathId: string) => Promise<void>;
  onTryTarget: (dId: string) => void;
};

export function ResultsScreen({ s, h, regen, cardError }: {
  s: UIState; h: ResultsHandlers;
  regen: Record<string, RegenStatus>;            // by message key
  cardError?: string;
}) {
  const paths = shownPaths(s.paths);
  // Nothing is open until you pick a path; then its outreach (steps, messages, Path Card) opens
  // inside it. Picking it again closes it.
  const [opened, setOpened] = useState<string | undefined>();
  const path = paths.find(p => p.id === opened);
  const pick = (id: string) => { setOpened(o => (o === id ? undefined : id)); h.onSelect(id); };
  const key = path ? msgKey(path.id, s.style) : "";
  const msgs = path ? s.messages[key] : undefined;
  const b = path && path.kind !== "known" ? s.people[path.nodes[1]] : undefined;
  const d = path ? s.people[path.nodes.at(-1)!] : undefined;
  const bName = b ? firstName(b.name) : undefined;
  const dName = firstName(d?.name);
  const list = useRef<HTMLOListElement>(null);
  useStaggerIn(list, ":scope > li", [paths.length], { opacity: 0, y: 16 });
  const best = Math.min(paths.length, 3);

  return (
    <div className="run min-h-dvh pb-16">
      <MiniBackdrop />
      <h1 className="sr-only">Your intro paths</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal} onGoal={h.onChangeGoal}>
        <button type="button" onClick={h.onBack} className="btn btn-outline btn-sm">Tap more people</button>
        <NewGoal onClick={h.onNewGoal} className="max-sm:hidden" />
      </TopBar>

      {!paths.length ? (
        <main className="page pt-8 sm:pt-12">
          <FallbackPlan fallback={s.fallback} targets={s.targets} people={s.people} ranking={s.ranking} onTryTarget={h.onTryTarget} onBack={h.onBack} />
        </main>
      ) : (
        <main className="run-col pt-8 lg:pt-12">
          <div className="mb-6">
            <h2 className="run-h1">Your best {best === 1 ? "path" : `${best} paths`}</h2>
            <p className="mt-2 text-[16px] text-muted">Pick one to see your messages and Path Card.</p>
          </div>
          <section aria-label="Paths" className="min-w-0">
            <ol ref={list} className="flex flex-col gap-3">
              {paths.map((p, i) => (
                <li key={p.id} className={`path-li flex flex-col ${p.id === opened ? "open" : ""}`}>
                  {i === 3 && <p className="mb-2 mt-3 text-[14px] font-medium text-muted">Through others you tapped</p>}
                  <PathItem path={p} people={s.people} knows={s.knows} rank={i + 1} selected={p.id === opened} onSelect={() => pick(p.id)} />
                  {path && p.id === path.id && (
                    <div className="path-open">
                      <OutreachSteps bName={bName} dName={dName} cardMade={!!s.cards[path.id]} />
                      <MessagePanel key={path.id} messages={msgs} bName={bName} dName={dName} style={s.style} regen={regen[key]} ranking={s.ranking}
                        onStyle={h.onStyle} onRegenerate={tone => h.onRegenerate(path.id, tone)} onEdit={(f, v) => h.onEdit(path.id, f, v)} />
                      <CardPanel key={`card-${path.id}`} card={s.cards[path.id]} sendTo={bName ?? dName} statusError={cardError}
                        onCreate={() => h.onCreateCard(path.id)} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </main>
      )}
    </div>
  );
}
