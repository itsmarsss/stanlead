// Beat 10, the vouch: a generic modern phone (no brand marks) rotates in from depth showing the
// Path Card as Maya opens it (TargetView on main): the ladder climbs Found → Confirmed →
// Vouched, Jordan's voice note plays with a live waveform driven by the audio and word-timed
// captions, labelled "example voice" (scratch TTS, no real person), then "Book a call with Kay"
// is tapped and resolves to stan.store/kaybeauty.
//
// Audio: `audioSrc` (default public/audio/v2/vouch-example.wav, from the audio agent). If the file
// is missing the player falls back to a synthetic waveform and placeholder caption, so the shot
// still renders. Timing: the first of `timingSrcs` that exists (default audio/v2/vouch-timing.json,
// shape { shots: [{ words, captions }] }; also { words } or a bare words array; seconds).
import React, { useEffect, useState } from "react";
import { Audio, continueRender, delayRender, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { getWaveformPortion, useAudioData, visualizeAudio } from "@remotion/media-utils";
import { CARD, CREATOR_INFO, PATH } from "./data";
import { APP, Avatar, Camera, CamKey, CheckIcon, ease, FILM_FONT, Glow, Logo, rng, SHADOW, SourceChip, Sweep, UI_FONT, useSpring } from "./kit";

type Word = { text: string; start: number; end: number };
// caption line windows from the timing file (shots[0].captions), when present
const LINES: { current: { start: number; end: number }[] } = { current: [] };

export const phonePathCardEvents = (at = 0, voiceAt = 96, voiceDur = 6) => {
  const v = at + voiceAt;
  const end = v + Math.round(voiceDur * 30);
  return {
    phoneIn: at,              // SFX: glass whoosh
    confirmed: at + 46,       // ladder rung 2
    vouched: at + 70,         // ladder rung 3 pops (SFX: ping)
    voiceStart: v,            // play tap; the vouch audio starts here
    voiceEnd: end,
    bookTap: end + 18,        // tap "Book a call with Kay" (SFX: tap)
    stanPage: end + 26,       // Stan page opens; the URL pill + booking card land beside the phone (hold ~1.5 s)
  };
};

/** Resolves whether a static file exists (HEAD), holding the render until it knows. */
function useExists(src: string | null): boolean | null {
  const [ok, setOk] = useState<boolean | null>(src ? null : false);
  const [handle] = useState(() => (src ? delayRender(`probe ${src}`) : null));
  useEffect(() => {
    if (!src || handle === null) return;
    fetch(src, { method: "HEAD" }).then(r => setOk(r.ok)).catch(() => setOk(false)).finally(() => continueRender(handle));
  }, [src, handle]);
  return ok;
}

function useTiming(srcs: string[]): Word[] | null {
  const [words, setWords] = useState<Word[] | null>(null);
  const [handle] = useState(() => delayRender("vouch timing"));
  useEffect(() => {
    (async () => {
      for (const s of srcs) {
        try {
          const r = await fetch(s);
          if (!r.ok) continue;
          const j = await r.json();
          const src = Array.isArray(j) ? j : j.shots?.[0] ?? j;
          if (Array.isArray(src.captions)) LINES.current = src.captions.map((c: { start: number; end: number }) => ({ start: +c.start, end: +c.end }));
          const arr = (Array.isArray(src) ? src : src.words ?? src.segments ?? []) as { text?: string; word?: string; start: number; end: number }[];
          const w = arr.map(x => ({ text: (x.text ?? x.word ?? "").trim(), start: +x.start, end: +x.end })).filter(x => x.text);
          if (w.length) { setWords(w); break; }
        } catch { /* try the next */ }
      }
      continueRender(handle);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return words;
}

export const PhonePathCard: React.FC<{
  at?: number; voiceAt?: number; audioSrc?: string; timingSrcs?: string[]; x?: number; scale?: number; playAudio?: boolean;
}> = ({
  at = 0, voiceAt = 96, audioSrc = staticFile("audio/v2/vouch-example.wav"),
  timingSrcs = [staticFile("audio/v2/vouch-timing.json")], x = 960, scale = 1.08, playAudio = true,
}) => {
  const exists = useExists(audioSrc);
  const words = useTiming(timingSrcs);
  if (exists === null) return null;
  return exists
    ? <WithAudio at={at} voiceAt={voiceAt} src={audioSrc} words={words} x={x} scale={scale} playAudio={playAudio} />
    : <PhoneShot at={at} voiceAt={voiceAt} words={words} x={x} scale={scale} dur={6} />;
};

const WithAudio: React.FC<{ at: number; voiceAt: number; src: string; words: Word[] | null; x: number; scale: number; playAudio: boolean }> = ({ at, voiceAt, src, words, x, scale, playAudio }) => {
  const data = useAudioData(src);
  const { fps } = useVideoConfig();
  const frame = useCurrentFrame();
  if (!data) return null;
  const dur = data.durationInSeconds;
  const v = at + voiceAt;
  const t = (frame - v) / fps;
  const shape = getWaveformPortion({ audioData: data, startTimeInSeconds: 0, durationInSeconds: dur, numberOfSamples: BARS }).map(b => b.amplitude);
  const live = t >= 0 && t < dur ? visualizeAudio({ fps, frame: frame - v, audioData: data, numberOfSamples: 16 }) : null;
  const energy = live ? Math.min(1, live.slice(0, 8).reduce((a, b) => a + b, 0) * 1.6) : 0;
  return (
    <>
      {playAudio && <Sequence from={v} layout="none"><Audio src={src} /></Sequence>}
      <PhoneShot at={at} voiceAt={voiceAt} words={words} x={x} scale={scale} dur={dur} shape={shape} energy={energy} />
    </>
  );
};

const BARS = 38;

const PhoneShot: React.FC<{ at: number; voiceAt: number; words: Word[] | null; x: number; scale: number; dur: number; shape?: number[]; energy?: number }> = ({ at, voiceAt, words, x, scale, dur, shape, energy }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = phonePathCardEvents(at, voiceAt, dur);

  const inP = sp(ev.phoneIn, { damping: 22, stiffness: 55, mass: 1.2 });
  // 3D only while it rotates in from depth; then 2D (a slow sway) so text stays crisp under push-ins
  const in3d = inP < 0.995;
  const ry = interpolate(inP, [0, 1], [62, 0]);
  const rx = interpolate(inP, [0, 1], [14, 0]);
  const z = interpolate(inP, [0, 1], [-900, 0]);
  const sway = Math.sin(frame / 60) * 0.6 * Math.min(1, inP);
  const keys: CamKey[] = [
    { f: at, cx: 960, cy: 540, s: 1.0 }, { f: ev.confirmed - 10, cx: 960, cy: 540, s: 1.02 },
    { f: ev.vouched - 4, cx: 1060, cy: 300, s: 1.6 }, { f: ev.voiceStart - 16, cx: 1060, cy: 310, s: 1.64 },
    { f: ev.voiceStart + 8, cx: 1190, cy: 640, s: 1.85 }, { f: ev.voiceEnd + 6, cx: 1190, cy: 640, s: 1.96 },
    { f: ev.bookTap + 2, cx: 1120, cy: 850, s: 1.5 }, { f: ev.stanPage + 4, cx: 1120, cy: 840, s: 1.5 },
    { f: ev.stanPage + 26, cx: 1280, cy: 600, s: 0.95 }, { f: ev.stanPage + 90, cx: 1270, cy: 600, s: 0.98 },
  ];

  const rung = frame >= ev.vouched ? 2 : frame >= ev.confirmed ? 1 : 0;
  const t = (frame - ev.voiceStart) / 30;
  const progress = Math.max(0, Math.min(1, t / dur));
  const playing = t >= 0 && t < dur;

  // synthetic waveform shape if no audio
  const r = rng(11);
  const bars = shape ?? Array.from({ length: BARS }, (_, i) => (Math.sin((i / (BARS - 1)) * Math.PI) * 0.6 + 0.4) * (0.35 + r() * 0.65));
  const maxB = Math.max(...bars, 0.01);
  const synthEnergy = playing ? 0.5 + 0.5 * Math.abs(Math.sin(frame / 3.1) * Math.cos(frame / 5.3)) : 0;
  const en = energy ?? synthEnergy;

  const book = sp(ev.bookTap, { damping: 14, stiffness: 200 });
  const stan = sp(ev.stanPage, { damping: 17, stiffness: 120 });
  const tapD = frame - ev.bookTap;

  const W = 390, H = 844;
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={keys}>
      <Glow x={x} y={540} r={760} opacity={0.4} />
      <Glow x={x + 120} y={640} r={420} color="214,31,105" opacity={playing ? 0.12 + 0.18 * en : 0.08} />
      <div style={{ position: "absolute", inset: 0, perspective: in3d ? 2600 : undefined }}>
      <div style={{
        position: "absolute", left: x - W / 2, top: 540 - H / 2, width: W, height: H,
        transform: in3d ? `translateZ(${z}px) rotateY(${ry}deg) rotateX(${rx}deg) scale(${scale})` : `rotate(${sway}deg) scale(${scale})`,
        transformStyle: in3d ? "preserve-3d" : undefined,
        opacity: Math.min(1, inP * 2),
      }}>
        {/* body */}
        <div style={{
          position: "absolute", inset: -14, borderRadius: 66, background: "linear-gradient(140deg, #3A3F55 0%, #12151F 40%, #2A2F44 100%)",
          boxShadow: `inset 0 0 0 2px rgba(255,255,255,.14), inset 0 0 0 5px #0A0C12, ${SHADOW(2.2)}`,
        }} />
        {/* side keys */}
        <i style={{ position: "absolute", right: -17, top: 190, width: 4, height: 84, borderRadius: 3, background: "#2A2F44" }} />
        <i style={{ position: "absolute", left: -17, top: 160, width: 4, height: 54, borderRadius: 3, background: "#2A2F44" }} />
        {/* screen */}
        <div style={{ position: "absolute", inset: 0, borderRadius: 52, overflow: "hidden", background: APP.bg, color: APP.ink }}>
          {/* status */}
          <div style={{ height: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 30px", fontSize: 14, fontWeight: 600 }}>
            <span>9:41</span>
            <span style={{ width: 12, height: 12, borderRadius: 12, background: "#0A0C12" }} />
            <span style={{ display: "flex", gap: 2, alignItems: "flex-end" }}>{[5, 8, 11, 13].map(h => <i key={h} style={{ width: 3, height: h, borderRadius: 1, background: APP.ink }} />)}</span>
          </div>
          <div style={{ padding: "0 18px", display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottom: `1px solid ${APP.line}`, margin: "0 -18px", padding: "4px 18px 12px" }}>
              <Logo size={17} />
              <span style={{ fontSize: 13, fontWeight: 500, color: APP.muted }}>Path Card</span>
            </div>
            <Ladder rung={rung} frame={frame} ev={ev} />
            <div>
              <div style={{ fontSize: 23, fontWeight: 600, lineHeight: 1.2 }}>{CREATOR_INFO.name} would like to talk with you</div>
              <div style={{ fontSize: 15, marginTop: 6 }}>about <b style={{ fontWeight: 600 }}>a skincare brand deal</b>.</div>
              <div style={{ fontSize: 13.5, color: APP.muted, marginTop: 4 }}>{CREATOR_INFO.about}</div>
            </div>

            {/* how you're connected (compact chain) */}
            <div style={{ border: `1px solid ${APP.line}`, borderRadius: APP.radius, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              {PATH.nodes.map((n, i) => (
                <div key={n.name} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <Avatar name={n.name} size={30} tone={i === 2 ? "ink" : "soft"} />
                  <span style={{ fontSize: 14.5, fontWeight: 600 }}>{i === 2 ? "You" : n.name}</span>
                  {i === 1 && <SourceChip label={PATH.receiptChip.split(" ·")[0]} style={{ fontSize: 11.5, padding: "2px 8px", marginLeft: "auto" }} />}
                </div>
              ))}
            </div>

            {/* Jordan's voice */}
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontSize: 17, fontWeight: 600 }}>Jordan's voice</span>
                <span style={{ fontSize: 11.5, fontWeight: 600, color: APP.muted, border: `1px dashed #B0B0B0`, borderRadius: 999, padding: "2px 9px" }}>{CARD.vouchLabel}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, border: `1px solid ${APP.line}`, borderRadius: 18, padding: "10px 14px 10px 10px", boxShadow: "0 1px 2px rgba(0,0,0,.04), 0 2px 8px rgba(0,0,0,.05)" }}>
                <span style={{
                  width: 46, height: 46, borderRadius: 46, background: APP.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  transform: `scale(${frame >= ev.voiceStart - 4 && frame < ev.voiceStart + 6 ? 0.9 : 1})`, boxShadow: playing ? `0 0 0 ${4 + 6 * en}px rgba(214,31,105,.16)` : undefined,
                }}>
                  {playing
                    ? <svg viewBox="0 0 20 20" width="20" height="20" fill="#fff"><rect x="5" y="4" width="3.5" height="12" rx="1" /><rect x="11.5" y="4" width="3.5" height="12" rx="1" /></svg>
                    : <svg viewBox="0 0 20 20" width="20" height="20" fill="#fff"><path d="M6.5 4.2v11.6a.8.8 0 0 0 1.2.7l9.3-5.8a.8.8 0 0 0 0-1.4L7.7 3.5a.8.8 0 0 0-1.2.7z" /></svg>}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 2.5, height: 38 }}>
                    {bars.map((b, i) => {
                      const past = i / BARS < progress;
                      const near = playing ? Math.exp(-Math.abs(i / BARS - progress) * 18) : 0;
                      const h = Math.max(0.12, (b / maxB) * (0.75 + 0.5 * near * en));
                      return <i key={i} style={{ flex: 1, height: `${Math.min(1, h) * 100}%`, borderRadius: 3, background: past ? APP.accent : "#DADADA" }} />;
                    })}
                  </div>
                  <div style={{ fontSize: 12, color: APP.muted, fontVariantNumeric: "tabular-nums", marginTop: 3 }}>
                    0:{String(Math.floor(progress * dur)).padStart(2, "0")} / 0:{String(Math.round(dur)).padStart(2, "0")}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginTop: 10 }}>
                <span style={{ color: APP.ok }}>✓</span>
                <span>Jordan Park vouched for Kay on Dec 5.</span>
              </div>
            </div>
          </div>

          {/* bottom bar: Book a call */}
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, borderTop: `1px solid ${APP.line}`, background: APP.bg, padding: "12px 16px 30px" }}>
            <div style={{
              position: "relative", height: 52, borderRadius: APP.radiusSm, background: frame >= ev.bookTap ? APP.accentStrong : APP.accent, color: "#fff",
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 600, overflow: "hidden",
              transform: `scale(${tapD >= -2 && tapD < 6 ? 0.97 : 1})`,
            }}>
              {CARD.bookCta}
              {tapD >= 0 && tapD < 24 && <span style={{ position: "absolute", left: "50%", top: "50%", width: 20 + tapD * 18, height: 20 + tapD * 18, marginLeft: -(10 + tapD * 9), marginTop: -(10 + tapD * 9), borderRadius: 999, background: "rgba(255,255,255,.25)", opacity: 1 - tapD / 24 }} />}
            </div>
            <div style={{ width: 120, height: 5, borderRadius: 5, background: APP.ink, margin: "12px auto 0" }} />
          </div>

          {/* the Stan page opens inside the phone (generic: URL text only, no Stan branding) */}
          {frame >= ev.stanPage - 1 && (
            <div style={{
              position: "absolute", inset: 0, top: 44, zIndex: 5, background: APP.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24,
              boxShadow: "0 -10px 30px rgba(0,0,0,.12)", transform: `translateY(${(1 - stan) * 100}%)`, padding: "12px 18px",
            }}>
              <div style={{ height: 36, borderRadius: 12, background: APP.soft, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 14, fontWeight: 600 }}>
                <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke={APP.ink} strokeWidth="1.6"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>
                {CARD.bookUrl}
              </div>
              <BookingCard compact />
            </div>
          )}
          <Sweep at={ev.phoneIn + 24} dur={46} strength={0.6} radius={52} />
          <Sweep at={ev.vouched + 4} dur={40} strength={0.4} radius={52} />
        </div>
        {/* rim light */}
        <div style={{ position: "absolute", inset: -14, borderRadius: 66, pointerEvents: "none",
          background: "linear-gradient(115deg, rgba(255,255,255,.35) 0%, rgba(255,255,255,0) 18%, rgba(255,255,255,0) 82%, rgba(140,160,255,.35) 100%)",
          WebkitMaskImage: "linear-gradient(#000,#000)", mixBlendMode: "screen", opacity: 0.6,
          boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,.22)" }} />
      </div>
      </div>
      </Camera>

      {/* captions: large kinetic type beside the phone, screen space */}
      <Captions words={words} t={t} dur={dur} x={x} visible={t >= 0 && t < dur + 0.2} />

      {/* the payoff, large and legible beside the phone: the URL and a generic booking card (screen space, above y 940) */}
      {frame >= ev.stanPage + 4 && (() => {
        const p = sp(ev.stanPage + 8, { damping: 17, stiffness: 110 });
        const u = sp(ev.stanPage + 4, { damping: 15, stiffness: 160 });
        return (
          <div style={{ position: "absolute", left: 980, top: 150, width: 800 }}>
            <div style={{
              display: "inline-flex", alignItems: "center", gap: 14, height: 76, padding: "0 30px", borderRadius: 76, background: "rgba(255,255,255,.12)",
              border: "1px solid rgba(255,255,255,.22)", color: "#fff", fontFamily: FILM_FONT, fontSize: 40, fontWeight: 700,
              transform: `translateX(${(1 - u) * -60}px)`, opacity: Math.min(1, u * 1.5), backdropFilter: "blur(12px)",
            }}>
              <span style={{ color: "#30FFB4" }}>→</span>{CARD.bookUrl}
            </div>
            <div style={{ marginTop: 26, transform: `translateX(${(1 - p) * -120}px) scale(${0.92 + 0.08 * p})`, transformOrigin: "0 50%", opacity: Math.min(1, p * 1.4) }}>
              <BookingCard />
            </div>
          </div>
        );
      })()}
    </div>
  );
};

