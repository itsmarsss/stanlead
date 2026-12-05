"use client";
// Tap a chip → "do you know them?" (06 § Components → KnowPopover): Know well / Know a bit
// (keys 1 / 2), a hold-to-talk voice note with an editable transcript, the evidence as
// receipts, Remove, and Dismiss for suggestions. Esc closes; an unsaved note is saved on close.
import { useEffect, useRef, useState } from "react";
import type { Edge, Know, Person } from "@/lib/types";
import { initials } from "@/lib/client/orbit";
import { firstName } from "@/lib/client/labels";
import { SourceChip } from "./SourceChip";
import { VoiceButton } from "./VoiceButton";
import { ClosenessDots } from "./OrbitChip";

export type KnowPopoverProps = {
  person: Person;
  evidence: Edge[];                                   // this person's links to the targets
  orgEvidence?: { url: string; quote: string; via?: "import" };
  know?: Know;
  suggestion?: { edge?: Edge; dismissed: boolean };   // "we think you know them", with the A-side receipt
  isTarget?: boolean;
  onKnow: (closeness: 1 | 2 | 3, voiceNote?: string) => void;
  onRemove: () => void;
  onDismiss: () => void;
  onClose: () => void;
};

const LEVELS = [
  { closeness: 3 as const, key: "1", label: "Know well" },
  { closeness: 2 as const, key: "2", label: "Know a bit" },
];

export function KnowPopover(p: KnowPopoverProps) {
  const { person, know } = p;
  const [note, setNote] = useState(know?.voiceNote ?? "");
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(true);
  const dialog = useRef<HTMLDivElement>(null);
  const latest = useRef({ note, know, p });
  latest.current = { note, know, p };
  const first = firstName(person.name);
  const dirty = !!know && note.trim() !== (know.voiceNote ?? "");

  const close = () => {
    const { note: n, know: k, p: props } = latest.current;
    if (k && n.trim() !== (k.voiceNote ?? "")) props.onKnow(k.closeness, n.trim());
    props.onClose();
  };

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const level = LEVELS.find(l => l.key === e.key);
      if (level) { e.preventDefault(); latest.current.p.onKnow(level.closeness, latest.current.note.trim() || undefined); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Bound once; handlers read the latest props through the ref.
  }, []);

  // Keep Tab inside the dialog.
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !dialog.current) return;
    const els = [...dialog.current.querySelectorAll<HTMLElement>("button, a[href], textarea, input")].filter(el => !el.hasAttribute("disabled"));
    if (!els.length) return;
    const [a, z] = [els[0], els[els.length - 1]];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };

  const suggested = p.suggestion && !p.suggestion.dismissed;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/20 p-3 sm:items-center" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="know-title" onKeyDown={trap}
        className="rise flex max-h-[92vh] w-full max-w-[460px] flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-[0_20px_60px_rgb(0_0_0/.18)]">
        <header className="flex items-start gap-3">
          <span aria-hidden className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-semibold ${know ? "bg-accent text-white" : "bg-[#F1F1EE] text-ink/70"}`}>
            {initials(person.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="know-title" className="truncate text-xl font-semibold">{person.name}</h2>
            <p className="truncate text-[15px] text-muted">{[person.headline, person.org].filter(Boolean).join(" · ") || person.handles[0] || ""}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mr-1 -mt-1 rounded-full p-1.5 text-muted hover:bg-[#F1F1EE] hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" /></svg>
          </button>
        </header>

        {suggested && (
          <div className="rounded-card bg-accent-soft p-3 text-[15px]">
            <p className="font-semibold text-accent">We think you know {first}.</p>
            {p.suggestion?.edge && <div className="mt-1.5"><SourceChip edge={p.suggestion.edge} size="sm" /></div>}
          </div>
        )}

        <div>
          <p className="mb-2 text-[15px] font-semibold">Do you know {first}?</p>
          <div className="grid grid-cols-2 gap-2">
            {LEVELS.map((l, i) => {
              const on = know?.closeness === l.closeness;
              return (
                <button key={l.key} type="button" aria-pressed={on} data-autofocus={i === 0 ? "" : undefined}
                  onClick={() => p.onKnow(l.closeness, note.trim() || undefined)}
                  className={`flex items-center justify-between rounded-card border px-3 py-2.5 text-left text-[16px] font-semibold transition-colors ${on
                    ? "border-accent bg-accent text-white" : "border-line bg-surface hover:border-accent"}`}>
                  <span className="flex items-center gap-2">{l.label}<ClosenessDots closeness={l.closeness} light={on} /></span>
                  <kbd className={`rounded border px-1.5 font-mono text-xs ${on ? "border-white/40 text-white/80" : "border-line text-muted"}`}>{l.key}</kbd>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="voice-note" className="mb-1.5 flex items-center justify-between text-[15px] font-semibold">
            <span>Voice note <span className="font-normal text-muted">(optional)</span></span>
            {listening && <span className="shimmer text-sm font-normal text-accent">Listening…</span>}
          </label>
          <div className="flex items-start gap-2">
            <VoiceButton size="sm" label="Hold to record a voice note" onAvailable={setVoice}
              onInterim={t => { setListening(true); setNote(t); }} onFinal={t => { setListening(false); if (t) setNote(t); }} />
            <textarea id="voice-note" value={note} onChange={e => setNote(e.target.value)} rows={2}
              placeholder={voice ? `Hold the mic: how you know ${first}, when you last talked` : `How you know ${first}, when you last talked`}
              className="min-h-[64px] w-full flex-1 resize-y rounded-card border border-line px-3 py-2 text-[15px] outline-none focus:border-accent" />
          </div>
          {dirty && (
            <button type="button" onClick={() => p.onKnow(know!.closeness, note.trim())} className="mt-1.5 text-sm font-semibold text-accent underline underline-offset-4">
              Save note
            </button>
          )}
        </div>

        {(p.evidence.length > 0 || p.orgEvidence) && (
          <div>
            <p className="mb-1.5 text-[15px] font-semibold">{p.isTarget ? "Why them" : "How they're linked"}</p>
            <ul className="flex flex-wrap gap-1.5">
              {p.evidence.map(e => <li key={e.id} className="max-w-full"><SourceChip edge={e} size="sm" /></li>)}
              {p.orgEvidence && <li className="max-w-full"><SourceChip orgEvidence={p.orgEvidence} org={person.org} size="sm" /></li>}
            </ul>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[15px]">
          <span className="flex gap-3">
            {know && <button type="button" onClick={() => { p.onRemove(); p.onClose(); }} className="text-muted underline underline-offset-4 hover:text-ink">Remove</button>}
            {suggested && !know && (
              <button type="button" onClick={() => { p.onDismiss(); p.onClose(); }} className="text-muted underline underline-offset-4 hover:text-ink">
                Not someone I know
              </button>
            )}
          </span>
          <button type="button" onClick={close} className="rounded-card border border-line px-4 py-1.5 font-semibold hover:border-ink/40">Done</button>
        </footer>
      </div>
    </div>
  );
}
