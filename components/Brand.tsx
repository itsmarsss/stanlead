// StanLead's mark and the app's top bar (D32). The mark is an arch between two dots: you, the
// person who can say yes, and the friend in between.
"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";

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
      <span className="font-display text-[22px] font-extrabold tracking-tight text-ink">StanLead</span>
      {sub && <span className="hidden text-[14px] text-muted sm:inline">{sub}</span>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} aria-label="StanLead: new goal" className="brand-btn flex w-fit shrink-0 items-center gap-2 justify-self-start rounded-ctl">{inner}</button>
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
// field in the middle, and the screen's actions on the right. Touching the field never loses
// the run: you can read or edit the goal in place, Enter with a changed goal searches for it
// (onGoal), and Esc or leaving it puts the current goal back. The logo starts over.
export function TopBar({ goal, onHome, onGoal, children }: { goal?: string; onHome: () => void; onGoal?: (goal: string) => void; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-paper">
      <div className="page flex flex-wrap items-center gap-x-4 gap-y-3 py-3 md:grid md:grid-cols-[1fr_minmax(0,560px)_1fr] md:flex-nowrap md:py-4">
        <Logo onClick={onHome} />
        {goal !== undefined && <GoalPill goal={goal} onGoal={onGoal} />}
        <div className="ml-auto flex shrink-0 items-center justify-end gap-2 md:col-start-3">{children}<ThemeToggle /></div>
      </div>
    </header>
  );
}

const GOAL_MIN = 5, GOAL_MAX = 500;               // the goal step's limits (LIMITS.goal)

function GoalPill({ goal, onGoal }: { goal: string; onGoal?: (goal: string) => void }) {
  const [draft, setDraft] = useState(goal);
  useEffect(() => setDraft(goal), [goal]);
  const next = draft.trim();
  const changed = !!onGoal && next !== goal.trim() && next.length >= GOAL_MIN;
  const restore = () => setDraft(goal);
  // The button always searches: the edited goal, or the same goal again. Enter searches only
  // an edited goal, so pressing it in an untouched field never restarts the run.
  const search = () => { if (onGoal && (changed || goal.trim())) onGoal(changed ? next : goal.trim()); };
  return (
    <form role="search" title={goal} onSubmit={e => {
        e.preventDefault();
        if (changed) search(); else { restore(); (document.activeElement as HTMLElement | null)?.blur(); }
      }}
      className="goal-pill order-last flex h-12 w-full min-w-0 items-center gap-3 rounded-full border-[3px] border-ink bg-cream pl-5 pr-1.5 text-left shadow-[3px_4px_0_var(--ink)] md:order-none">
      <span aria-hidden className="goal-pill-label shrink-0 text-[13px] font-medium">Goal</span>
      <input value={draft} readOnly={!onGoal} maxLength={GOAL_MAX} aria-label="Your goal" placeholder="…"
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (e.key === "Escape") { restore(); e.currentTarget.blur(); } }}
        onBlur={e => { if (!e.currentTarget.form?.contains(e.relatedTarget as Node | null)) restore(); }}
        className="min-w-0 flex-1 truncate bg-transparent text-[15px] font-bold outline-none" />
      <button type="button" onClick={search} disabled={!onGoal}
        aria-label={changed ? "Search for this goal" : "Search again for this goal"} title={changed ? "Search for this goal" : "Search again"}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-accent text-white"><SearchIcon /></button>
    </form>
  );
}
