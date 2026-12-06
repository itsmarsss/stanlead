"use client";
// Hold-to-talk speech input (dev/docs/06-frontend.md § Voice → Web Speech, D10). Only the
// transcript leaves the browser. Renders nothing when Web Speech is missing or denied, so the
// parent's text field is the fallback.
import { useEffect, useRef, useState } from "react";

type Recognition = {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

export function speechRecognition(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function VoiceButton({ onInterim, onFinal, onAvailable, size = "lg", label = "Hold to speak" }: {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onAvailable?: (ok: boolean) => void;
  size?: "lg" | "sm";
  label?: string;
}) {
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const finalText = useRef("");
  const active = useRef(false);
  const cb = useRef({ onInterim, onFinal });
  cb.current = { onInterim, onFinal };

  useEffect(() => {
    const SR = speechRecognition();
    if (!SR) { onAvailable?.(false); return; }
    const r = new SR();
    r.continuous = true; r.interimResults = true; r.lang = navigator.language || "en-US";
    r.onresult = e => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText.current += res[0].transcript + " "; else interim += res[0].transcript;
      }
      cb.current.onInterim((finalText.current + interim).trim());
    };
    r.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { setAvailable(false); onAvailable?.(false); }
    };
    r.onend = () => { active.current = false; setListening(false); cb.current.onFinal(finalText.current.trim()); };
    rec.current = r;
    setAvailable(true);
    onAvailable?.(true);
    return () => { r.onend = null; try { r.abort(); } catch {} };
    // Created once: re-creating the recogniser on a re-render would cut speech off mid-sentence.
  }, []);

  // Recognition must start from a user gesture (pointerdown or Space).
  const start = () => {
    if (!rec.current || active.current) return;
    finalText.current = "";
    try { rec.current.start(); active.current = true; setListening(true); } catch {}
  };
  const stop = () => { if (active.current) try { rec.current?.stop(); } catch {} };

  if (!available) return null;
  const dim = size === "lg" ? "h-16 w-16 sm:h-[72px] sm:w-[72px]" : "h-11 w-11";
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={listening}
      title={label}
      onPointerDown={e => { e.preventDefault(); start(); }}
      onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      onKeyDown={e => { if (e.key === " " && !e.repeat) { e.preventDefault(); start(); } }}
      onKeyUp={e => { if (e.key === " ") { e.preventDefault(); stop(); } }}
      onContextMenu={e => e.preventDefault()}
      className={`${dim} shrink-0 touch-none select-none rounded-full transition duration-200 ${listening
        ? "pulse scale-110 bg-accent text-white"
        : size === "lg" ? "bg-accent-soft text-accent hover:scale-105" : "bg-soft text-ink hover:bg-accent-soft hover:text-accent"}`}
    >
      <svg viewBox="0 0 24 24" className={size === "lg" ? "mx-auto h-7 w-7 sm:h-8 sm:w-8" : "mx-auto h-5 w-5"} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
      </svg>
    </button>
  );
}
