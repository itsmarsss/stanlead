// Inline metadata without dot dividers: parts sit apart with a short, faint hairline between
// them (the way Linear, Vercel and GitHub separate meta), so a line still truncates as text.
// Pass parts, or one string whose parts are joined with " · " (labels built in lib/client).
import type { ReactNode } from "react";

export const SEP = " · ";

export function Meta({ parts, className = "" }: { parts: ReactNode[] | string; className?: string }) {
  const list = (typeof parts === "string" ? parts.split(SEP) : parts).filter(p => p !== "" && p != null && p !== false);
  return (
    <span className={`meta ${className}`}>
      {list.map((p, i) => <span key={i}>{p}</span>)}
    </span>
  );
}

// A count beside a title: a small muted number, not "Title · 3".
export function Tally({ n, label }: { n: number; label?: string }) {
  return <span className="count" aria-label={label ?? String(n)}>{n}</span>;
}
