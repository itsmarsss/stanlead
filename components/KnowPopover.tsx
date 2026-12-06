"use client";
// Tap a chip → "do you know them?" (06 § Components → KnowPopover, D34) as a two-step
// dialogue: Bridge asks "Do you know {first}?" (Know well / Know a bit as quick replies, keys
// 1 / 2, or typed in words), then "How do you know them?" for the optional voice or text note.
// The answer is saved as soon as it's picked; Back and the transcript bubble go back to change
// it without losing the note. The evidence stays as receipts. Esc closes; an unsaved note is
// saved on close.
import { useEffect, useReducer, useRef, useState } from "react";
import type { Edge, Know, Person } from "@/lib/types";
import { initials } from "@/lib/client/orbit";
import { firstName } from "@/lib/client/labels";
import { dialogueReducer, parseCloseness, startDialogue, transcript, type DialogueStep } from "@/lib/client/dialogue";
import { SourceChip } from "./SourceChip";
import { VoiceButton } from "./VoiceButton";
import { DialogueNav, QuickReplies, StepDots, Transcript, useDialogueKeys } from "./Dialogue";
import { TalkScene } from "./talk/TalkScene";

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
const levelLabel = (c?: string) => LEVELS.find(l => String(l.closeness) === c)?.label ?? "";

const STEPS: DialogueStep[] = [
  { id: "know", validate: v => (v === "2" || v === "3" ? null : "Pick Know well or Know a bit, or say it in words.") },
  { id: "note", optional: true },
];
const reduce = dialogueReducer(STEPS);

