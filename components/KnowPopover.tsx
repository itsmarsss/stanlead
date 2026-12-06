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
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="know-title" onKeyDown={trap}
        className="sheet-up flex max-h-[92dvh] w-full max-w-[480px] flex-col gap-5 overflow-y-auto rounded-t-card bg-surface p-6 pb-[max(env(safe-area-inset-bottom),24px)] shadow-lift sm:rounded-card">
        <span aria-hidden className="mx-auto -mt-2 h-1.5 w-10 rounded-full bg-line sm:hidden" />
        <header className="flex items-start gap-3">
          <span aria-hidden className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-semibold ${know ? "bg-accent text-white" : "bg-soft text-ink"}`}>
            {initials(person.name)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="know-title" className="truncate text-[22px] font-semibold leading-tight">{person.name}</h2>
            <p className="truncate text-[15px] text-muted">{[person.headline, person.org].filter(Boolean).join(" · ") || person.handles[0] || ""}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mr-1 -mt-1 flex h-10 w-10 items-center justify-center rounded-full text-muted transition hover:bg-soft hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" /></svg>
          </button>
        </header>

        {suggested && (
          <div className="rounded-ctl border border-line p-4 text-[15px]">
            <p className="font-medium">We think you know {first}.</p>
            {p.suggestion?.edge && <div className="mt-2"><SourceChip edge={p.suggestion.edge} size="sm" /></div>}
          </div>
        )}

        <div>
          <p className="mb-3 text-[16px] font-semibold">Do you know {first}?</p>
          <div className="grid grid-cols-2 gap-3">
            {LEVELS.map((l, i) => {
              const on = know?.closeness === l.closeness;
              return (
                <button key={l.key} type="button" aria-pressed={on} data-autofocus={i === 0 ? "" : undefined}
                  onClick={() => p.onKnow(l.closeness, note.trim() || undefined)}
                  className={`flex min-h-14 items-center justify-between gap-2 rounded-ctl border px-4 py-3 text-left text-[16px] font-medium transition active:scale-[.98] ${on
                    ? "border-accent bg-accent text-white" : "border-line bg-surface text-ink hover:border-ink"}`}>
                  <span className="flex flex-col gap-1">{l.label}<ClosenessDots closeness={l.closeness} light={on} /></span>
                  <kbd className={`hidden rounded-md px-1.5 font-mono text-xs sm:inline ${on ? "bg-white/20 text-white" : "bg-soft text-muted"}`}>{l.key}</kbd>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="voice-note" className="mb-2 flex items-center justify-between text-[15px] font-semibold">
            <span>Voice note <span className="font-normal text-muted">(optional)</span></span>
            {listening && <span className="shimmer text-sm font-semibold text-accent">Listening…</span>}
          </label>
          <div className="flex items-start gap-2">
            <VoiceButton size="sm" label="Hold to record a voice note" onAvailable={setVoice}
              onInterim={t => { setListening(true); setNote(t); }} onFinal={t => { setListening(false); if (t) setNote(t); }} />
            <textarea id="voice-note" value={note} onChange={e => setNote(e.target.value)} rows={2}
              placeholder={voice ? `Hold the mic: how you know ${first}` : `How you know ${first}, last time you talked`}
              className="field min-h-[64px] flex-1 resize-y text-[15px]" />
          </div>
          {dirty && (
            <button type="button" onClick={() => p.onKnow(know!.closeness, note.trim())} className="btn btn-ghost btn-sm mt-1 -ml-3 text-accent-strong">
              Save note
            </button>
          )}
        </div>

        {(p.evidence.length > 0 || p.orgEvidence) && (
          <div>
            <p className="mb-2 text-[15px] font-semibold">{p.isTarget ? "Why them" : "Sources"}</p>
            <ul className="flex flex-wrap gap-1.5">
              {p.evidence.map(e => <li key={e.id} className="max-w-full"><SourceChip edge={e} size="sm" /></li>)}
              {p.orgEvidence && <li className="max-w-full"><SourceChip orgEvidence={p.orgEvidence} org={person.org} size="sm" /></li>}
            </ul>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <span className="flex gap-1">
            {know && <button type="button" onClick={() => { p.onRemove(); p.onClose(); }} className="btn btn-ghost btn-sm -ml-3">Remove</button>}
            {suggested && !know && (
              <button type="button" onClick={() => { p.onDismiss(); p.onClose(); }} className="btn btn-ghost btn-sm -ml-3">
                Not someone I know
              </button>
            )}
          </span>
          <button type="button" onClick={close} className="btn btn-ink">Done</button>
        </footer>
      </div>
    </div>
  );
}
