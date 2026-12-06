"use client";
// The Results screen (06 § Screens → Results, #20): one calm column. The ranked paths, then
// what to say for the chosen one (open) and its Path Card (folded). With no paths, the
// earn-a-link plan.
import type { MessageField, UIState } from "@/app/state";
import { msgKey } from "@/app/state";
import { firstName } from "@/lib/client/labels";
import { PathItem } from "../PathItem";
import { MessagePanel } from "../MessagePanel";
import type { RegenStatus } from "../MessagePanel";
import { CardPanel } from "../CardPanel";
import { FallbackPlan } from "../FallbackPlan";
import { useRef } from "react";
import { NewGoal } from "../NewGoal";
import { TopBar } from "../Brand";
import { OutreachSteps } from "../OutreachSteps";
import { Fold } from "../Fold";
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
  const path = s.paths.find(p => p.id === s.selectedPathId) ?? s.paths[0];
  const key = path ? msgKey(path.id, s.style) : "";
  const msgs = path ? s.messages[key] : undefined;
  const b = path && path.kind !== "known" ? s.people[path.nodes[1]] : undefined;
  const d = path ? s.people[path.nodes.at(-1)!] : undefined;
  const bName = b ? firstName(b.name) : undefined;
  const dName = firstName(d?.name);
  const list = useRef<HTMLOListElement>(null);
  useStaggerIn(list, ":scope > li", [s.paths.length], { opacity: 0, y: 16 });

  return (
    <div className="run min-h-dvh pb-16">
      <MiniBackdrop />
      <h1 className="sr-only">Your intro paths</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal} onGoal={h.onChangeGoal}>
        <button type="button" onClick={h.onBack} className="btn btn-outline btn-sm">Tap more people</button>
        <NewGoal onClick={h.onNewGoal} className="max-sm:hidden" />
      </TopBar>

      {!path ? (
        <main className="page pt-8 sm:pt-12">
          <FallbackPlan fallback={s.fallback} targets={s.targets} people={s.people} ranking={s.ranking} onTryTarget={h.onTryTarget} onBack={h.onBack} />
        </main>
      ) : (
        <main className="run-col pt-8 lg:pt-12">
          <div className="mb-6">
            <h2 className="run-h1">Your best {s.paths.length === 1 ? "path" : `${s.paths.length} paths`}</h2>
            <p className="mt-2 text-[16px] text-muted">
              {b ? <>Start with <span className="text-ink">{firstName(b.name)}</span>. Your message and a Path Card they can vouch on are below.</>
                 : <>You can reach <span className="text-ink">{dName}</span> directly. Your opener is below.</>}
            </p>
          </div>
          <section aria-label="Paths" className="min-w-0">
            <ol ref={list} className="flex flex-col gap-3">
              {s.paths.map((p, i) => (
                <li key={p.id} className="flex">
                  <PathItem path={p} people={s.people} knows={s.knows} rank={i + 1} selected={p.id === path.id} onSelect={() => h.onSelect(p.id)} />
                </li>
              ))}
            </ol>
          </section>

          <OutreachSteps bName={bName} dName={dName} cardMade={!!s.cards[path.id]} />
          <div className="mt-4 flex min-w-0 flex-col gap-2">
            <Fold title={bName ? `Your messages: ask ${bName}, the note they forward to ${dName}` : `Your opener for ${dName}`} meta={undefined} open>
              <MessagePanel key={path.id} messages={msgs} bName={bName} dName={dName} style={s.style} regen={regen[key]} ranking={s.ranking}
                onStyle={h.onStyle} onRegenerate={tone => h.onRegenerate(path.id, tone)} onEdit={(f, v) => h.onEdit(path.id, f, v)} />
            </Fold>
            <Fold title={bName ? `Path Card: the link you send ${bName}` : "Path Card"} meta={bName ? `${bName} vouches on it, then sends it to ${dName}` : `A page ${dName} can open`} open>
              <CardPanel key={`card-${path.id}`} card={s.cards[path.id]} sendTo={bName ?? dName} statusError={cardError}
                onCreate={() => h.onCreateCard(path.id)} />
            </Fold>
          </div>
        </main>
      )}
    </div>
  );
}
