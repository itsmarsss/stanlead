"use client";
// The targets (06 § Components → TargetTabs): name · org · match % (the fit score), a "named"
// badge, and a dot when you've tapped someone near that target. Arrow keys move between tabs.
import { useRef } from "react";
import type { Target } from "@/lib/types";
import { pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";

export function TargetTabs({ targets, focusD, knowsByD, onFocus }: {
  targets: Target[]; focusD?: string; knowsByD: Record<string, number>; onFocus: (dId: string) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (i: number) => {
    const n = (i + targets.length) % targets.length;
    refs.current[n]?.focus();
    onFocus(targets[n].person.id);
  };
  return (
    <div role="tablist" aria-label="People who can say yes" className="-mx-1 flex min-w-0 gap-2.5 overflow-x-auto px-1 pb-1.5 pt-0.5">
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
            className={`rise relative flex min-w-[220px] max-w-[300px] shrink-0 items-center gap-3 rounded-full py-1.5 pl-1.5 pr-4 text-left transition ${on
              ? "bg-ink text-white shadow-card" : "bg-surface text-ink shadow-card ring-1 ring-line hover:ring-ink/40"}`}>
            <Avatar name={t.person.name} photoUrl={t.person.photoUrl}
              className={`h-11 w-11 rounded-full text-[15px] font-bold ${on ? "bg-white/15 text-white" : "bg-soft text-ink/80"}`} />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[16px] font-bold">{t.person.name}</span>
                {t.named && <span className={`rounded-full px-1.5 text-[11px] font-bold uppercase tracking-wide ${on ? "bg-white/15 text-white" : "bg-soft text-muted"}`}>named</span>}
              </span>
              <span className={`truncate text-[14px] ${on ? "text-white/75" : "text-muted"}`}>
                {t.person.org ?? t.person.headline ?? ""}{(t.person.org ?? t.person.headline) ? " · " : ""}<span className={`font-semibold ${on ? "text-white" : "text-ink"}`}>{pct(t.fit)} match</span>
              </span>
            </span>
            {taps > 0 && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent ring-2 ring-white" role="img" aria-label={`${taps} tapped near ${t.person.name}`} />}
          </button>
        );
      })}
    </div>
  );
}
