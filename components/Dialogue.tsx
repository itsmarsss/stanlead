"use client";
// The question flow (D34): one question at a time, Typeform-style. A big condensed question
// (its **stressed** words in serif italic), the answer under it (a big underlined field and/or
// choice rows with keys), Back and OK under that. Every step slides in from below (from above
// going back) with an ease-out, the words 30 ms apart. Earlier answers stay as quiet lines
// above the question; clicking one goes back to edit it. Used full-page on the input screen and
// as an overlay for the questions asked later (do you know them, the vouch).
import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { gsap, reducedMotion, useGSAP, EASE } from "./motion";

const STAGGER = 0.03;

// "**x**" marks the stressed words.
function words(text: string) {
  const out: { w: string; b: boolean }[] = [];
  text.split(/(\*\*[^*]+\*\*)/).forEach(part => {
    const bold = part.startsWith("**") && part.endsWith("**");
    const t = bold ? part.slice(2, -2) : part;
    t.split(/(\s+)/).filter(Boolean).forEach(w => out.push({ w, b: bold }));
  });
  return out;
}
export const plainLine = (text: string) => text.replace(/\*\*/g, "");

// The question as a heading, word by word.
export function Question({ text, id, small, as: Tag = "h2" }: { text: string; id?: string; small?: boolean; as?: "h1" | "h2" | "p" }) {
  return (
    <Tag id={id} className={`flow-q ${small ? "flow-q-sm" : ""}`}>
      <span aria-hidden>
        {words(text).map((x, i) => {
          if (!/\S/.test(x.w)) return <span key={i}>{x.w}</span>;
          return x.b ? <em key={i} data-w className="w">{x.w}</em> : <span key={i} data-w className="w">{x.w}</span>;
        })}
      </span>
      <span className="sr-only">{plainLine(text)}</span>
    </Tag>
  );
}

export type Progress = { index: number; total: number; furthest: number; labels: string[]; onJump: (i: number) => void };

