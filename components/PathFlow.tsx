"use client";
// The opened path, one step at a time (06 § Results): the intro in the order it happens, and
// only what that step needs on screen. On an intro:
//   1. Ask {B}: your message to B, what to mention, and the Path Card you attach.
//   2. {B} forwards: the note B passes on to D, as is or in their own words.
//   3. What {D} sees: your note on the card, and what to bring up if D books a call.
// A direct path (you know D) is one step: your opener and what to bring up.
// The stepper at the top jumps anywhere; Back / Next walk it in order.
import { useRef, useState } from "react";
import type { CardRef, MessageField } from "@/app/state";
import type { Messages } from "@/lib/types";
import { domainOf } from "@/lib/client/labels";
import { CopyButton, FlaggedTextarea, flagParts, type RegenStatus } from "./MessagePanel";
import { CardPanel } from "./CardPanel";
import { FadeIn } from "./ScreenFade";

type Field = "toB" | "forwardable" | "toD";
type Point = { text: string; url?: string };
type Step = { who: string; short: string; title: string; hint: string; field: Field; points?: Point[]; pointsTitle?: string; card?: boolean; preview?: boolean };

type Props = {
  messages?: Messages & { flagged?: string[] };
  bName?: string; dName: string;
  style: "mine" | "generic"; regen?: RegenStatus; ranking: boolean; mock?: boolean;
  onStyle(s: "mine" | "generic"): void;
  onRegenerate(tone: "casual" | "formal"): void;
  onEdit(field: MessageField, value: string): void;
  card?: CardRef; cardError?: string; onCreateCard(): Promise<void>;
};

export function flowSteps(bName: string | undefined, dName: string, m?: Messages): Step[] {
  const withB: Point[] = (m?.talkingPoints.withB ?? []).map(text => ({ text }));
  const withD: Point[] = (m?.talkingPoints.withD ?? []).map(t => ({ text: t.point, url: t.url ?? undefined }));
  if (!bName) return [{
    who: "You", short: `Message ${dName}`, title: `Your opener for ${dName}`, hint: "You know them, so send it yourself.",
    field: "toD", points: withD, pointsTitle: "Worth bringing up",
  }];
  return [
    { who: "You", short: `Ask ${bName}`, title: `Ask ${bName}`, hint: `Send this to ${bName} with your Lead.`,
      field: "toB", points: withB, pointsTitle: "Worth mentioning", card: true },
    { who: bName, short: `Forwards to ${dName}`, title: `${bName} forwards it`, hint: `${bName} can send this to ${dName} as is, or in their own words.`,
      field: "forwardable" },
    { who: dName, short: "Opens your card", title: `What ${dName} sees`, hint: `Your note on the card, and what to bring up if ${dName} books a call.`,
      field: "toD", points: withD, pointsTitle: "If you get the call", preview: true },
  ];
}

