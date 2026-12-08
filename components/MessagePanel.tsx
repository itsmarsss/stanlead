"use client";
// The messages for the selected path (06 § Components → MessagePanel): tabs Things to talk
// about · Ask {B} · Forward to {D} · Opener for {D}, the Your voice / Generic toggle, regenerate
// with a tone, editable textareas with copy buttons, and flagged words underlined.
import { FadeIn } from "./ScreenFade";
import { Fragment, useRef, useState } from "react";
import type { MessageField } from "@/app/state";
import type { Messages, TalkingPoints as TP } from "@/lib/types";
import { domainOf } from "@/lib/client/labels";

export type MessageTab = "talk" | "toB" | "forwardable" | "toD";
export type RegenStatus = "loading" | "error";

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const t = document.createElement("textarea");
    t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState<"ok" | "fail" | null>(null);
  return (
    <button type="button" data-copy onClick={async () => { setDone(await copyText(text) ? "ok" : "fail"); setTimeout(() => setDone(null), 1500); }}
      className={`btn btn-sm ${done === "ok" ? "bg-ok-soft text-ok" : "btn-outline"}`} aria-live="polite">
      {done === "ok" ? "Copied ✓" : done === "fail" ? "Select and copy" : label}
    </button>
  );
}

// Splits text so flagged words can be underlined; case-insensitive, whole matches.
export function flagParts(text: string, flagged: string[]): { text: string; flag: boolean }[] {
  const words = flagged.map(w => w.trim()).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!words.length) return [{ text, flag: false }];
  const re = new RegExp(`(${words.join("|")})`, "gi");
  return text.split(re).filter(Boolean).map(t => ({ text: t, flag: words.some(w => new RegExp(`^${w}$`, "i").test(t)) }));
}

// A textarea over a mirrored backdrop that draws a red wavy underline under flagged words.
export function FlaggedTextarea({ value, flagged, onChange, label }: { value: string; flagged: string[]; onChange: (v: string) => void; label: string }) {
  const back = useRef<HTMLDivElement>(null);
  const shared = "w-full whitespace-pre-wrap break-words rounded-ctl border px-4 py-3 text-[16px] leading-relaxed";
  return (
    <div className="relative">
      <div ref={back} aria-hidden className={`${shared} pointer-events-none absolute inset-0 overflow-hidden border-transparent text-transparent`}>
        {flagParts(value, flagged).map((p, i) => p.flag
          ? <mark key={i} className="bg-transparent text-transparent underline decoration-red-500 decoration-wavy decoration-2 underline-offset-4">{p.text}</mark>
          : <Fragment key={i}>{p.text}</Fragment>)}
        {"\n"}
      </div>
      <textarea aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        onScroll={e => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop; }}
        className={`field-bare ${shared} relative h-full min-h-[160px] resize-y border-ink/25 bg-transparent outline-none transition focus:border-accent focus:shadow-[0_0_0_3px_var(--accent-soft)]`} />
    </div>
  );
}