export function QuestionScene({ question, eyebrow, number, hint, stepKey, dir = 1, lineId, progress, transcript, children, footer, aside, top, overlay, label, small }: {
  question: string; eyebrow?: string; number?: number; hint?: ReactNode; stepKey: string; dir?: 1 | -1; lineId: string;
  progress?: Progress; transcript?: ReactNode; children?: ReactNode; footer?: ReactNode; aside?: ReactNode; top?: ReactNode;
  overlay?: boolean; label?: string; small?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const wipe = useRef<HTMLDivElement>(null);

  // Overlays open behind a colour block that sweeps up and away.
  useLayoutEffect(() => {
    if (!overlay || !wipe.current || !root.current || reducedMotion()) return;
    const tl = gsap.timeline();
    tl.set(root.current, { opacity: 0 })
      .fromTo(wipe.current, { scaleY: 0, transformOrigin: "50% 100%" }, { scaleY: 1, duration: 0.32, ease: "power3.in" })
      .set(root.current, { opacity: 1 })
      .to(wipe.current, { scaleY: 0, transformOrigin: "50% 0%", duration: 0.42, ease: EASE });
    return () => { tl.kill(); };
  }, [overlay]);

  // Each step slides in: the eyebrow, the words, then the answer, 30 ms apart.
  useGSAP(() => {
    const el = stage.current;
    if (!el || reducedMotion()) return;
    const y = 48 * dir;
    gsap.fromTo(el.querySelectorAll("[data-in]"), { opacity: 0, y }, { opacity: 1, y: 0, duration: 0.55, ease: EASE, stagger: 0.06, clearProps: "opacity,transform" });
    gsap.fromTo(el.querySelectorAll("[data-w]"), { opacity: 0, y: "0.5em" }, { opacity: 1, y: 0, duration: 0.5, ease: EASE, stagger: STAGGER, delay: 0.04, clearProps: "opacity,transform" });
  }, { scope: stage, dependencies: [stepKey] });

  return (
    <>
      {overlay && <div ref={wipe} aria-hidden className="flow-wipe" />}
      <div ref={root} className={`flow ${overlay ? "flow-overlay" : ""}`} role={overlay ? "dialog" : undefined} aria-modal={overlay || undefined} aria-label={overlay ? label : undefined}>
        {top}
        {progress && <ProgressBar {...progress} />}
        <div ref={stage} className="flow-stage">
          {transcript}
          <div className="flex flex-col gap-4">
            {(eyebrow || number) && (
              <p data-in className="flow-eyebrow">
                {number !== undefined && <span className="n">{String(number).padStart(2, "0")}</span>}
                {eyebrow && <span>{number !== undefined && <span aria-hidden>→ </span>}{eyebrow}</span>}
              </p>
            )}
            <Question text={question} id={lineId} small={small} />
            {hint && <p data-in className="max-w-[60ch] text-[17px] text-muted">{hint}</p>}
          </div>
          <div data-in className="flex flex-col gap-4">{children}</div>
          {footer && <div data-in>{footer}</div>}
          {aside}
        </div>
        {/* Screen readers hear each new question once. */}
        <span className="sr-only" aria-live="polite">{plainLine(question)}</span>
      </div>
    </>
  );
}

// One bar per step across the top; reached steps are buttons. "2 / 4" beside it.
export function ProgressBar({ index, total, furthest, labels, onJump }: Progress) {
  return (
    <div className="mx-auto flex w-full max-w-[820px] items-center gap-4 px-5 pt-6 sm:px-10">
      <ol className="flex flex-1 gap-1.5" aria-label="Steps">
        {Array.from({ length: total }, (_, i) => (
          <li key={i} className="flex flex-1">
            <button type="button" disabled={i > furthest} onClick={() => onJump(i)} aria-label={`${labels[i]}${i === index ? " (current)" : ""}`}
              aria-current={i === index ? "step" : undefined} data-done={i < index || (i <= furthest && i !== index)}
              className="flex h-6 w-full items-center disabled:cursor-default">
              <span className="flow-seg" data-done={i < index || (i <= furthest && i !== index)} aria-current={i === index ? "step" : undefined} />
            </button>
          </li>
        ))}
      </ol>
      <span className="shrink-0 font-serif text-[20px] italic tabular-nums text-muted">{index + 1} / {total}</span>
    </div>
  );
}

export type TranscriptItem = { key: string; question: string; answer: string; onJump?: () => void; ahead?: boolean };

// Earlier answers: quiet lines ("Your goal  Get my first…  ✎"); each one goes back to edit it.
export function Transcript({ items, label = "Your answers so far" }: { items: TranscriptItem[]; label?: string }) {
  const list = useRef<HTMLOListElement>(null);
  const keys = items.map(i => i.key + ":" + i.answer).join("|");
  useGSAP(() => {
    const root = list.current;
    if (!root || reducedMotion()) return;
    const fresh = [...root.querySelectorAll<HTMLElement>("[data-t]")].filter(el => !el.dataset.entered);
    fresh.forEach(el => { el.dataset.entered = "1"; });
    if (fresh.length) gsap.from(fresh, { opacity: 0, y: -8, duration: 0.35, ease: EASE, stagger: STAGGER, clearProps: "opacity,transform" });
  }, { scope: list, dependencies: [keys] });
  if (!items.length) return null;
  return (
    <ol ref={list} aria-label={label} className="flex flex-col gap-1.5 border-l-2 border-line pl-4">
      {items.map(t => {
        const body = (
          <>
            <span className="shrink-0 text-[12px] font-bold uppercase tracking-[.14em]">{t.question}</span>
            <span className={`a min-w-0 truncate ${t.answer ? "" : "font-serif italic !font-normal text-muted"}`}>{t.answer || "Skipped"}</span>
            {t.onJump && <EditIcon />}
          </>
        );
        return (
          <li key={t.key} data-t data-ahead={t.ahead || undefined} className="flex min-w-0">
            {t.onJump
              ? <button type="button" onClick={t.onJump} aria-label={`${t.question}: ${t.answer || "skipped"}. Edit`} className="flow-past min-w-0">{body}</button>
              : <span className="flow-past min-w-0">{body}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-3.5 w-3.5 shrink-0 self-center" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

export type QuickReply = { key: string; label: string; sub?: string; pressed?: boolean; onPick: () => void; disabled?: boolean };

// Choices: rows with a key (keys 1–9 pick them when the caller binds them).
export function QuickReplies({ options, stepKey, label, role = "group", numbered = true, small }: {
  options: QuickReply[]; stepKey: string; label: string; role?: "group" | "radiogroup"; numbered?: boolean; small?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!ref.current || reducedMotion()) return;
    gsap.fromTo(ref.current.children, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.45, ease: EASE, stagger: STAGGER, delay: 0.12, clearProps: "opacity,transform" });
  }, { scope: ref, dependencies: [stepKey] });
  return (
    <div ref={ref} role={role} aria-label={label} className="flex max-w-[520px] flex-col gap-2">
      {options.map((o, i) => (
        <button key={o.key} type="button" onClick={o.onPick} disabled={o.disabled}
          {...(role === "radiogroup" ? { role: "radio", "aria-checked": !!o.pressed } : { "aria-pressed": o.pressed })}
          className={`choice ${small ? "choice-sm" : ""} disabled:opacity-50`}>
          {numbered && <span className="k" aria-hidden>{i + 1}</span>}
          <span className="flex min-w-0 flex-col">
            <span>{o.label}</span>
            {o.sub && <span className="sub">{o.sub}</span>}
          </span>
          <span aria-hidden className="tick">✓</span>
        </button>
      ))}
    </div>
  );
}

// Alt+← / Alt+→ step back and forward (and stop the browser's own history shortcut).
export function useDialogueKeys(onBack: () => void, onNext: () => void, enabled = true) {
  const latest = useRef({ onBack, onNext });
  latest.current = { onBack, onNext };
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); latest.current.onBack(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); latest.current.onNext(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

// OK (or the step's own label) with "press Enter", and Back.
export function DialogueNav({ canBack, onBack, primary, onPrimary, busy, secondary, hint = true }: {
  canBack: boolean; onBack: () => void; primary: string; onPrimary: () => void; busy?: boolean; secondary?: ReactNode; hint?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <button type="button" onClick={onPrimary} disabled={busy} className="btn btn-primary btn-lg group min-w-[120px]" aria-keyshortcuts="Alt+ArrowRight">
        {primary} <span aria-hidden className="nudge">→</span>
      </button>
      {hint && <span className="hidden text-[13px] text-muted sm:inline">press <b className="font-semibold text-ink">Enter ↵</b></span>}
      {secondary}
      <button type="button" onClick={onBack} disabled={!canBack} className="btn btn-ghost btn-sm ml-auto disabled:invisible" aria-keyshortcuts="Alt+ArrowLeft">
        <span aria-hidden>↑</span> Back
      </button>
    </div>
  );
}
