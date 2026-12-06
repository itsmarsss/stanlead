"use client";
// A collapsible section for the run screens: one quiet row (title, a short summary, a chevron)
// that opens in place. Native <details>, so it works with the keyboard and without JS; the body
// eases open with a grid-rows transition.
import { useState, type ReactNode } from "react";

export function Fold({ title, meta, open: initial = false, children, id }: {
  title: ReactNode; meta?: ReactNode; open?: boolean; children: ReactNode; id?: string;
}) {
  const [open, setOpen] = useState(initial);
  return (
    <details className="fold" open={open} id={id} onToggle={e => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span className="fold-title">{title}</span>
        {meta && <span className="fold-meta">{meta}</span>}
        <svg className="fold-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden>
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="fold-body"><div>{children}</div></div>
    </details>
  );
}
