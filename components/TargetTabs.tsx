"use client";
// The targets (06 § Components → TargetTabs): name · org · fit %, a "named" badge, and a dot
// when you've tapped someone near that target. Arrow keys move between tabs.
import { useRef } from "react";
import type { Target } from "@/lib/types";
import { pct } from "@/lib/client/labels";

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
    <div role="tablist" aria-label="People who can say yes" className="flex min-w-0 gap-2 overflow-x-auto pb-1">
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
            className={`rise relative flex min-w-[200px] max-w-[300px] shrink-0 flex-col rounded-card border px-3.5 py-2 text-left transition-colors ${on
              ? "border-ink bg-surface shadow-[0_2px_10px_rgb(0_0_0/.08)]" : "border-line bg-surface/60 hover:border-ink/40"}`}>
            <span className="flex items-center gap-2">
              <span className="truncate text-[17px] font-semibold">{t.person.name}</span>
              {t.named && <span className="rounded-full border border-line px-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">named</span>}
              {taps > 0 && <span className="ml-auto h-2.5 w-2.5 shrink-0 rounded-full bg-accent" aria-label={`${taps} tapped near ${t.person.name}`} />}
            </span>
            <span className="truncate text-sm text-muted">
              {t.person.org ?? t.person.headline ?? ""} · <span className="font-semibold text-ink">fit {pct(t.fit)}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
