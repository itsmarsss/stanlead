"use client";
// The voice vouch (06 § The vouch: recorded audio): tap to start, tap to stop, 15 s at most
// with a countdown ring, then play it back with Retake. getUserMedia needs HTTPS (or
// localhost). If the mic is missing or denied, the parent still sends the level alone.
import { useEffect, useRef, useState } from "react";
import { AudioPlayer } from "./AudioPlayer";

export const MAX_SECONDS = 15;
// In order: Chrome and Android, then iOS Safari, then Firefox.
const MIME_ORDER = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

export function pickMime(isSupported: (t: string) => boolean): string | undefined {
  return MIME_ORDER.find(t => { try { return isSupported(t); } catch { return false; } });
}

type State = "idle" | "starting" | "recording" | "recorded" | "denied" | "unsupported";

export function VouchRecorder({ prompt, onChange }: { prompt: string; onChange: (audio: Blob | undefined) => void }) {
  const [state, setState] = useState<State>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [url, setUrl] = useState<string>();
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const release = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(t => t.stop());
    stream.current = null;
  };
  useEffect(() => {
    if (typeof window !== "undefined" && (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined")) setState("unsupported");
    return () => { if (rec.current?.state === "recording") rec.current.stop(); release(); };
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const start = async () => {
    setState("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      release();
      setState("denied");
      return;
    }
    const mimeType = pickMime(t => MediaRecorder.isTypeSupported(t));
    const r = new MediaRecorder(stream.current, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      release();
      const blob = new Blob(chunks, { type: (r.mimeType || mimeType || "audio/webm").split(";")[0] });
      setUrl(URL.createObjectURL(blob));
      setState("recorded");
      onChange(blob);
    };
    rec.current = r;
    r.start(250);
    const t0 = Date.now();
    setElapsed(0);
    setState("recording");
    timer.current = setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      setElapsed(Math.min(s, MAX_SECONDS));
      if (s >= MAX_SECONDS && r.state === "recording") r.stop();
    }, 100);
  };
  const stop = () => { if (rec.current?.state === "recording") rec.current.stop(); };
  const retake = () => { setUrl(undefined); onChange(undefined); setElapsed(0); setState("idle"); };

  if (state === "unsupported" || state === "denied") {
    return (
      <p className="rounded-card bg-soft px-4 py-3 text-[15px] text-muted">
        {state === "denied" ? "The microphone isn't available, so no voice note this time." : "This browser can't record audio."}{" "}
        You can still send your answer without one.
      </p>
    );
  }

  if (state === "recorded" && url) {
    return (
      <div className="flex flex-col gap-2">
        <AudioPlayer src={url} label="your voice note" />
        <button type="button" onClick={retake} className="min-h-11 self-start rounded-card px-2 text-[15px] font-semibold text-muted underline underline-offset-4 hover:text-ink">
          Retake
        </button>
      </div>
    );
  }

  const recording = state === "recording";
  const left = Math.max(0, Math.ceil(MAX_SECONDS - elapsed));
  const R = 34, C = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <button type="button" onClick={recording ? stop : start} disabled={state === "starting"}
        aria-label={recording ? `Stop recording, ${left} seconds left` : "Start recording a voice note"}
        className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
        <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle cx="40" cy="40" r={R} fill="none" stroke="var(--line)" strokeWidth="5" />
          {recording && <circle cx="40" cy="40" r={R} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (elapsed / MAX_SECONDS)} className="transition-[stroke-dashoffset] duration-100 ease-linear" />}
        </svg>
        <span className={`flex h-14 w-14 items-center justify-center rounded-full shadow-card transition ${recording ? "bg-ink text-bg" : "bg-accent text-on-accent pulse"}`}>
          {recording
            ? <span className="text-[20px] font-bold tabular-nums">{left}</span>
            : <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" />
              </svg>}
        </span>
      </button>
      <div className="min-w-0">
        <p className="text-[16px] font-semibold">{recording ? "Recording… tap to stop" : state === "starting" ? "Starting the mic…" : "Tap to record"}</p>
        <p className="text-[15px] text-muted">{prompt}</p>
      </div>
    </div>
  );
}