/** A generic booking card (no Stan logo or trademark styling): who, what, and a few slots. */
const BookingCard: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const k = compact ? 0.5 : 1;
  const slots = ["10:00 AM", "11:30 AM", "2:00 PM"];
  return (
    <div style={{
      marginTop: compact ? 14 : 0, background: APP.bg, color: APP.ink, borderRadius: 28 * k + 4, padding: `${32 * k}px ${36 * k}px`, fontFamily: UI_FONT,
      boxShadow: compact ? `0 0 0 1px ${APP.line}` : SHADOW(1.6), width: compact ? "auto" : 720,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 * k }}>
        <Avatar name={CREATOR_INFO.name} size={84 * k} tone="accent" />
        <div style={{ lineHeight: 1.2 }}>
          <div style={{ fontSize: 44 * k, fontWeight: 700, letterSpacing: "-0.01em" }}>Book a call</div>
          <div style={{ fontSize: 30 * k, color: APP.muted }}>{CREATOR_INFO.name} · 15 min</div>
        </div>
      </div>
      <div style={{ fontSize: 26 * k, fontWeight: 600, margin: `${26 * k}px 0 ${12 * k}px` }}>Pick a time</div>
      <div style={{ display: "flex", gap: 14 * k }}>
        {slots.map((sl, i) => (
          <span key={sl} style={{ flex: 1, textAlign: "center", padding: `${16 * k}px 0`, borderRadius: 16 * k, fontSize: 28 * k, fontWeight: 600,
            border: `${Math.max(1, 2 * k)}px solid ${i === 1 ? APP.accent : APP.line}`, background: i === 1 ? APP.accentSoft : APP.bg, color: i === 1 ? APP.accentStrong : APP.ink }}>{sl}</span>
        ))}
      </div>
    </div>
  );
};

