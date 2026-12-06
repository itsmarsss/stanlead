"use client";
// The live research feed (06 § Components → ResearchFeed). Auto-scrolls unless the user has
// scrolled up. Favicons fall back to a letter avatar; leads and warnings are styled apart.
import { useEffect, useRef, useState } from "react";
import type { FeedLine } from "@/app/state";

// Domains whose favicon failed once, so later lines go straight to the letter avatar.
const noIcon = new Set<string>();
// Reserved test domains (the mock fixtures) never have a favicon; don't ask for one.
const RESERVED = /\.(example|test|invalid|localhost)$/;

function Favicon({ domain }: { domain?: string }) {
  const [failed, setFailed] = useState(() => !!domain && (noIcon.has(domain) || RESERVED.test(domain)));
  if (!domain || failed) {
    return (
      <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-soft text-[11px] font-semibold uppercase text-muted">
        {domain?.[0] ?? "•"}
      </span>
    );
  }
  return <img src={`https://${domain}/favicon.ico`} alt="" width={20} height={20} onError={() => { noIcon.add(domain); setFailed(true); }} className="h-5 w-5 shrink-0 rounded-md" />;
}

// A quiet list of the pages read so far, newest at the bottom.
export function ResearchFeed({ lines }: { lines: FeedLine[]; done?: boolean; status?: string }) {
  const box = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines.length]);

  return (
    <section aria-label="Research feed" className="card flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex items-baseline justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="text-[18px] font-semibold">Sources checked</h2>
        <span className="text-[14px] tabular-nums text-muted">{lines.length}</span>
      </header>
      <ol ref={box} aria-live="polite" className="max-h-80 min-h-0 overflow-y-auto px-5 py-3 text-[14px] leading-snug"
        onScroll={e => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}>
        {!lines.length && [0, 1, 2, 3].map(i => (
          <li key={i} className="flex items-center gap-3 py-1.5" aria-hidden><span className="skeleton h-5 w-5" /><span className="skeleton h-4" style={{ width: `${70 - i * 12}%` }} /></li>
        ))}
        {lines.map(l => (
          <li key={l.seq} data-kind={l.kind} className={`rise flex items-start gap-3 py-1.5 ${l.kind === "lead" ? "font-medium text-ink" : ""}`}>
            {l.kind === "warn"
              ? <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-warn-soft text-[12px] font-bold text-warn">!</span>
              : <Favicon domain={l.domain} />}
            <span className={`min-w-0 break-words ${l.kind === "warn" ? "text-warn" : l.kind === "edge" || l.kind === "lead" ? "text-ink" : "text-muted"}`}>
              {l.message}
              {l.kind === "edge" && <span className="text-ok" aria-label="verified"> ✓</span>}
              {l.domain && l.kind !== "lead" && !l.message.includes(l.domain) && <span className="ml-2 text-muted opacity-80">{l.domain}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