export function KnowPopover(p: KnowPopoverProps) {
  const { person, know } = p;
  const first = firstName(person.name);
  const [s, dispatch] = useReducer(reduce, undefined, () => {
    const start = startDialogue(STEPS, { know: know ? String(know.closeness === 1 ? 2 : know.closeness) : "", note: know?.voiceNote ?? "" });
    // Someone you already tapped opens on the note, with the answer in the transcript.
    return know ? { ...start, index: 1, furthest: 1, committed: { know: start.values.know } } : start;
  });
  const [typed, setTyped] = useState("");
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(true);
  const dialog = useRef<HTMLDivElement>(null);
  const note = s.values.note;
  const latest = useRef({ note, know, p });
  latest.current = { note, know, p };
  const step = STEPS[s.index];
  const dirty = !!know && note.trim() !== (know.voiceNote ?? "");
  const moved = useRef(false);

  // The first quick reply (so keys 1 / 2 work), or the note field.
  const focusAnswer = () => (dialog.current?.querySelector<HTMLElement>('[role=radio][aria-checked=true], [role=radio], [data-answer]'))?.focus();

  const close = () => {
    const { note: n, know: k, p: props } = latest.current;
    if (k && n.trim() !== (k.voiceNote ?? "")) props.onKnow(k.closeness, n.trim());
    props.onClose();
  };

  // Picking a level saves it at once and moves on to the note.
  const pick = (closeness: 2 | 3) => {
    moved.current = true;
    dispatch({ type: "set", id: "know", value: String(closeness) });
    latest.current.p.onKnow(closeness, latest.current.note.trim() || undefined);
    if (STEPS[s.index].id === "know") dispatch({ type: "next" });
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  // A typed answer: "well", "a bit", "we met once"… A longer answer also starts the note.
  const answerInWords = () => {
    const c = parseCloseness(typed);
    if (!c) { dispatch({ type: "error", message: `Say "well" or "a bit", or pick one.` }); return; }
    if (typed.trim().split(/\s+/).length > 3 && !note.trim()) dispatch({ type: "set", id: "note", value: typed.trim() });
    setTyped("");
    pick(c);
  };

  useEffect(() => {
    focusAnswer();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const level = LEVELS.find(l => l.key === e.key);
      if (level) { e.preventDefault(); pickRef.current(level.closeness as 2 | 3); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // Bound once; handlers read the latest props through refs.
  }, []);

  // Focus follows the question.
  useEffect(() => {
    if (!moved.current) return;
    requestAnimationFrame(focusAnswer);
  }, [s.index]);
  const move = (a: Parameters<typeof dispatch>[0]) => { moved.current = true; dispatch(a); };

  const saveNote = () => {
    const k = latest.current.know;
    const c = (Number(s.values.know) || k?.closeness || 2) as 1 | 2 | 3;
    p.onKnow(c, note.trim());
  };
  const primary = () => {
    if (step.id === "know") {
      if (typed.trim()) answerInWords();
      else move({ type: "next" });
      return;
    }
    if (dirty || (note.trim() && !know?.voiceNote)) saveNote();
    p.onClose();
  };
  useDialogueKeys(() => move({ type: "back" }), () => { if (step.id === "know") primary(); });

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
  const chosen = s.values.know;
  const items = transcript(STEPS, s).map(t => ({
    key: t.id, question: `Do you know ${first}?`, answer: levelLabel(s.values.know), onJump: () => move({ type: "jump", index: t.index }),
  }));
  const stepKey = `${step.id}:${s.dir}`;
  const line = step.id === "know"
    ? `${suggested ? `We think you know **${first}.** ` : ""}Do you know **${first}?**`
    : `${chosen === "3" ? "Great." : "Good to know."} **How do you know ${first}?** A line helps me write the intro.`;

  return (
    <div ref={dialog} onKeyDown={trap} className="contents">
      <TalkScene overlay label={`Do you know ${person.name}?`} shout={step.id === "know" ? "KNOW THEM?" : "HOW?"} line={line}
        stepKey={stepKey} dir={s.dir} lineId="know-line"
        top={
          <header className="talk-top">
            <div className="talk-card flex min-w-0 items-center gap-3 py-2 pl-2 pr-4">
              <span aria-hidden className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-[3px] border-ink text-lg font-black ${know ? "bg-accent text-white" : "bg-paper text-ink"}`}>
                {initials(person.name)}
              </span>
              <div className="min-w-0">
                <h2 id="know-title" className="truncate font-display text-[20px] font-extrabold leading-tight">{person.name}</h2>
                <p className="max-w-[46vw] truncate text-[14px] font-semibold text-muted sm:max-w-[360px]">{[person.headline, person.org].filter(Boolean).join(" · ") || person.handles[0] || ""}</p>
              </div>
            </div>
            <button type="button" onClick={close} aria-label="Close" aria-keyshortcuts="Escape" className="qr qr-plain !min-h-[40px] shrink-0 !text-[15px]">
              ✕ <span className="hidden sm:inline">Close</span>
            </button>
          </header>
        }
        transcript={
          <div className="flex flex-col gap-3">
            <StepDots index={s.index} total={STEPS.length} furthest={s.furthest} labels={["Do you know them?", "Voice note"]} onJump={i => move({ type: "jump", index: i })} />
            <Transcript items={items} />
          </div>
        }
        footer={
          <>
            {s.error && <p role="alert" className="talk-panel px-4 py-2 text-[14px] font-extrabold text-warn">{s.error}</p>}
            <DialogueNav canBack={s.index > 0} onBack={() => move({ type: "back" })} onPrimary={primary} hint={false}
              primary={step.id === "know" ? "Next" : dirty || (note.trim() && !know?.voiceNote) ? "Save note" : "Done"} />
          </>
        }
        aside={
          <>
            {(p.evidence.length > 0 || p.orgEvidence || (step.id === "know" && suggested && p.suggestion?.edge)) && (
              <div className="talk-panel p-4">
                {step.id === "know" && suggested && p.suggestion?.edge && (
                  <p className="mb-3 flex flex-wrap items-center gap-2 text-[14px] font-bold">Why we think so: <SourceChip edge={p.suggestion.edge} size="sm" /></p>
                )}
                {(p.evidence.length > 0 || p.orgEvidence) && (
                  <>
                    <p className="mb-2 text-[15px] font-extrabold">{p.isTarget ? "Why them" : "Sources"}</p>
                    <ul className="flex flex-wrap gap-1.5">
                      {p.evidence.map(e => <li key={e.id} className="max-w-full"><SourceChip edge={e} size="sm" /></li>)}
                      {p.orgEvidence && <li className="max-w-full"><SourceChip orgEvidence={p.orgEvidence} org={person.org} size="sm" /></li>}
                    </ul>
                  </>
                )}
              </div>
            )}
            {(know || (suggested && !know)) && (
              <div className="flex gap-2">
                {know && <button type="button" onClick={() => { p.onRemove(); p.onClose(); }} className="qr qr-plain !min-h-[40px] !text-[15px]">Remove</button>}
                {suggested && !know && (
                  <button type="button" onClick={() => { p.onDismiss(); p.onClose(); }} className="qr qr-plain !min-h-[40px] !text-[15px]">Not someone I know</button>
                )}
              </div>
            )}
          </>
        }>
        {step.id === "know" ? (
          <div className="flex flex-col gap-3">
            <QuickReplies stepKey={stepKey} label={`Do you know ${first}?`} role="radiogroup" options={LEVELS.map(l => ({
              key: l.key, label: l.label, pressed: chosen === String(l.closeness), onPick: () => pick(l.closeness),
            }))} />
            <label className="composer flex items-center gap-2 px-4 py-2">
              <span className="sr-only">Or answer in words</span>
              <input value={typed} onChange={e => { setTyped(e.target.value); if (s.error) dispatch({ type: "error" }); }}
                onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); primary(); } }}
                aria-describedby="know-line" maxLength={200} placeholder={`Or type it: "we worked together"`}
                className="min-w-0 flex-1 bg-transparent py-1.5 text-[17px] font-semibold outline-none focus-visible:outline-none placeholder:text-muted" />
            </label>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <label htmlFor="voice-note" className="flex items-center justify-between px-1 text-[15px] font-extrabold">
              <span>Voice note <span className="font-semibold">(optional)</span></span>
              {listening && <span className="shimmer text-sm font-extrabold text-accent-strong">Listening…</span>}
            </label>
            <div className="composer flex items-start gap-2 p-2.5">
              <VoiceButton size="sm" label="Hold to record a voice note" onAvailable={setVoice}
                onInterim={t => { setListening(true); dispatch({ type: "set", id: "note", value: t }); }}
                onFinal={t => { setListening(false); if (t) dispatch({ type: "set", id: "note", value: t }); }} />
              <textarea id="voice-note" data-answer value={note} onChange={e => dispatch({ type: "set", id: "note", value: e.target.value })} rows={2}
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); primary(); } }}
                aria-describedby="know-line" maxLength={500}
                placeholder={voice ? `Hold the mic: how you know ${first}` : `How you know ${first}, last time you talked`}
                className="min-h-[64px] flex-1 resize-y bg-transparent px-1 py-1.5 text-[16px] font-semibold outline-none focus-visible:outline-none placeholder:text-muted" />
            </div>
          </div>
        )}
      </TalkScene>
    </div>
  );
}