const Ladder: React.FC<{ rung: number; frame: number; ev: ReturnType<typeof phonePathCardEvents> }> = ({ rung, frame, ev }) => {
  const sp = useSpring();
  const labels = ["Found", "Confirmed", "Vouched", "Accepted"];
  const popAt = [ev.phoneIn, ev.confirmed, ev.vouched, 1e9];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)" }}>
      {labels.map((l, i) => {
        const done = i < rung, cur = i === rung;
        const pop = cur ? sp(popAt[i], { damping: 10, stiffness: 260 }) : 1;
        const lineP = ease(frame, popAt[i] - 8, popAt[i]);
        return (
          <div key={l} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            {i > 0 && (
              <span style={{ position: "absolute", top: 13, height: 1.5, left: "calc(-50% + 18px)", right: "calc(50% + 18px)", background: APP.line }}>
                <span style={{ display: "block", height: "100%", width: `${(i <= rung ? lineP : 0) * 100}%`, background: APP.accent }} />
              </span>
            )}
            <span style={{
              position: "relative", zIndex: 1, width: 28, height: 28, borderRadius: 28, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 600,
              background: cur ? APP.accent : done ? APP.accentSoft : APP.bg, color: cur ? "#fff" : done ? APP.accentStrong : APP.muted,
              border: !cur && !done ? `1px solid ${APP.line}` : undefined, transform: `scale(${0.92 + 0.08 * pop})`,
              boxShadow: cur && i === 2 ? `0 0 0 ${6 * Math.max(0, 1 - (frame - ev.vouched) / 20)}px rgba(214,31,105,.18)` : undefined,
            }}>{done || cur ? <CheckIcon size={14} width={2.4} /> : i + 1}</span>
            <span style={{ fontSize: 12.5, fontWeight: cur ? 600 : 400, color: cur || done ? APP.ink : APP.muted }}>{l}</span>
          </div>
        );
      })}
    </div>
  );
};

