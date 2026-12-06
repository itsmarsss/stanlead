"use client";
// The Path Card's progress (06 § Components → Ladder): Found → Confirmed → Vouched → Accepted.
// One stepper: a dot per rung on one line, labels underneath. Rungs reached get a check; the
// current rung is the accent and pops when it climbs.
import type { Rung } from "@/lib/types";

export const RUNGS: { id: Rung; label: string }[] = [
  { id: "found", label: "Found" }, { id: "confirmed", label: "Confirmed" },
  { id: "vouched", label: "Vouched" }, { id: "accepted", label: "Accepted" },
];

export function Ladder({ rung, vouch, variant = "chips" }: {
  rung: Rung; vouch?: { level: string; hasAudio: boolean; at: number }; variant?: "chips" | "stepper";
}) {
  const at = RUNGS.findIndex(r => r.id === rung);
  if (variant === "stepper") return <Stepper at={at} />;
  return (
    <div>
      <Stepper at={at} />
      {vouch && (
        <p className="mt-3 text-sm text-muted">
          Vouched: <span className="font-medium text-ink">{vouch.level.charAt(0).toUpperCase() + vouch.level.slice(1).replace("_", " ")}</span>{vouch.hasAudio ? " · with a voice note" : ""}
        </p>
      )}
    </div>
  );
}

// Four equal columns so all four rungs fit at 375 px without scrolling.
function Stepper({ at }: { at: number }) {
  return (
    <ol aria-label="Path Card progress" className="grid grid-cols-4">
      {RUNGS.map((r, i) => {
        const done = i < at, current = i === at;
        return (
          <li key={r.id} aria-current={current ? "step" : undefined} className="relative flex flex-col items-center gap-1.5">
            {i > 0 && <span aria-hidden className={`absolute top-[13px] h-px transition-colors duration-500 ${i <= at ? "bg-accent" : "bg-line"}`}
              style={{ left: "calc(-50% + 18px)", right: "calc(50% + 18px)" }} />}
            <span key={current ? `${r.id}-now` : r.id}
              className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[13px] font-semibold ${current
                ? "chip-in bg-accent text-white" : done ? "bg-accent-soft text-accent-strong" : "border border-line bg-surface text-muted"}`}>
              {done || current ? "✓" : i + 1}
            </span>
            <span className={`text-[13px] ${current ? "font-semibold text-ink" : done ? "text-ink" : "text-muted"}`}>{r.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
