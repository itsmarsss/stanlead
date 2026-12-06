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
      <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-soft text-[11px] font-bold uppercase text-ink/60">
        {domain?.[0] ?? "•"}
      </span>
    );
  }
  return <img src={`https://${domain}/favicon.ico`} alt="" width={20} height={20} onError={() => { noIcon.add(domain); setFailed(true); }} className="h-5 w-5 shrink-0 rounded-md" />;
}

export function ResearchFeed({ lines, done, status }: { lines: FeedLine[]; done: boolean; status?: string }) {
  const box = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, done]);

  return (
    <section aria-label="Research feed" className="card flex min-h-0 flex-1 flex-col overflow-hidden">
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-[15px]">
        {done
          ? <><span className="h-2.5 w-2.5 rounded-full bg-ok" aria-hidden /><span className="font-semibold">Research done</span></>
          : <><span className="relative flex h-2.5 w-2.5" aria-hidden><span className="absolute inset-0 animate-ping rounded-full bg-accent/60 motion-reduce:hidden" /><span className="relative h-2.5 w-2.5 rounded-full bg-accent" /></span><span className="truncate font-semibold">{status ?? "Researching"}…</span></>}
      </header>
      <ol ref={box} aria-live="polite" className="min-h-0 flex-1 overflow-y-auto px-4 py-2 text-[14px] leading-snug"
        onScroll={e => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24; }}>
        {!lines.length && <li className="shimmer text-muted">Starting…</li>}
        {lines.map(l => (
          <li key={l.seq} data-kind={l.kind} className={`rise flex items-start gap-2 py-1 ${l.kind === "lead"
            ? "-mx-2 my-0.5 rounded-lg bg-soft px-2 font-medium text-ink" : ""}`}>
            {l.kind === "lead"
              ? <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center text-ink">↳</span>
              : l.kind === "warn"
                ? <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center font-bold text-warn">!</span>
                : <Favicon domain={l.domain} />}
            <span className={`min-w-0 break-words ${l.kind === "warn" ? "text-warn" : l.kind === "edge" ? "text-ink" : l.kind === "lead" ? "" : "text-muted"}`}>
              {l.message}
              {l.kind === "edge" && <span className="text-ok" aria-label="verified"> ✓</span>}
              {l.domain && l.kind !== "lead" && !l.message.includes(l.domain) && <span className="text-muted"> · {l.domain}</span>}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
