// Bridge's mark and the app's top bar (D32). The mark is an arch between two dots: you, the
// person who can say yes, and the friend in between.
import type { ReactNode } from "react";

export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="18" fill="var(--accent)" />
      <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="14" cy="44" r="5.5" fill="#fff" />
      <circle cx="50" cy="44" r="5.5" fill="#fff" />
    </svg>
  );
}

export function Logo({ sub, onClick }: { sub?: string; onClick?: () => void }) {
  const inner = (
    <>
      <Mark className="h-8 w-8 shrink-0" />
      <span className="font-display text-[20px] font-extrabold tracking-tight">Bridge</span>
      {sub && <span className="hidden text-[15px] font-medium text-muted sm:inline">{sub}</span>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} aria-label="Bridge: new goal" className="flex shrink-0 items-center gap-2 rounded-full">{inner}</button>
    : <span className="flex shrink-0 items-center gap-2">{inner}</span>;
}

// The top bar on Orbit and Results: the logo, the goal as a pill, and the screen's actions.
export function TopBar({ goal, onHome, children }: { goal: string; onHome: () => void; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-3 sm:px-6">
      <Logo onClick={onHome} />
      <p className="order-last min-w-0 basis-full truncate rounded-full bg-surface px-4 py-1.5 text-[15px] shadow-card ring-1 ring-line sm:order-none sm:basis-0 sm:flex-1 lg:max-w-[720px]" title={goal}>
        <span className="font-semibold text-muted">Goal </span><span className="font-semibold">{goal || "…"}</span>
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">{children}</div>
    </header>
  );
}
