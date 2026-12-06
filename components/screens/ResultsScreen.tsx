"use client";
// The Results screen (06 § Screens → Results, #20): the ranked paths on the left (5/12), the
// messages and the Path Card in a sticky panel on the right (7/12). With no paths, the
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
import { TopBar } from "../Brand";
import { Bubble } from "../talk/TalkScene";
import { Npc } from "../talk/Npc";
import { useStaggerIn } from "../motion";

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
  const list = useRef<HTMLOListElement>(null);
  useStaggerIn(list, ":scope > li", [s.paths.length], { opacity: 0, y: 16 });

  return (
    <div className="min-h-dvh pb-16">
      <h1 className="sr-only">Your intro paths</h1>
      <TopBar goal={s.goal} onHome={h.onNewGoal}>
        <button type="button" onClick={h.onBack} className="btn btn-outline btn-sm">Tap more people</button>
        <button type="button" onClick={h.onNewGoal} className="btn btn-ghost btn-sm max-sm:hidden">New goal</button>
      </TopBar>

      {!path ? (
        <main className="page pt-8 sm:pt-12">
          <FallbackPlan fallback={s.fallback} targets={s.targets} people={s.people} ranking={s.ranking} onTryTarget={h.onTryTarget} onBack={h.onBack} />
        </main>
      ) : (
        <main className="page pt-6 lg:pt-8">
          <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-2">
            <h2 className="font-display text-[28px] font-extrabold leading-tight">
              Your best {s.paths.length === 1 ? "path" : `${s.paths.length} paths`}
            </h2>
            {/* The guide sums it up (D34). */}
            <div className="flex min-w-0 max-w-[560px] flex-1 basis-[300px] items-start gap-1 [&_.talk-bubble]:!px-5 [&_.talk-bubble]:!pb-4 [&_.talk-bubble]:!pt-5 [&_.talk-name]:!text-[13px] [&_.talk-text]:!min-h-0 [&_.talk-text]:!text-[17px]">
              <Npc talking={false} emote={s.paths.length} className="mt-3 w-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <Bubble speaker="Bridge" lineId="results-line" stepKey={`${s.paths.length}:${path.id}`}
                  line={b ? `Start with **${firstName(b.name)}.** I wrote what to say, and a Path Card they can vouch on.` : `You can reach **${dName}** directly. I wrote the opener.`} />
              </div>
            </div>
          </div>
          <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
          <section aria-label="Paths" className="min-w-0">
            <ol ref={list} className="flex flex-col gap-4">
              {s.paths.map((p, i) => (
                <li key={p.id} className="flex">
                  <PathItem path={p} people={s.people} knows={s.knows} rank={i + 1} selected={p.id === path.id} onSelect={() => h.onSelect(p.id)} />
                </li>
              ))}
            </ol>
          </section>

          <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-[104px]">
            <MessagePanel key={path.id} messages={msgs} bName={bName} dName={dName} style={s.style} regen={regen[key]} ranking={s.ranking}
              onStyle={h.onStyle} onRegenerate={tone => h.onRegenerate(path.id, tone)} onEdit={(f, v) => h.onEdit(path.id, f, v)} />
            <CardPanel key={`card-${path.id}`} card={s.cards[path.id]} sendTo={bName ?? dName} statusError={cardError}
              onCreate={() => h.onCreateCard(path.id)} />
          </div>
          </div>
        </main>
      )}
    </div>
  );
}