export function TalkingPoints({ points, bName, dName }: { points: TP; bName?: string; dName: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      {bName && points.withB.length > 0 && (
        <section>
          <h4 className="mb-2 text-[15px] font-semibold">With {bName}</h4>
          <ul className="flex flex-col divide-y divide-line">
            {points.withB.map((t, i) => <li key={i} className="py-2.5 text-[16px]">{t}</li>)}
          </ul>
        </section>
      )}
      <section className={bName && points.withB.length ? "" : "sm:col-span-2"}>
        <h4 className="mb-2 text-[15px] font-semibold">With {dName}</h4>
        <ul className="flex flex-col divide-y divide-line">
          {points.withD.map((t, i) => (
            <li key={i} className="py-2.5 text-[16px]">
              {t.point}
              {t.url && (
                <a href={t.url} target="_blank" rel="noopener noreferrer"
                  className="ml-2 inline-flex min-h-7 items-center gap-1 rounded-full bg-ok-soft px-2.5 py-0.5 align-middle text-[13px] font-medium text-ok ring-1 ring-ok/15 hover:ring-ok/50">
                  <span className="text-ok" aria-hidden>✓</span>{domainOf(t.url) ?? "source"}
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function MessagePanel({ messages, bName, dName, style, regen, ranking, mock, onStyle, onRegenerate, onEdit }: {
  messages?: Messages & { flagged?: string[] };
  bName?: string; dName: string;
  style: "mine" | "generic";
  regen?: RegenStatus;
  ranking: boolean;
  mock?: boolean;            // mock data: rewrites need the model, so they are live-only
  onStyle: (s: "mine" | "generic") => void;
  onRegenerate: (tone: "casual" | "formal") => void;
  onEdit: (field: MessageField, value: string) => void;
}) {
  const [tab, setTab] = useState<MessageTab>("talk");
  const tabs: { id: MessageTab; label: string }[] = [
    { id: "talk", label: "Things to talk about" },
    // Labels say who sends each one. On an intro you only ever message B: B forwards their note,
    // and D reads yours on the card B sends. Only a direct path is an opener you send D yourself.
    ...(messages?.toB !== undefined || bName ? [{ id: "toB" as const, label: `Ask ${bName ?? "them"}` }] : []),
    ...(messages?.forwardable !== undefined || bName ? [{ id: "forwardable" as const, label: `${bName ?? "They"} forwards` }] : []),
    { id: "toD", label: bName ? "Your note on the card" : `Opener for ${dName}` },
  ];
  const active = tabs.some(t => t.id === tab) ? tab : "talk";
  const flagged = messages?.flagged ?? [];
  const value = active !== "talk" ? messages?.[active] : undefined;

  return (
    <section id="messages" aria-label="Messages" className="card-raised flex scroll-mt-28 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <h2 className="text-[20px] font-semibold">Messages</h2>
        <div role="group" aria-label="Writing style" className="flex rounded-full border border-line p-1 text-[14px]">
          {(["mine", "generic"] as const).map(st => (
            <button key={st} type="button" aria-pressed={style === st} onClick={() => onStyle(st)}
              className={`min-h-8 rounded-full px-3 font-medium transition ${style === st ? "bg-accent text-on-accent" : "text-muted hover:text-ink"}`}>
              {st === "mine" ? "Your voice" : "Generic"}
            </button>
          ))}
        </div>
      </div>
      {style === "mine" && messages?.voiceStrength === "weak" && (
        <p className="voice-weak px-6 pt-2 text-[13px] text-muted">Your voice is a rough guess: there were only a few short samples to learn it from.</p>
      )}
      <div role="tablist" aria-label="Messages" className="mt-3 flex min-w-0 gap-6 overflow-x-auto border-b border-line px-6">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" aria-selected={active === t.id} onClick={() => setTab(t.id)}
            className={`-mb-px min-h-11 shrink-0 border-b-2 text-[15px] font-medium transition ${active === t.id
              ? "border-accent text-ink" : "border-transparent text-muted hover:border-line hover:text-ink"}`}>
            {t.label}
          </button>
        ))}
      </div>

      <FadeIn key={`${active}-${style}-${!!messages}`} className="flex flex-col gap-4 p-6">
        {!messages ? (
          <div className={`flex flex-col items-start gap-3 text-muted ${regen === "loading" || (ranking && style === "mine") ? "min-h-[220px]" : ""}`}>
            {regen === "loading" || (ranking && style === "mine")
              ? <div role="status" className="flex w-full flex-col gap-3">
                  <span className="sr-only">{style === "generic" ? "Rewriting in a generic style…" : "Writing your messages…"}</span>
                  <p aria-hidden className="text-[15px]">{style === "generic" ? "Rewriting in a generic style…" : "Writing your messages…"}</p>
                  {[90, 75, 82, 50].map((w, i) => <span key={i} aria-hidden className="skeleton h-4" style={{ width: `${w}%` }} />)}
                </div>
              : mock && style === "generic"
                ? <><p className="text-[16px]">The generic version is written on a live run. Mock data only has your voice.</p>
                    <button type="button" onClick={() => onStyle("mine")} className="btn btn-outline btn-sm">Back to your voice</button></>
              : regen === "error"
                ? <><p className="text-[16px]">Couldn&apos;t write {style === "generic" ? "the generic version" : "these messages"}.</p>
                    {style === "generic" && <button type="button" onClick={() => onStyle("mine")} className="btn btn-outline btn-sm">Back to your voice</button>}</>
                : <p className="text-[16px]">No messages for this path yet.</p>}
          </div>
        ) : active === "talk" ? (
          <TalkingPoints points={messages.talkingPoints} bName={bName} dName={dName} />
        ) : (
          <>
            {active === "toD" && messages.subjectLine !== undefined && (
              <label className="flex items-center gap-2 text-[15px]">
                <span className="shrink-0 font-medium text-muted">Subject</span>
                <input value={messages.subjectLine} onChange={e => onEdit("subjectLine", e.target.value)} className="field py-2" />
              </label>
            )}
            <FlaggedTextarea key={active} value={value ?? ""} flagged={flagged} label={tabs.find(t => t.id === active)!.label}
              onChange={v => onEdit(active, v)} />
            {flagged.length > 0 && flagParts(value ?? "", flagged).some(p => p.flag) && (
              <p className="rounded-ctl bg-red-50 px-4 py-3 text-sm text-red-700"><span className="font-semibold">Check this:</span> {flagged.join(", ")}. Not found in a source.</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[14px] font-medium text-muted">
                Rewrite
                {(["casual", "formal"] as const).map(t => (
                  <button key={t} type="button" onClick={() => onRegenerate(t)} disabled={regen === "loading" || mock}
                    title={mock ? "Rewrites run live, not on mock data" : undefined} className="btn btn-outline btn-sm capitalize">{t}</button>
                ))}
                {mock && <span className="text-[13px] font-normal">Live runs only</span>}
                {regen === "loading" && <span className="shimmer">Rewriting…</span>}
              </span>
              <CopyButton text={value ?? ""} />
            </div>
          </>
        )}
      </FadeIn>
    </section>
  );
}
