"use client";
// A receipt (06 § Components → SourceChip): "{domain} · {relation}". Hover or focus shows the
// quote; clicking opens the page scrolled to the quote (text fragment). Snippet evidence
// (LinkedIn search results) reads "LinkedIn · search result" and opens the URL as-is.
import type { Edge } from "@/lib/types";
import { receiptUrl } from "@/lib/client/receipt";
import { RELATION_LABEL, domainOf } from "@/lib/client/labels";
import { Meta } from "./Meta";

type Props =
  | { edge: Edge; orgEvidence?: undefined; org?: undefined; size?: "sm" | "md" }
  | { edge?: undefined; orgEvidence: { url: string; quote: string; via?: "import" }; org?: string; size?: "sm" | "md" };

export function sourceOf(p: Props): { href: string; label: string; quote: string } {
  if (p.edge) {
    const e = p.edge;
    // The short quote to read; the link still finds the full one on the page.
    const shown = e.displayQuote ?? e.evidenceQuote;
    if (e.evidenceVia === "snippet") return { href: e.evidenceUrl, label: "LinkedIn · search result", quote: shown };
    if (e.evidenceVia === "import") return { href: e.evidenceUrl, label: "your LinkedIn connections", quote: shown };
    if (e.evidenceVia === "screenshot") return { href: "", label: "mutual connection, from your screenshot", quote: shown };
    if (e.evidenceVia === "memory") return { href: "", label: "you told StanLead", quote: shown };
    return { href: receiptUrl(e.evidenceUrl, e.evidenceQuote), label: `${domainOf(e.evidenceUrl) ?? "source"} · ${RELATION_LABEL[e.relation]}`, quote: shown };
  }
  const o = p.orgEvidence!;
  // A's own export (D29): labelled as theirs, never as a public source.
  if (o.via === "import") return { href: o.url, label: `your LinkedIn connections · ${p.org ? `at ${p.org}` : "works there"}`, quote: o.quote };
  return { href: receiptUrl(o.url, o.quote), label: `${domainOf(o.url) ?? "source"} · ${p.org ? `works at ${p.org}` : "works there"}`, quote: o.quote };
}

export function SourceChip(props: Props) {
  const { href, label, quote } = sourceOf(props);
  const sm = props.size === "sm";
  // The user's own data (D29) is labelled as theirs and never styled as a checked public source.
  const own = props.edge ? props.edge.evidenceVia === "import" || props.edge.evidenceVia === "screenshot" || props.edge.evidenceVia === "memory" : props.orgEvidence.via === "import";
  return (
    <span className="group/chip relative inline-flex max-w-full">
      <a href={href || undefined} target="_blank" rel="noopener noreferrer" data-receipt tabIndex={href ? undefined : 0}
        aria-label={`${label}. Quote: “${quote}”.${href ? " Opens the source." : ""}`}
        onClick={e => e.stopPropagation()}
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full font-medium ring-1 transition ${own ? "bg-soft text-ink/80 ring-line hover:ring-ink/40" : "bg-ok-soft text-[#14532D] ring-ok/15 hover:ring-ok/50"} ${href ? "cursor-pointer" : "cursor-default"} ${sm ? "min-h-7 px-2.5 py-0.5 text-[13px]" : "min-h-8 px-3 py-1 text-sm"}`}>
        {own
          ? <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5" strokeLinecap="round" />
            </svg>
          : <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 shrink-0 text-ok" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>}
        <Meta parts={label} className="truncate" />
        {href && <svg viewBox="0 0 16 16" className="h-3 w-3 shrink-0 opacity-60" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <path d="M6 3h7v7M13 3L5 11" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </a>
      <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-2 hidden w-72 max-w-[80vw] rounded-ctl bg-ink px-3 py-2 text-[13px] leading-snug text-white shadow-lift group-focus-within/chip:block group-hover/chip:block">
        “{quote}”
      </span>
    </span>
  );
}
