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
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pt-3 sm:px-6">
        <span className="text-lg font-bold tracking-tight">Bridge</span>
        <p className="order-last min-w-0 basis-full truncate text-[17px] sm:order-none sm:basis-0 sm:flex-1" title={s.goal}>
          <span className="text-muted">Goal: </span><span className="font-medium">{s.goal}</span>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={h.onBack} className="rounded-card border border-line bg-surface px-3 py-1.5 text-[15px] font-semibold hover:border-ink/40">
            ← Tap more people
          </button>
          <button type="button" onClick={h.onNewGoal} className="rounded-card px-3 py-1.5 text-[15px] text-muted underline underline-offset-4 hover:text-ink">New goal</button>
        </div>
      </header>

      {!path ? (
        <main className="flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <FallbackPlan fallback={s.fallback} targets={s.targets} people={s.people} ranking={s.ranking} onTryTarget={h.onTryTarget} />
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-3 sm:px-6 lg:flex-row">
          <section aria-label="Paths" className="flex min-h-0 flex-col gap-2 lg:w-2/5 lg:shrink-0">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Your best {s.paths.length === 1 ? "path" : `${s.paths.length} paths`} · through people you know
            </h2>
            <ol className="flex min-h-0 flex-col gap-3 overflow-y-auto pb-1 pr-1">
              {s.paths.map((p, i) => (
                <li key={p.id}>
                  <PathItem path={p} people={s.people} knows={s.knows} rank={i + 1} selected={p.id === path.id} onSelect={() => h.onSelect(p.id)} />
                </li>
              ))}
            </ol>
          </section>

          <div className="flex min-h-[560px] min-w-0 flex-1 flex-col gap-3 lg:min-h-0">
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
