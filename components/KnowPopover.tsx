"use client";
// Tap a chip → "do you know them?" (06 § Components → KnowPopover) as one compact modal: who
// they are, how well you know them on a 0-5 scale from strangers to close friends (keys 0-5;
// 0 means you don't, and untaps), an optional voice or text note, and the sources. Picking saves at once; the note is saved on Done or on close. Esc closes; Tab stays
// inside. A bottom sheet on phones.
import { useEffect, useRef, useState } from "react";
import type { Edge, Know, Person } from "@/lib/types";
import { initials } from "@/lib/client/orbit";
import { closenessOfLevel, firstName, LEVEL_LABEL, levelOf, type Level } from "@/lib/client/labels";
import { SourceChip } from "./SourceChip";
import { VoiceButton } from "./VoiceButton";
import { Meta, Tally } from "./Meta";

export type KnowPopoverProps = {
  person: Person;
  evidence: Edge[];                                   // this person's links to the targets
  orgEvidence?: { url: string; quote: string; via?: "import" };
  know?: Know;
  suggestion?: { edge?: Edge; dismissed: boolean };   // "we think you know them", with the A-side receipt
  isTarget?: boolean;
  onKnow: (closeness: 1 | 2 | 3, voiceNote?: string, level?: 1 | 2 | 3 | 4 | 5) => void;
  onRemove: () => void;
  onDismiss: () => void;
  onClose: () => void;
};

const LEVELS: Level[] = [0, 1, 2, 3, 4, 5];

export function KnowPopover(p: KnowPopoverProps) {
  const { person, know } = p;
  const first = firstName(person.name);
  const [chosen, setChosen] = useState<Level | undefined>(know ? levelOf(know) : undefined);
  const [note, setNote] = useState(know?.voiceNote ?? "");
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(true);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDivElement>(null);
  const latest = useRef({ note, chosen, p });
  latest.current = { note, chosen, p };

  // Closing saves a changed note for someone you know.
  const close = () => {
    const { note: n, chosen: c, p: props } = latest.current;
    const saved = props.know?.voiceNote ?? "";
    if (c && n.trim() !== saved) props.onKnow(closenessOfLevel(c), n.trim() || undefined, c);
    props.onClose();
  };
  const pick = (l: Level) => {
    setChosen(l);
    setError("");
    const props = latest.current.p;
    // 0: you don't know them. Untap them, or set the suggestion aside.
    if (l === 0) { if (props.know) props.onRemove(); else if (props.suggestion && !props.suggestion.dismissed) props.onDismiss(); return; }
    props.onKnow(closenessOfLevel(l), latest.current.note.trim() || undefined, l);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>("#voice-note")?.focus());
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const done = () => {
    if (!chosen && note.trim()) { setError(`Pick how well you know ${first} first.`); return; }
    close();
  };

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true], [role=radio]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const level = LEVELS.find(l => String(l) === e.key);
      if (level !== undefined) { e.preventDefault(); pickRef.current(level); }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
    // Bound once; handlers read the latest props through refs.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
  const hasSources = p.evidence.length > 0 || !!p.orgEvidence;
  const sub = [person.headline, person.org].filter(Boolean) as string[];
  if (!sub.length && person.handles[0]) sub.push(person.handles[0]);

  return (
    <div className="modal-scrim" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="know-title" aria-describedby="know-line" onKeyDown={trap} className="modal">
        <header className="modal-head">
          <span aria-hidden className={`modal-avatar ${know || chosen ? "on" : ""}`}>{initials(person.name)}</span>
          <div className="min-w-0 flex-1">
            <h2 id="know-title" className="truncate text-[18px] font-medium leading-tight">{person.name}</h2>
            {sub.length > 0 && <p className="truncate text-[14px] text-muted"><Meta parts={sub} /></p>}
          </div>
          <button type="button" onClick={close} aria-label="Close" aria-keyshortcuts="Escape" className="modal-x">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </header>

        <div className="modal-body">
          {suggested && (
            <p className="modal-hint">
              <span>We think you know {first}.</span>
              {p.suggestion?.edge && <span className="inline-flex flex-wrap items-center gap-2">Why: <SourceChip edge={p.suggestion.edge} size="sm" /></span>}
            </p>
          )}
          <p id="know-line" className="text-[16px]">How well do you know {first}?</p>
          <div role="radiogroup" aria-label={`How well do you know ${first}?`} className="scale">
            {LEVELS.map(l => (
              <button key={l} type="button" role="radio" aria-checked={chosen === l} aria-keyshortcuts={String(l)}
                aria-label={`${l}: ${LEVEL_LABEL[l]}`} title={LEVEL_LABEL[l]}
                onClick={() => pick(l)} className={chosen === l ? "on" : chosen !== undefined && l < chosen ? "fill" : ""}>
                {l}
              </button>
            ))}
          </div>
          <p className="scale-ends" aria-hidden>
            <span>{LEVEL_LABEL[0]}</span>
            <b>{chosen !== undefined ? LEVEL_LABEL[chosen] : ""}</b>
            <span>{LEVEL_LABEL[5]}</span>
          </p>

          {chosen !== 0 && <>
          <label htmlFor="voice-note" className="mt-1 flex items-center justify-between text-[14px] text-muted">
            <span>How you know {first} <span className="opacity-60">Optional</span></span>
            {listening && <span className="shimmer text-[13px] text-accent-strong">Listening…</span>}
          </label>
          <div className="modal-field">
            <VoiceButton size="sm" label="Hold to record a voice note" onAvailable={setVoice}
              onInterim={t => { setListening(true); setNote(t); }}
              onFinal={t => { setListening(false); if (t) setNote(t); }} />
            <textarea id="voice-note" value={note} onChange={e => { setNote(e.target.value); setError(""); }} rows={1} maxLength={500}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); done(); } }}
              placeholder={voice ? `Hold the mic, or type: "we did two collabs"` : `"We did two collabs last year"`} />
          </div>
          </>}
          {error && <p role="alert" className="text-[13px] text-[var(--err)]">{error}</p>}

          {hasSources && (
            <details className="modal-sources">
              <summary>{p.isTarget ? "Why them" : "Sources"} <Tally n={p.evidence.length + (p.orgEvidence ? 1 : 0)} /></summary>
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {p.evidence.map(e => <li key={e.id} className="max-w-full"><SourceChip edge={e} size="sm" /></li>)}
                {p.orgEvidence && <li className="max-w-full"><SourceChip orgEvidence={p.orgEvidence} org={person.org} size="sm" /></li>}
              </ul>
            </details>
          )}
        </div>

        <footer className="modal-foot">
          {know && <button type="button" onClick={() => { p.onRemove(); p.onClose(); }} className="btn btn-ghost btn-sm">Remove</button>}
          {suggested && !know && (
            <button type="button" onClick={() => { p.onDismiss(); p.onClose(); }} className="btn btn-ghost btn-sm">Not someone I know</button>
          )}
          <button type="button" onClick={done} className="btn btn-primary btn-sm ml-auto">{chosen && note.trim() !== (know?.voiceNote ?? "") ? "Save note" : "Done"}</button>
        </footer>
      </div>
    </div>
  );
}
