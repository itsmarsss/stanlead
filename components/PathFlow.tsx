"use client";
// The opened path (06 § Results): only your part. Your message to the first person, what to
// mention, and one action, Create Lead. The Lead opens in its own modal (LeadModal), which shows
// what each person along the way gets: B's link, the note B forwards, and the card D opens.
// A direct path (you know D) is the same with D as the first person.
import { useState } from "react";
import type { CardRef, MessageField } from "@/app/state";
import type { Messages } from "@/lib/types";
import { domainOf } from "@/lib/client/labels";
import { CopyButton, FlaggedTextarea, flagParts, type RegenStatus } from "./MessagePanel";
import { LeadModal } from "./LeadModal";

type Field = "toB" | "forwardable" | "toD";
export type Point = { text: string; url?: string };

type Props = {
  messages?: Messages & { flagged?: string[] };
  bName?: string; dName: string;
  style: "mine" | "generic"; regen?: RegenStatus; ranking: boolean; mock?: boolean;
  onRegenerate(tone: "casual" | "formal"): void;
  onEdit(field: MessageField, value: string): void;
  card?: CardRef; cardError?: string; onCreateCard(): Promise<void>;
};

export function pointsFor(m?: Messages) {
  return {
    withB: (m?.talkingPoints.withB ?? []).map(text => ({ text })) as Point[],
    withD: (m?.talkingPoints.withD ?? []).map(t => ({ text: t.point, url: t.url ?? undefined })) as Point[],
  };
}

export function PathFlow(p: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const first = p.bName ?? p.dName;
  const { withB, withD } = pointsFor(p.messages);
  const points = p.bName ? withB : withD;

  // The modal is where you review each stage, then create the Lead.
  const create = async () => {
    setBusy(true); setError(null);
    try { await p.onCreateCard(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <div className="pf">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-[20px] font-semibold">{p.bName ? `Ask ${p.bName}` : `Your opener for ${p.dName}`}</h3>
          <p className="mt-0.5 text-[15px] text-muted">
            {p.bName ? `Send this to ${p.bName} with your Lead.` : "You know them, so send it yourself, with your Lead."}
          </p>
        </div>
        {p.messages && (
          <span className="flex items-center gap-2 text-[14px] font-medium text-muted">
            {p.regen === "loading" ? <span className="shimmer">Rewriting…</span> : "Rewrite"}
            {(["casual", "formal"] as const).map(t => (
              <button key={t} type="button" onClick={() => p.onRegenerate(t)} disabled={p.regen === "loading" || p.mock}
                title={p.mock ? "Rewrites run live, not on mock data" : undefined} className="btn btn-outline btn-sm capitalize">{t}</button>
            ))}
          </span>
        )}
      </div>

      <MessageBox field={p.bName ? "toB" : "toD"} label={p.bName ? `Your message to ${p.bName}` : `Your opener for ${p.dName}`} {...p} />

      <PointList title={p.bName ? "Worth mentioning" : "Worth bringing up"} points={points} />

      <div className="pf-lead">
        <div className="min-w-0">
          <p className="font-semibold">{p.card ? "Your Lead is ready" : "Create your Lead"}</p>
          <p className="text-[14px] text-muted">
            {p.bName ? `A link ${p.bName} vouches on, then passes to ${p.dName}.` : `A link ${p.dName} opens to see your note.`}
          </p>
        </div>
        <button type="button" onClick={() => setOpen(true)} className="btn btn-primary">{p.card ? "Open Lead" : "Create Lead"}</button>
      </div>

      {open && (
        <LeadModal bName={p.bName} dName={p.dName} first={first} messages={p.messages} withD={withD}
          card={p.card} cardError={p.cardError} busy={busy} error={error} onCreate={create}
          onEdit={p.onEdit} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

export function PointList({ title, points }: { title: string; points: Point[] }) {
  if (!points.length) return null;
  return (
    <section className="pf-points" aria-label={title}>
      <h4>{title}</h4>
      <ul>
        {points.map((pt, n) => (
          <li key={n}>
            {pt.text}
            {pt.url && (
              <a href={pt.url} target="_blank" rel="noopener noreferrer" className="pf-src">
                <span aria-hidden>✓</span>{domainOf(pt.url) ?? "source"}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

// One message: editable, with its flags, a rewrite and a copy button; or why it isn't there.
function MessageBox({ field, label, messages, style, regen, ranking, onEdit }: Props & { field: Field; label: string }) {
  if (!messages) {
    const writing = regen === "loading" || (ranking && style === "mine");
    return (
      <div className="flex flex-col items-start gap-3 text-muted">
        {writing
          ? <div role="status" className="flex w-full flex-col gap-3">
              <p className="text-[15px]">Writing your messages…</p>
              {[90, 75, 82, 50].map((w, n) => <span key={n} aria-hidden className="skeleton h-4" style={{ width: `${w}%` }} />)}
            </div>
          : <p className="text-[16px]">{regen === "error" ? "Couldn't write these messages." : "No messages for this path yet."}</p>}
      </div>
    );
  }
  const value = messages[field] ?? "";
  const flagged = messages.flagged ?? [];
  return (
    <div className="flex flex-col gap-3">
      {field === "toD" && messages.subjectLine !== undefined && (
        <label className="flex items-center gap-2 text-[15px]">
          <span className="shrink-0 font-medium text-muted">Subject</span>
          <input value={messages.subjectLine} onChange={e => onEdit("subjectLine", e.target.value)} className="field py-2" />
        </label>
      )}
      <FlaggedTextarea key={field} value={value} flagged={flagged} label={label} onChange={v => onEdit(field, v)} />
      {flagged.length > 0 && flagParts(value, flagged).some(x => x.flag) && (
        <p className="rounded-ctl bg-red-50 px-4 py-3 text-sm text-red-700"><span className="font-semibold">Check this:</span> {flagged.join(", ")}. Not found in a source.</p>
      )}
      <div className="flex justify-end">
        <CopyButton text={value} />
      </div>
    </div>
  );
}