const Captions: React.FC<{ words: Word[] | null; t: number; dur: number; x: number; visible: boolean }> = ({ words, t, dur, x, visible }) => {
  if (!visible) return null;
  const fade = Math.min(1, Math.max(0, t * 4), Math.max(0, (dur + 0.2 - t) * 5));
  let content: React.ReactNode;
  if (words?.length) {
    // the current caption line (timing file's captions), else chunks of 6 words
    const cap = LINES.current.length ? (LINES.current.filter(c => c.start <= t + 0.05).pop() ?? LINES.current[0]) : null;
    let line: Word[];
    if (cap) line = words.filter(w => w.start >= cap.start - 0.01 && w.end <= cap.end + 0.01);
    else { const idx = Math.max(0, words.findIndex(w => w.end > t)); const ls = Math.floor(idx / 6) * 6; line = words.slice(ls, ls + 6); }
    content = line.map((w, i) => {
      const on = t >= w.start;
      const k = Math.min(1, Math.max(0, (t - w.start) / 0.12));
      return <span key={i} style={{ display: "inline-block", marginRight: "0.26em", color: on ? "#fff" : "rgba(255,255,255,.26)",
        transform: `translateY(${(1 - k) * 10}px)`, textShadow: on && t < w.end ? "0 0 28px rgba(255,255,255,.35)" : undefined }}>{w.text}</span>;
    });
  } else {
    content = <span style={{ color: "rgba(255,255,255,.75)", fontStyle: "italic" }}>[Jordan's vouch · example voice]</span>;
  }
  void x;
  return (
    <div style={{
      position: "absolute", left: 1010, top: 0, bottom: 0, width: 860, display: "flex", flexDirection: "column", justifyContent: "center",
      fontFamily: FILM_FONT, fontSize: 76, fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.02em", opacity: fade,
    }}>
      <div style={{ fontSize: 26, fontWeight: 700, color: "#30FFB4", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 18 }}>Jordan · example voice</div>
      <div style={{ minHeight: 76 * 1.1 * 3 }}>{content}</div>
    </div>
  );
};
