// StanLead's mark, the app's main nav and its top bar (D32). The mark is an open door: the way in
// to the person who can say yes. Same glyph as app/icon.svg and the extension, drawn here in the
// palette's flat style (an --accent tile, a white door, no outline) so it follows the theme.
"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ThemeToggle } from "./ThemeToggle";

export function Mark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 128 128" className={className} aria-hidden>
      <rect width="128" height="128" rx="28" fill="var(--accent)" />
      <path d="M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z" fill="#fff" />
    </svg>
  );
}

// compact: the wordmark hides on phones, where the top bar also carries the nav and the actions.
export function Logo({ sub, onClick, compact }: { sub?: string; onClick?: () => void; compact?: boolean }) {
  const inner = (
    <>
      <Mark className="h-8 w-8 shrink-0" />
      <span className={`font-display text-[22px] font-extrabold tracking-tight text-ink ${compact ? "hidden sm:inline" : ""}`}>StanLead</span>
      {sub && <span className="hidden text-[14px] text-muted sm:inline">{sub}</span>}
    </>
  );
  return onClick
    ? <button type="button" onClick={onClick} aria-label="StanLead: new goal" className="brand-btn flex w-fit shrink-0 items-center gap-2 justify-self-start rounded-ctl">{inner}</button>
    : <span className="flex shrink-0 items-center gap-2">{inner}</span>;
}

const NAV = [
  { href: "/", label: "Search", icon: <><circle cx="10.5" cy="10.5" r="6" /><path d="m19.5 19.5-4.5-4.5" /></> },
  { href: "/chat", label: "Chat", icon: <path d="M5 5.5h14A1.5 1.5 0 0 1 20.5 7v8.5A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z" /> },
  { href: "/people", label: "People", icon: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5M15.5 5.6a3 3 0 0 1 0 5.8M17.6 14.8c1.8.6 3 2.2 3.4 4.7" /></> },
];

// The app's three modes: Search (find a path for a goal), the chat and her people. The current one is marked with
// aria-current and a filled pill. labels: from which width the words show; below it the links
// are icons, and the words stay as their accessible name.
export function AppNav({ labels = "always", className = "" }: { labels?: "always" | "sm" | "lg"; className?: string }) {
  const path = usePathname() ?? "";
  const word = labels === "sm" ? "sr-only sm:not-sr-only" : labels === "lg" ? "sr-only lg:not-sr-only" : "";
  return (
    <nav aria-label="Main" className={`app-nav app-nav-${labels} ${className}`}>
      {NAV.map(n => {
        const here = n.href === "/" ? path === "/" : path === n.href || path.startsWith(`${n.href}/`);
        return (
          <Link key={n.href} href={n.href} aria-current={here ? "page" : undefined} title={n.label}>
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{n.icon}</svg>
            <span className={word}>{n.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.5-4.5" />
    </svg>
  );
}

// The sticky top bar on every app screen: the logo on the left, the goal as a compact search
// field in the middle, and on the right the screen's actions, the main nav (Search, Chat,
// People) and the theme toggle.
// Touching the field never loses the run: you can read or edit the goal in place, Enter with a
// changed goal searches for it (onGoal), and Esc or leaving it puts the current goal back. The
// logo starts over.
export function TopBar({ goal, onHome, onGoal, children }: { goal?: string; onHome: () => void; onGoal?: (goal: string) => void; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-paper">
      <div className="page flex flex-wrap items-center gap-x-3 gap-y-3 py-3 sm:gap-x-4 md:grid md:grid-cols-[1fr_minmax(0,560px)_1fr] md:flex-nowrap md:py-4">
        <div className="flex items-center gap-3 lg:gap-5">
          <Logo onClick={onHome} compact />
        </div>
        {goal !== undefined && <GoalPill goal={goal} onGoal={onGoal} />}
        <div className="ml-auto flex shrink-0 items-center justify-end gap-2 md:col-start-3">
          {children}<AppNav labels={goal !== undefined ? "lg" : "always"} /><ThemeToggle />
        </div>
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
