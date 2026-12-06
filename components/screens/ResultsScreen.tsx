"use client";
// The Results screen (06 § Screens → Results, #20): the ranked paths on the left (40%), the
// messages and the Path Card on the right (60%). With no paths, the earn-a-link plan.
import type { MessageField, UIState } from "@/app/state";
import { msgKey } from "@/app/state";
import { firstName } from "@/lib/client/labels";
import { PathItem } from "../PathItem";
import { MessagePanel } from "../MessagePanel";
import type { RegenStatus } from "../MessagePanel";
import { CardPanel } from "../CardPanel";
import { FallbackPlan } from "../FallbackPlan";
import { TopBar } from "../Brand";

export type ResultsHandlers = {
  onSelect: (id: string) => void;
  onStyle: (style: "mine" | "generic") => void;
  onEdit: (pathId: string, field: MessageField, value: string) => void;
  onBack: () => void;
  onNewGoal: () => void;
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

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      <h1 className="sr-only">Your intro paths</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal}>
        <button type="button" onClick={h.onBack} className="btn btn-outline btn-sm">
          <span aria-hidden>←</span> Tap more people
        </button>
        <button type="button" onClick={h.onNewGoal} className="btn btn-ghost btn-sm max-sm:hidden">New goal</button>
      </TopBar>

      {!path ? (
        <main className="flex-1 overflow-y-auto px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
          <FallbackPlan fallback={s.fallback} targets={s.targets} people={s.people} ranking={s.ranking} onTryTarget={h.onTryTarget} onBack={h.onBack} />
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-4 sm:px-6 lg:flex-row">
          <section aria-label="Paths" className="flex min-h-0 flex-col gap-3 lg:w-2/5 lg:shrink-0">
            <h2 className="flex flex-wrap items-baseline gap-x-2 font-display text-[26px] font-extrabold leading-tight">
              Your best {s.paths.length === 1 ? "path" : `${s.paths.length} paths`}
              <span className="font-sans text-[15px] font-medium text-muted">via people you know</span>
            </h2>
            <ol className="-mx-1 flex min-h-0 flex-col gap-3 overflow-y-auto px-1 pb-2 pt-0.5">
              {s.paths.map((p, i) => (
                <li key={p.id}>
                  <PathItem path={p} people={s.people} knows={s.knows} rank={i + 1} selected={p.id === path.id} onSelect={() => h.onSelect(p.id)} />
                </li>
              ))}
            </ol>
          </section>

          <div className="flex min-w-0 flex-1 flex-col gap-4 lg:min-h-0">
            <MessagePanel key={path.id} messages={msgs} bName={bName} dName={dName} style={s.style} regen={regen[key]} ranking={s.ranking}
              onStyle={h.onStyle} onRegenerate={tone => h.onRegenerate(path.id, tone)} onEdit={(f, v) => h.onEdit(path.id, f, v)} />
            <CardPanel key={`card-${path.id}`} card={s.cards[path.id]} sendTo={bName ?? dName} statusError={cardError}
              onCreate={() => h.onCreateCard(path.id)} />
          </div>
        </main>
      )}
    </div>
  );
}
