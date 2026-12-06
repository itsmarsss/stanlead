// StanLead's mark and the app's top bar (D32). The mark is an arch between two dots: you, the
// person who can say yes, and the friend in between.
import type { ReactNode } from "react";

export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect x="2" y="2" width="60" height="60" rx="17" fill="var(--accent)" stroke="var(--ink)" strokeWidth="4" />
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
      <span className="font-display text-[22px] font-extrabold tracking-tight text-ink">Bridge</span>
      {sub && <span className="hidden text-[14px] text-muted sm:inline">{sub}</span>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} aria-label="StanLead: new goal" className="flex shrink-0 items-center gap-2 rounded-ctl">{inner}</button>
    : <span className="flex shrink-0 items-center gap-2">{inner}</span>;
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.5-4.5" />
    </svg>
  );
}

// The sticky top bar on every app screen: the logo on the left, the goal as a compact search
// pill in the middle (tap it to start a new goal), and the screen's actions on the right.
export function TopBar({ goal, onHome, children }: { goal?: string; onHome: () => void; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-paper">
      <div className="page flex flex-wrap items-center gap-x-4 gap-y-3 py-3 md:grid md:grid-cols-[1fr_minmax(0,560px)_1fr] md:flex-nowrap md:py-4">
        <Logo onClick={onHome} />
        {goal !== undefined && (
          <button type="button" onClick={onHome} title={goal} aria-label={`Goal: ${goal}. Start a new goal`}
            className="order-last flex h-12 w-full min-w-0 items-center gap-3 rounded-full border-[3px] border-ink bg-cream pl-5 pr-1.5 text-left shadow-[3px_4px_0_var(--ink)] transition hover:-translate-y-0.5 md:order-none">
            <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{goal || "…"}</span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-accent text-white"><SearchIcon /></span>
          </button>
        )}
        <div className="ml-auto flex shrink-0 items-center justify-end gap-2 md:col-start-3">{children}</div>
      </div>
    </header>
  );
}
