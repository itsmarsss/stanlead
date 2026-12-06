"use client";
// The targets (06 § Components → TargetTabs): name · org · match % (the fit score), a "named"
// badge, and a dot when you've tapped someone near that target. Arrow keys move between tabs.
import { useRef } from "react";
import type { Target } from "@/lib/types";
import { pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { useStaggerIn } from "./motion";
import { Meta } from "./Meta";

export function TargetTabs({ targets, focusD, knowsByD, onFocus }: {
  targets: Target[]; focusD?: string; knowsByD: Record<string, number>; onFocus: (dId: string) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const list = useRef<HTMLDivElement>(null);
  useStaggerIn(list, "[role=tab]", [targets.length], { opacity: 0, y: 8 });
  const move = (i: number) => {
    const n = (i + targets.length) % targets.length;
    refs.current[n]?.focus();
    onFocus(targets[n].person.id);
  };
  return (
    <div ref={list} role="tablist" aria-label="People who can say yes" className="-mx-1 flex min-w-0 gap-4 overflow-x-auto px-1 pb-2 pt-1 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:overflow-visible">
      {targets.map((t, i) => {
        const id = t.person.id;
        const on = id === focusD;
        const taps = knowsByD[id] ?? 0;
        return (
          <button key={id} ref={el => { refs.current[i] = el; }} type="button" role="tab" aria-selected={on}
            tabIndex={on ? 0 : -1} data-target={id}
            onClick={() => onFocus(id)}
            onKeyDown={e => {
              if (e.key === "ArrowRight") { e.preventDefault(); move(i + 1); }
              if (e.key === "ArrowLeft") { e.preventDefault(); move(i - 1); }
            }}
            className={`relative flex w-[260px] shrink-0 items-center lg:w-auto gap-3 rounded-card border-[2.5px] border-ink p-3 text-left transition duration-200 ${on
              ? "bg-cream shadow-[4px_5px_0_var(--ink)] -translate-y-0.5" : "bg-cream/70 hover:-translate-y-0.5 hover:bg-cream"}`}>
            <Avatar name={t.person.name} photoUrl={t.person.photoUrl}
              className={`h-11 w-11 rounded-full border-2 border-ink text-[15px] font-bold ${on ? "bg-accent text-white" : "bg-paper text-ink"}`} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="flex items-center gap-1.5">
                <span className="truncate font-display text-[17px] font-extrabold">{t.person.name}</span>
                {t.named && <span className="rounded px-1.5 text-[12px] font-medium text-muted ring-1 ring-line">named</span>}
              </span>
              <span className="truncate text-[14px] text-muted">
                {t.person.org ?? t.person.headline ?? ""}{(t.person.org ?? t.person.headline) ? ", " : ""}<span className="text-ink">{pct(t.fit)} match</span>
              </span>
            </span>
            {taps > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" role="img" aria-label={`${taps} tapped near ${t.person.name}`} />}
          </button>
        );
      })}
    </div>
  );
}
