"use client";
// A voice note player for the Path Card (06 § The vouch): one big play button, a progress bar
// and the time. Never autoplays (iOS needs a tap). MediaRecorder webm often reports an
// Infinity duration until it has played through, so the bar waits for a finite one.
import { useEffect, useRef, useState } from "react";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function AudioPlayer({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number>();
  const [failed, setFailed] = useState(false);

  useEffect(() => { setPlaying(false); setTime(0); setDuration(undefined); setFailed(false); }, [src]);

  const toggle = async () => {
    const a = ref.current;
    if (!a) return;
    if (!a.paused) { a.pause(); return; }
    try { await a.play(); } catch { setFailed(true); }
  };
  const onMeta = () => {
    const d = ref.current?.duration;
    if (d !== undefined && Number.isFinite(d)) setDuration(d);
  };
  const progress = duration ? Math.min(1, time / duration) : 0;

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 pr-4 shadow-card">
      <audio ref={ref} src={src} preload="metadata"
        onLoadedMetadata={onMeta} onDurationChange={onMeta}
        onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={e => { setPlaying(false); onMeta(); setTime(e.currentTarget.duration || 0); }}
        onError={() => setFailed(true)} />
      <button type="button" onClick={toggle} aria-label={`${playing ? "Pause" : "Play"} ${label}`}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-white shadow-card transition hover:brightness-110 active:scale-95">
        {playing
          ? <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden><rect x="5" y="4" width="3.5" height="12" rx="1" /><rect x="11.5" y="4" width="3.5" height="12" rx="1" /></svg>
          : <svg viewBox="0 0 20 20" className="ml-0.5 h-5 w-5" fill="currentColor" aria-hidden><path d="M6 4.2v11.6a.8.8 0 0 0 1.2.7l9.3-5.8a.8.8 0 0 0 0-1.4L7.2 3.5A.8.8 0 0 0 6 4.2z" /></svg>}
      </button>
      <div className="min-w-0 flex-1">
        <div className="h-1.5 overflow-hidden rounded-full bg-[#ECECE8]" role="progressbar" aria-label={`${label} progress`}
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <div className="h-full rounded-full bg-accent transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
        </div>
        <p className="mt-1 text-[13px] tabular-nums text-muted">
          {failed ? <span className="text-warn">This recording can&apos;t play here.</span>
            : <>{clock(time)}{duration ? ` / ${clock(duration)}` : ""}</>}
        </p>
      </div>
    </div>
  );
}
