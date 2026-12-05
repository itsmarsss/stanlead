"use client";
// The Path Card's progress (06 § Components → Ladder): Found → Confirmed → Vouched → Accepted.
// Rungs reached get a check; the current rung is the accent and pops when it climbs.
import type { Rung } from "@/lib/types";

export const RUNGS: { id: Rung; label: string }[] = [
  { id: "found", label: "Found" }, { id: "confirmed", label: "Confirmed" },
  { id: "vouched", label: "Vouched" }, { id: "accepted", label: "Accepted" },
];

export function Ladder({ rung, vouch }: { rung: Rung; vouch?: { level: string; hasAudio: boolean; at: number } }) {
  const at = RUNGS.findIndex(r => r.id === rung);
  return (
    <div>
      <ol aria-label="Path Card progress" className="flex items-center gap-1.5">
        {RUNGS.map((r, i) => {
          const done = i < at, current = i === at;
          return (
            <li key={r.id} className="flex items-center gap-1.5" aria-current={current ? "step" : undefined}>
              {i > 0 && <span aria-hidden className={`h-0.5 w-5 rounded ${i <= at ? "bg-ink" : "bg-line"}`} />}
              <span key={current ? `${r.id}-now` : r.id}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold ${current
                  ? "chip-in bg-accent text-white" : done ? "bg-[#F1F1EE] text-ink" : "border border-dashed border-line text-muted"}`}>
                {(done || current) && <span aria-hidden>✓</span>}{r.label}
              </span>
            </li>
          );
        })}
      </ol>
      {vouch && (
        <p className="mt-1.5 text-sm text-muted">
          Vouched: <span className="font-semibold text-ink">{vouch.level.replace("_", " ")}</span>{vouch.hasAudio ? " · with a voice note" : ""}
        </p>
      )}
    </div>
  );
}
