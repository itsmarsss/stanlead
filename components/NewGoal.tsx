"use client";
// "New goal": starts over with a fresh question. A round plus that opens out to its label on
// hover or focus (always open on touch); the label is always in the accessible name.
export function NewGoal({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`newgoal ${className}`} aria-label="New goal">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden className="newgoal-plus">
        <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <span className="newgoal-label">New goal</span>
    </button>
  );
}
