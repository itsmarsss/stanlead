"use client";
// Create and share the Path Card (06 § Components → CardPanel): "Create Path Card" → the
// bridge link with copy and share, and the live ladder (page.tsx polls every 2 s).
import { useState } from "react";
import type { CardRef } from "@/app/state";
import { Ladder } from "./Ladder";
import { CopyButton } from "./MessagePanel";

const absolute = (url: string) => {
  try { return new URL(url, window.location.origin).toString(); } catch { return url; }
};

export function CardPanel({ card, sendTo, target, statusError, onCreate }: {
  card?: CardRef; sendTo: string; statusError?: string; onCreate: () => Promise<void>;
  target?: string;            // D, on an intro: B forwards the card to them, you never do
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setError(null);
    try { await onCreate(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (!card) {
    return (
      <section aria-label="Path Card" className="card flex flex-wrap items-center gap-4 p-6">
        <CardIcon />
        <div className="min-w-0 flex-1">
          <h3 className="text-[18px] font-semibold">Path Card</h3>
          <p className="text-[15px] text-muted">
            {error ? <span className="font-medium text-warn">Couldn&apos;t create it: {error}</span>
              : <>A link {sendTo} opens to vouch for you by voice.</>}
          </p>
        </div>
        <button type="button" onClick={create} disabled={busy} className="btn btn-primary w-full sm:w-auto">
          {busy ? "Creating…" : error ? "Try again" : "Create Path Card"}
        </button>
      </section>
    );
  }

  const bridge = absolute(card.bridgeUrl);
  const share = async () => {
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) { try { await nav.share({ title: "Path Card", url: bridge }); return; } catch {} }
    window.open(bridge, "_blank", "noopener");
  };
  return (
    <section aria-label="Path Card" className="card rise flex flex-col gap-5 p-6">
      <h3 className="flex items-center gap-3 text-[18px] font-semibold"><CardIcon small />Path Card</h3>
      {card.card
        ? <Ladder rung={card.card.rung} vouch={card.card.vouch} />
        : statusError
          ? <p className="text-sm text-muted">Live status unavailable ({statusError})</p>
          : <div role="status"><span className="sr-only">Checking status…</span><LadderSkeleton /></div>}
      <div className="flex flex-wrap items-center gap-2">
        <input readOnly value={bridge} aria-label={`Link for ${sendTo}`} onFocus={e => e.currentTarget.select()}
          className="field min-w-0 flex-1 basis-56 bg-soft py-2 font-mono text-[13px]" />
        <CopyButton text={bridge} label="Copy link" />
        <button type="button" onClick={share} className="btn btn-primary btn-sm">Send to {sendTo}</button>
      </div>
      <p className="text-[14px] text-muted">
        {target
          ? <>You only send this to {sendTo}. They vouch on it, then forward it to {target}.{" "}</>
          : <>{sendTo} opens it to see your note.{" "}</>}
        <a href={absolute(card.targetUrl)} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline underline-offset-4">
          Preview what {target ?? sendTo} sees
        </a>
      </p>
    </section>
  );
}

function CardIcon({ small }: { small?: boolean }) {
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-ctl bg-soft text-ink ${small ? "h-9 w-9" : "h-12 w-12"}`}>
      <svg viewBox="0 0 24 24" className={small ? "h-4 w-4" : "h-6 w-6"} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <rect x="3.5" y="5" width="17" height="14" rx="3" /><path d="M7 15c1.5-3 3-4.5 5-4.5s3.5 1.5 5 4.5" />
      </svg>
    </span>
  );
}

// The ladder's shape while its status loads: four dots on a line, labels underneath.
function LadderSkeleton() {
  return (
    <div className="grid grid-cols-4" aria-hidden>
      {[0, 1, 2, 3].map(i => (
        <span key={i} className="flex flex-col items-center gap-1.5">
          <span className="skeleton h-7 w-7 !rounded-full" /><span className="skeleton h-3 w-14" />
        </span>
      ))}
    </div>
  );
}
