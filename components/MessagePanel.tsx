"use client";
// The messages for the selected path (06 § Components → MessagePanel): tabs Things to talk
// about · Ask {B} · Forward to {D} · Opener for {D}, the Your voice / Generic toggle, regenerate
// with a tone, editable textareas with copy buttons, and flagged words underlined.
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
      className="flex items-center gap-1.5 rounded-card border border-line bg-surface px-3 py-1.5 text-sm font-semibold hover:border-ink/40">
      {done === "ok" ? <span className="text-ok">Copied ✓</span> : done === "fail" ? <span className="text-warn">Select and copy</span> : label}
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
function FlaggedTextarea({ value, flagged, onChange, label }: { value: string; flagged: string[]; onChange: (v: string) => void; label: string }) {
  const back = useRef<HTMLDivElement>(null);
  const shared = "w-full whitespace-pre-wrap break-words rounded-card border px-3.5 py-3 text-[16px] leading-relaxed";
  return (
    <div className="relative min-h-0 flex-1">
      <div ref={back} aria-hidden className={`${shared} pointer-events-none absolute inset-0 overflow-hidden border-transparent text-transparent`}>
        {flagParts(value, flagged).map((p, i) => p.flag
          ? <mark key={i} className="bg-transparent text-transparent underline decoration-red-500 decoration-wavy decoration-2 underline-offset-4">{p.text}</mark>
          : <Fragment key={i}>{p.text}</Fragment>)}
        {"\n"}
      </div>
      <textarea aria-label={label} value={value} onChange={e => onChange(e.target.value)}
        onScroll={e => { if (back.current) back.current.scrollTop = e.currentTarget.scrollTop; }}
        className={`${shared} relative h-full min-h-[140px] resize-none border-line bg-transparent outline-none focus:border-accent`} />
    </div>
  );
}

export function TalkingPoints({ points, bName, dName }: { points: TP; bName?: string; dName: string }) {
  return (
    <div className="grid min-h-0 gap-4 overflow-y-auto sm:grid-cols-2">
      {bName && points.withB.length > 0 && (
        <section>
          <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">With {bName}</h4>
          <ul className="flex flex-col gap-2">
            {points.withB.map((t, i) => <li key={i} className="rounded-card bg-[#F6F6F3] px-3 py-2 text-[16px]">{t}</li>)}
          </ul>
        </section>
      )}
      <section className={bName && points.withB.length ? "" : "sm:col-span-2"}>
        <h4 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">With {dName}</h4>
        <ul className="flex flex-col gap-2">
          {points.withD.map((t, i) => (
            <li key={i} className="rounded-card bg-[#F6F6F3] px-3 py-2 text-[16px]">
              {t.point}
              {t.url && (
                <a href={t.url} target="_blank" rel="noopener noreferrer"
                  className="ml-2 inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 align-middle text-[13px] font-medium text-ink/80 hover:border-ink/40">
                  <span className="text-ok" aria-hidden>✓</span>{domainOf(t.url) ?? "source"} ↗
                </a>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function MessagePanel({ messages, bName, dName, style, regen, ranking, onStyle, onRegenerate, onEdit }: {
  messages?: Messages & { flagged?: string[] };
  bName?: string; dName: string;
  style: "mine" | "generic";
  regen?: RegenStatus;
  ranking: boolean;
  onStyle: (s: "mine" | "generic") => void;
  onRegenerate: (tone: "casual" | "formal") => void;
  onEdit: (field: MessageField, value: string) => void;
}) {
  const [tab, setTab] = useState<MessageTab>("talk");
  const tabs: { id: MessageTab; label: string }[] = [
    { id: "talk", label: "Things to talk about" },
    ...(messages?.toB !== undefined || bName ? [{ id: "toB" as const, label: `Ask ${bName ?? "them"}` }] : []),
    ...(messages?.forwardable !== undefined || bName ? [{ id: "forwardable" as const, label: `Forward to ${dName}` }] : []),
    { id: "toD", label: `Opener for ${dName}` },
  ];
  const active = tabs.some(t => t.id === tab) ? tab : "talk";
  const flagged = messages?.flagged ?? [];
  const value = active !== "talk" ? messages?.[active] : undefined;

  return (
    <section aria-label="Messages" className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 pt-2">
        <div role="tablist" aria-label="Messages" className="-mb-px flex min-w-0 gap-1 overflow-x-auto">
          {tabs.map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={active === t.id} onClick={() => setTab(t.id)}
              className={`shrink-0 border-b-2 px-3 py-2 text-[15px] font-semibold transition-colors ${active === t.id
                ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="mb-2 flex items-center gap-2">
          <div role="group" aria-label="Writing style" className="flex rounded-full border border-line p-0.5 text-sm">
            {(["mine", "generic"] as const).map(st => (
              <button key={st} type="button" aria-pressed={style === st} onClick={() => onStyle(st)}
                className={`rounded-full px-3 py-1 font-semibold transition-colors ${style === st ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>
                {st === "mine" ? "Your voice" : "Generic"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        {!messages ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted">
            {regen === "loading" || (ranking && style === "mine")
              ? <p className="shimmer text-[17px]">{style === "generic" ? "Rewriting in a generic style…" : "Writing your messages…"}</p>
              : regen === "error"
                ? <><p className="text-[17px]">Couldn&apos;t write the {style === "generic" ? "generic version" : "messages"} for this path.</p>
                    {style === "generic" && <button type="button" onClick={() => onStyle("mine")} className="font-semibold text-ink underline underline-offset-4">Back to your voice</button>}</>
                : <p className="text-[17px]">No messages for this path yet.</p>}
          </div>
        ) : active === "talk" ? (
          <TalkingPoints points={messages.talkingPoints} bName={bName} dName={dName} />
        ) : (
          <>
            {active === "toD" && messages.subjectLine !== undefined && (
              <label className="flex items-center gap-2 text-[15px]">
                <span className="shrink-0 font-semibold text-muted">Subject</span>
                <input value={messages.subjectLine} onChange={e => onEdit("subjectLine", e.target.value)}
                  className="w-full rounded-card border border-line px-3 py-1.5 outline-none focus:border-accent" />
              </label>
            )}
            <FlaggedTextarea key={active} value={value ?? ""} flagged={flagged} label={tabs.find(t => t.id === active)!.label}
              onChange={v => onEdit(active, v)} />
            {flagged.length > 0 && flagParts(value ?? "", flagged).some(p => p.flag) && (
              <p className="text-sm text-red-600"><span className="font-semibold">Check this:</span> {flagged.join(", ")}. Not found in a source.</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-sm text-muted">
                Regenerate:
                {(["casual", "formal"] as const).map(t => (
                  <button key={t} type="button" onClick={() => onRegenerate(t)} disabled={regen === "loading"}
                    className="rounded-full border border-line px-2.5 py-0.5 font-medium capitalize text-ink hover:border-ink/40 disabled:opacity-50">{t}</button>
                ))}
                {regen === "loading" && <span className="shimmer">Rewriting…</span>}
              </span>
              <CopyButton text={value ?? ""} />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
