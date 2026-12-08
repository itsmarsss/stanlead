// Beat 9, "what to say": the MessagePanel (Messages · Your voice · Ask Jordan tab) with the ask to
// Jordan typing itself, a caret, then a highlight on the phrase that came from a sourced talking
// point, with its receipt chip popping out beside it. Text: the fixture's toB, trimmed to its
// first two sentences.
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { MESSAGE } from "./data";
import { APP, Camera, Card, clamp, ease, Float, Glow, SourceChip, Sweep, UI_FONT, useSpring } from "./kit";

/** First `n` sentences of a message. */
const sentences = (t: string, n: number) => (t.match(/[^.?!]+[.?!]+/g) ?? [t]).slice(0, n).join("").trim();

export const messageTypeEvents = (at = 0, text = sentences(MESSAGE.toB, 2), cps = 1.9) => {
  const typeStart = at + 14;
  const typeEnd = typeStart + Math.ceil(text.length / cps);
  return { cardIn: at, typeStart, typeEnd, highlight: typeEnd + 8, chip: typeEnd + 16 };
};

export const MessageType: React.FC<{ at?: number; scale?: number; sentencesShown?: number; cps?: number }> = ({ at = 0, scale = 1.9, sentencesShown = 2, cps = 1.9 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const text = sentences(MESSAGE.toB, sentencesShown);
  const ev = messageTypeEvents(at, text, cps);
  const card = sp(ev.cardIn, { damping: 18, stiffness: 100 });

  const n = Math.floor(interpolate(frame, [ev.typeStart, ev.typeEnd], [0, text.length], clamp));
  const typed = text.slice(0, n);
  const caretOn = frame < ev.typeEnd ? true : Math.floor((frame - ev.typeEnd) / 15) % 2 === 0;
  const hl = ease(frame, ev.highlight, ev.highlight + 18);
  const chip = sp(ev.chip, { damping: 13, stiffness: 170 });

  const si = text.indexOf(MESSAGE.sourced);
  const parts = si >= 0 ? [text.slice(0, si), text.slice(si, si + MESSAGE.sourced.length), text.slice(si + MESSAGE.sourced.length)] : [text, "", ""];
  const seg = (s: string, start: number) => s.slice(0, Math.max(0, Math.min(s.length, n - start)));
  const a = seg(parts[0], 0), b = seg(parts[1], parts[0].length), c = seg(parts[2], parts[0].length + parts[1].length);
  const W = 600;

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={[
        { f: at, cx: 860, cy: 560, s: 1.0 }, { f: ev.typeStart, cx: 770, cy: 570, s: 1.2 },
        { f: ev.typeEnd, cx: 760, cy: 560, s: 1.4 }, { f: ev.highlight, cx: 760, cy: 550, s: 1.42 },
        { f: ev.chip + 16, cx: 760, cy: 505, s: 1.44 }, { f: ev.chip + 120, cx: 760, cy: 500, s: 1.5 },
      ]}>
      <Glow x={760} y={560} r={720} opacity={0.32} />
      <Glow x={1100} y={200} r={320} color="48,255,180" opacity={0.18 * chip} />
      <Float scale={scale} seed={7} ry={-3} style={{
        position: "absolute", left: 760 - W / 2, top: 540 - 150, width: W,
        opacity: Math.min(1, card * 1.4), transform: `translateY(${(1 - card) * 90}px)`,
      }}>
        <Card pad={0} lift={1.2} style={{ width: W, overflow: "visible" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 22px 0" }}>
            <span style={{ fontSize: 19, fontWeight: 600 }}>Messages</span>
            <span style={{ display: "flex", border: `1px solid ${APP.line}`, borderRadius: 999, padding: 3, fontSize: 13, fontWeight: 500 }}>
              <span style={{ background: APP.ink, color: "#fff", borderRadius: 999, padding: "4px 11px" }}>Your voice</span>
              <span style={{ color: APP.muted, padding: "4px 11px" }}>Generic</span>
            </span>
          </div>
          <div style={{ display: "flex", gap: 20, padding: "0 22px", marginTop: 10, borderBottom: `1px solid ${APP.line}`, fontSize: 14, fontWeight: 500 }}>
            {["Things to talk about", "Ask Jordan", "Forward to Maya", "Opener for Maya"].map(t => (
              <span key={t} style={{ padding: "10px 0", marginBottom: -1, whiteSpace: "nowrap", color: t === "Ask Jordan" ? APP.ink : APP.muted, borderBottom: `2px solid ${t === "Ask Jordan" ? APP.ink : "transparent"}` }}>{t}</span>
            ))}
          </div>
          <div style={{ padding: "18px 22px 20px", position: "relative" }}>
            <div style={{ border: "1px solid #B0B0B0", borderRadius: APP.radiusSm, padding: "12px 16px", minHeight: 128, fontSize: 16, lineHeight: 1.62, color: APP.ink, position: "relative" }}>
              <span>{a}</span>
              <span style={{
                backgroundImage: `linear-gradient(${APP.accentSoft}, ${APP.accentSoft})`, backgroundRepeat: "no-repeat",
                backgroundSize: `${hl * 100}% 100%`, borderRadius: 4, boxShadow: hl > 0.98 ? `inset 0 -2px 0 rgba(214,31,105,.55)` : undefined,
                WebkitBoxDecorationBreak: "clone", padding: "1px 0",
              }}>{b}</span>
              <span>{c}</span>
              <span style={{ display: "inline-block", width: 2, height: "1.15em", marginLeft: 1, verticalAlign: "-0.2em", background: APP.ink, opacity: caretOn ? 1 : 0 }} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, fontSize: 13.5, color: APP.muted }}>
              <span>Written in your voice, learned from {MESSAGE.learnedFrom}</span>
              <span style={{ background: APP.ink, color: "#fff", borderRadius: APP.radiusSm, padding: "7px 14px", fontWeight: 600, fontSize: 13.5 }}>Copy</span>
            </div>
          </div>
          <Sweep at={ev.cardIn + 10} dur={40} radius={APP.radius} />

          {/* the receipt for the highlighted phrase */}
          {frame >= ev.chip - 1 && (
            <div style={{
              position: "absolute", left: 150, top: -70, width: 250, transform: `translateY(${(1 - chip) * 30}px) scale(${0.7 + 0.3 * chip})`,
              opacity: Math.min(1, chip * 1.5), transformOrigin: "50% 100%",
            }}>
              <div style={{ background: APP.bg, borderRadius: APP.radiusSm, padding: "12px 14px", boxShadow: `0 10px 30px rgba(8,12,40,.28), 0 0 0 1px ${APP.line}` }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: APP.muted }}>Talking point</div>
                <div style={{ fontSize: 14, lineHeight: 1.4, marginTop: 4 }}>{MESSAGE.sourcedPoint}</div>
                <SourceChip label={MESSAGE.sourcedChip} style={{ marginTop: 8 }} />
              </div>
            </div>
          )}
        </Card>
      </Float>
      </Camera>
    </div>
  );
};