export function PathFlow(p: Props) {
  const steps = flowSteps(p.bName, p.dName, p.messages);
  const [at, setAt] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  // Moving between steps brings the new step's top into view (Next sits at the bottom).
  const go = (n: number) => {
    setAt(n);
    requestAnimationFrame(() => {
      const el = top.current;
      if (el && el.getBoundingClientRect().top < 80) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const i = Math.min(at, steps.length - 1);
  const st = steps[i];
  const next = steps[i + 1];

  return (
    <div ref={top} className="pf">
      {steps.length > 1 && (
        <ol className="pf-steps" aria-label="How the intro happens">
          {steps.map((x, n) => (
            <li key={n}>
              <button type="button" onClick={() => go(n)} aria-current={n === i ? "step" : undefined}
                className={`pf-step ${n === i ? "on" : n < i ? "done" : ""}`}>
                <span className="pf-n" aria-hidden>{n < i ? "✓" : n + 1}</span>
                <span className="min-w-0 text-left">
                  <span className="pf-who">{x.who}</span>
                  <span className="pf-short">{x.short}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <FadeIn key={`${i}-${p.style}`} className="pf-body">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[20px] font-semibold">{st.title}</h3>
            <p className="mt-0.5 text-[15px] text-muted">{st.hint}</p>
          </div>
          <VoiceToggle style={p.style} onStyle={p.onStyle} />
        </div>

        <MessageBox field={st.field} label={st.title} {...p} />

        {!!st.points?.length && (
          <section className="pf-points" aria-label={st.pointsTitle}>
            <h4>{st.pointsTitle}</h4>
            <ul>
              {st.points.map((pt, n) => (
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
        )}

        {st.card && (
          <CardPanel card={p.card} sendTo={p.bName ?? p.dName} target={p.bName ? p.dName : undefined}
            statusError={p.cardError} onCreate={p.onCreateCard} />
        )}
        {st.preview && p.card && (
          <a href={p.card.targetUrl} target="_blank" rel="noopener noreferrer" className="pf-preview">Preview {p.dName}&apos;s card</a>
        )}

        <div className="pf-nav">
          {i > 0
            ? <button type="button" className="btn btn-outline btn-sm" onClick={() => go(i - 1)}>Back</button>
            : <span />}
          {next && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => go(i + 1)}>
              Next: {next.short.toLowerCase().startsWith("forwards") ? `${next.who} forwards` : next.title}
            </button>
          )}
        </div>
      </FadeIn>
    </div>
  );
}

function VoiceToggle({ style, onStyle }: { style: "mine" | "generic"; onStyle(s: "mine" | "generic"): void }) {
  return (
    <div role="group" aria-label="Writing style" className="flex shrink-0 rounded-full border border-line p-1 text-[13px]">
      {(["mine", "generic"] as const).map(x => (
        <button key={x} type="button" aria-pressed={style === x} onClick={() => onStyle(x)}
          className={`min-h-7 rounded-full px-3 font-medium transition ${style === x ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
          {x === "mine" ? "Your voice" : "Generic"}
        </button>
      ))}
    </div>
  );
}

// One message: editable, with its flags, a rewrite and a copy button; or why it isn't there.
function MessageBox({ field, label, messages, style, regen, ranking, mock, onStyle, onRegenerate, onEdit }: Props & { field: Field; label: string }) {
  if (!messages) {
    const writing = regen === "loading" || (ranking && style === "mine");
    return (
      <div className="flex flex-col items-start gap-3 text-muted">
        {writing
          ? <div role="status" className="flex w-full flex-col gap-3">
              <p className="text-[15px]">{style === "generic" ? "Rewriting in a generic style…" : "Writing your messages…"}</p>
              {[90, 75, 82, 50].map((w, n) => <span key={n} aria-hidden className="skeleton h-4" style={{ width: `${w}%` }} />)}
            </div>
          : mock && style === "generic"
            ? <><p className="text-[16px]">The generic version is written on a live run. Mock data only has your voice.</p>
                <button type="button" onClick={() => onStyle("mine")} className="btn btn-outline btn-sm">Back to your voice</button></>
            : <p className="text-[16px]">{regen === "error" ? "Couldn't write these messages." : "No messages for this path yet."}</p>}
      </div>
    );
  }
  const value = messages[field] ?? "";
  const flagged = messages.flagged ?? [];
  return (
    <div className="flex flex-col gap-3">
      {style === "mine" && messages.voiceStrength === "weak" && (
        <p className="text-[13px] text-muted">Your voice is a rough guess: there were only a few short samples to learn it from.</p>
      )}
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[14px] font-medium text-muted">
          Rewrite
          {(["casual", "formal"] as const).map(t => (
            <button key={t} type="button" onClick={() => onRegenerate(t)} disabled={regen === "loading" || mock}
              title={mock ? "Rewrites run live, not on mock data" : undefined} className="btn btn-outline btn-sm capitalize">{t}</button>
          ))}
          {regen === "loading" && <span className="shimmer">Rewriting…</span>}
        </span>
        <CopyButton text={value} />
      </div>
    </div>
  );
}
