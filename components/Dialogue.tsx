"use client";
// The dialogue pieces (D34), styled after the user's own NPC talk UI: Bridge's guide (a face,
// a name plate and a speech bubble with an ink outline and a hard shadow) asks; the user answers
// in accent reply bubbles. Every step pops its bubble in the same way, forwards and backwards:
// the bubble eases out of a small scale toward its tail and the words follow 30 ms apart.
// Earlier answers stay as a compact transcript; clicking one jumps back to edit it.
import { useEffect, useId, useRef, type ReactNode } from "react";
import { gsap, reducedMotion, useGSAP, EASE } from "./motion";

const WORD_STAGGER = 0.03;

// "**bold**" marks the words the guide stresses.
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

// Bridge's mark as the guide's face.
export function GuideFace({ size = "md" }: { size?: "sm" | "md" }) {
  return (
    <span aria-hidden className={`guide-face ${size === "sm" ? "!h-9 !w-9 !rounded-xl" : ""}`}>
      <svg viewBox="0 0 64 64" className={size === "sm" ? "h-6 w-6" : "h-9 w-9"}>
        <path d="M14 42c4-13 10-19 18-19s14 6 18 19" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
        <circle cx="14" cy="44" r="5.5" fill="#fff" /><circle cx="50" cy="44" r="5.5" fill="#fff" />
      </svg>
    </span>
  );
}

// The guide's line for the current step. `stepKey` changes on every step (and on a revisit),
// so the bubble pops in again; `dir` tilts the entrance toward where the step came from.
export function GuideLine({ text, stepKey, dir = 1, id, hint, speaker = "Bridge", children, size = "md" }: {
  text: string; stepKey: string; dir?: 1 | -1; id?: string; hint?: ReactNode; speaker?: string; children?: ReactNode; size?: "sm" | "md";
}) {
  const root = useRef<HTMLDivElement>(null);
  const autoId = useId();
  const lineId = id ?? `guide-${autoId}`;

  useGSAP(() => {
    const el = root.current;
    if (!el || reducedMotion()) return;
    const bubble = el.querySelector<HTMLElement>("[data-bubble]");
    const ws = el.querySelectorAll<HTMLElement>("[data-w]");
    gsap.fromTo(bubble, { opacity: 0, scale: 0.82, y: 10 * dir, rotate: -2 * dir, transformOrigin: "34px 100%" },
      { opacity: 1, scale: 1, y: 0, rotate: 0, duration: 0.42, ease: EASE, clearProps: "opacity,transform" });
    gsap.fromTo(ws, { opacity: 0, y: 7, scale: 0.6 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: EASE, stagger: WORD_STAGGER, delay: 0.08, clearProps: "opacity,transform" });
  }, { scope: root, dependencies: [stepKey] });

  return (
    <div ref={root} className="flex flex-col gap-3">
      <div className="flex items-end gap-3">
        <GuideFace size={size === "sm" ? "sm" : "md"} />
        <span className="name-plate mb-1">{speaker}</span>
      </div>
      <div data-bubble className={`bubble ${size === "sm" ? "!text-[18px] sm:!text-[19px]" : ""}`}>
        <p id={lineId} className="m-0">
          {words(text).map((x, i) => {
            const span = <span key={i} data-w={/\S/.test(x.w) ? "" : undefined} className="w">{x.w}</span>;
            return x.b ? <b key={i}>{span}</b> : span;
          })}
        </p>
        {children}
      </div>
      {hint && <p className="px-1 text-[14px] leading-snug text-muted">{hint}</p>}
      {/* Screen readers hear each new line once, as plain text. */}
      <span className="sr-only" aria-live="polite">{plainLine(text)}</span>
    </div>
  );
}

export type TranscriptItem = { key: string; question: string; answer: string; onJump?: () => void; ahead?: boolean };

