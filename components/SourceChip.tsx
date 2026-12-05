"use client";
// A receipt (06 § Components → SourceChip): "{domain} · {relation}". Hover or focus shows the
// quote; clicking opens the page scrolled to the quote (text fragment). Snippet evidence
// (LinkedIn search results) reads "LinkedIn · search result" and opens the URL as-is.
import type { Edge } from "@/lib/types";
import { receiptUrl } from "@/lib/client/receipt";
import { RELATION_LABEL, domainOf } from "@/lib/client/labels";

type Props =
  | { edge: Edge; orgEvidence?: undefined; org?: undefined; size?: "sm" | "md" }
  | { edge?: undefined; orgEvidence: { url: string; quote: string; via?: "import" }; org?: string; size?: "sm" | "md" };

export function sourceOf(p: Props): { href: string; label: string; quote: string } {
  if (p.edge) {
    const e = p.edge;
    if (e.evidenceVia === "snippet") return { href: e.evidenceUrl, label: "LinkedIn · search result", quote: e.evidenceQuote };
    if (e.evidenceVia === "import") return { href: e.evidenceUrl, label: "your LinkedIn connections", quote: e.evidenceQuote };
    if (e.evidenceVia === "screenshot") return { href: "", label: "mutual connection · your screenshot", quote: e.evidenceQuote };
    return { href: receiptUrl(e.evidenceUrl, e.evidenceQuote), label: `${domainOf(e.evidenceUrl) ?? "source"} · ${RELATION_LABEL[e.relation]}`, quote: e.evidenceQuote };
  }
  const o = p.orgEvidence!;
  // A's own export (D29): labelled as theirs, never as a public source.
  if (o.via === "import") return { href: o.url, label: `your LinkedIn connections · ${p.org ? `at ${p.org}` : "works there"}`, quote: o.quote };
  return { href: receiptUrl(o.url, o.quote), label: `${domainOf(o.url) ?? "source"} · ${p.org ? `works at ${p.org}` : "works there"}`, quote: o.quote };
}

export function SourceChip(props: Props) {
  const { href, label, quote } = sourceOf(props);
  const sm = props.size === "sm";
  return (
    <span className="group relative inline-flex max-w-full">
      <a href={href || undefined} target="_blank" rel="noopener noreferrer" data-receipt tabIndex={href ? undefined : 0}
        aria-label={`${label}. Quote: “${quote}”. Opens the source.`}
        onClick={e => e.stopPropagation()}
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface font-medium text-ink/80 transition-colors hover:border-ink/40 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent ${sm ? "px-2 py-0.5 text-[13px]" : "px-2.5 py-1 text-sm"}`}>
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-ok" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="truncate">{label}</span>
        <svg viewBox="0 0 16 16" className="h-3 w-3 shrink-0 opacity-50" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 3h7v7M13 3L5 11" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 hidden w-72 rounded-lg bg-ink px-3 py-2 text-[13px] leading-snug text-white shadow-lg group-focus-within:block group-hover:block">
        “{quote}”
      </span>
    </span>
  );
}
