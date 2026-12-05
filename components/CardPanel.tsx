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

export function CardPanel({ card, sendTo, statusError, onCreate }: {
  card?: CardRef; sendTo: string; statusError?: string; onCreate: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true); setError(null);
    try { await onCreate(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (!card) {
    return (
      <section aria-label="Path Card" className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="min-w-0 flex-1">
          <h3 className="text-[17px] font-semibold">Path Card</h3>
          <p className="text-[15px] text-muted">
            {error ? <span className="text-warn">Couldn&apos;t create the card: {error}</span>
              : <>One link {sendTo} opens to vouch for you, by voice. It climbs Found → Vouched → Accepted.</>}
          </p>
        </div>
        <button type="button" onClick={create} disabled={busy}
          className="rounded-card bg-accent px-4 py-2.5 text-[16px] font-semibold text-white shadow-card hover:brightness-110 disabled:opacity-70">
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
    <section aria-label="Path Card" className="rise flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[17px] font-semibold">Path Card</h3>
        {card.card
          ? <Ladder rung={card.card.rung} vouch={card.card.vouch} />
          : <span className="text-sm text-muted">{statusError ? `Live status unavailable (${statusError})` : <span className="shimmer">Checking status…</span>}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input readOnly value={bridge} aria-label={`Link for ${sendTo}`} onFocus={e => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-card border border-line bg-[#F6F6F3] px-3 py-2 font-mono text-sm" />
        <CopyButton text={bridge} label="Copy link" />
        <button type="button" onClick={share} className="rounded-card bg-ink px-3 py-1.5 text-sm font-semibold text-white hover:brightness-125">
          Send to {sendTo}
        </button>
      </div>
      <p className="text-sm text-muted">
        {sendTo} vouches on this link, then forwards {" "}
        <a href={absolute(card.targetUrl)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">the target&apos;s view</a>.
      </p>
    </section>
  );
}