// The compact transcript: each earlier question in a line, the answer as a reply bubble on the
// right. Bubbles are buttons that jump back to that step.
export function Transcript({ items, label = "Your answers so far" }: { items: TranscriptItem[]; label?: string }) {
  const list = useRef<HTMLOListElement>(null);
  const keys = items.map(i => i.key + ":" + i.answer).join("|");
  useGSAP(() => {
    const root = list.current;
    if (!root || reducedMotion()) return;
    const fresh = [...root.querySelectorAll<HTMLElement>("[data-t]")].filter(el => !el.dataset.entered);
    fresh.forEach(el => { el.dataset.entered = "1"; });
    if (fresh.length) gsap.from(fresh, { opacity: 0, y: 6, scale: 0.9, transformOrigin: "100% 50%", duration: 0.28, ease: EASE, stagger: WORD_STAGGER, clearProps: "opacity,transform" });
  }, { scope: list, dependencies: [keys] });
  if (!items.length) return null;
  return (
    <ol ref={list} aria-label={label} className="flex flex-col gap-2">
      {items.map(t => (
        <li key={t.key} data-t data-ahead={t.ahead || undefined} className="flex items-center justify-end gap-3 [&[data-ahead]_.reply]:border-dashed">
          <span className="min-w-0 shrink truncate text-[13px] font-semibold text-muted">{t.question}</span>
          {t.onJump ? (
            <button type="button" onClick={t.onJump} aria-label={`${t.question}: ${t.answer || "skipped"}. Edit`}
              className={`reply min-w-0 max-w-[70%] ${t.answer ? "" : "reply-empty"}`}>
              <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{t.answer || "Skipped"}</span>
              <EditIcon />
            </button>
          ) : (
            <span className={`reply min-w-0 max-w-[70%] ${t.answer ? "" : "reply-empty"}`}><span className="line-clamp-2 [overflow-wrap:anywhere]">{t.answer || "Skipped"}</span></span>
          )}
        </li>
      ))}
    </ol>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-3.5 w-3.5 shrink-0 opacity-80" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

export type QuickReply = { key: string; label: string; sub?: string; pressed?: boolean; onPick: () => void; disabled?: boolean };

// Quick replies: pills with a keycap number (keys 1–9 pick them when the caller binds them).
export function QuickReplies({ options, stepKey, label, role = "group", numbered = true }: {
  options: QuickReply[]; stepKey: string; label: string; role?: "group" | "radiogroup"; numbered?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    if (!ref.current || reducedMotion()) return;
    gsap.fromTo(ref.current.children, { opacity: 0, y: 8, scale: 0.8 }, { opacity: 1, y: 0, scale: 1, duration: 0.3, ease: EASE, stagger: WORD_STAGGER, delay: 0.12, clearProps: "opacity,transform" });
  }, { scope: ref, dependencies: [stepKey] });
  return (
    <div ref={ref} role={role} aria-label={label} className="flex flex-wrap gap-2.5">
      {options.map((o, i) => (
        <button key={o.key} type="button" onClick={o.onPick} disabled={o.disabled}
          {...(role === "radiogroup" ? { role: "radio", "aria-checked": !!o.pressed } : { "aria-pressed": o.pressed })}
          className={`qr ${numbered ? "" : "qr-plain"} disabled:opacity-50`}>
          {numbered && <span className="k" aria-hidden>{i + 1}</span>}
          <span className="flex flex-col">
            <span>{o.label}</span>
            {o.sub && <span className={`font-sans text-[12px] font-bold ${o.pressed ? "text-paper" : "text-muted"}`}>{o.sub}</span>}
          </span>
        </button>
      ))}
    </div>
  );
}

// "Step 2 of 4" with a dot per step. Reached steps are buttons.
export function StepDots({ index, total, furthest, labels, onJump }: {
  index: number; total: number; furthest: number; labels: string[]; onJump: (i: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[13px] font-bold tabular-nums text-muted">Step {index + 1} of {total}</span>
      <ol className="flex items-center gap-1.5" aria-label="Steps">
        {Array.from({ length: total }, (_, i) => (
          <li key={i} className="flex">
            <button type="button" disabled={i > furthest} onClick={() => onJump(i)} aria-label={`${labels[i]}${i === index ? " (current)" : ""}`}
              aria-current={i === index ? "step" : undefined} data-done={i < index || (i <= furthest && i !== index)}
              className="step-dot disabled:cursor-default disabled:opacity-40" />
          </li>
        ))}
      </ol>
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

// Back and Next (or the step's own primary label), with the shortcuts spelled out once.
export function DialogueNav({ canBack, onBack, primary, onPrimary, busy, secondary, hint = true }: {
  canBack: boolean; onBack: () => void; primary: string; onPrimary: () => void; busy?: boolean; secondary?: ReactNode; hint?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} disabled={!canBack} className="btn btn-ghost btn-sm -ml-3" aria-keyshortcuts="Alt+ArrowLeft">
          <span aria-hidden>←</span> Back
        </button>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {secondary}
          <button type="button" onClick={onPrimary} disabled={busy} className="btn btn-primary min-w-[140px]" aria-keyshortcuts="Alt+ArrowRight">
            {primary} <span aria-hidden className="nudge">→</span>
          </button>
        </div>
      </div>
      {hint && (
        <p className="hidden text-right text-[12px] text-muted sm:block">
          <kbd className="kbd">Enter</kbd> next · <kbd className="kbd">Shift</kbd>+<kbd className="kbd">Enter</kbd> new line · <kbd className="kbd">Alt</kbd>+<kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd> back and forth
        </p>
      )}
    </div>
  );
}
