// Beat 6, the honesty gate: the model proposes Maya Lee ↔ Lena Ortiz citing the Creator Week
// panels page. The camera pushes into the page, a red check scans every sentence, none matches,
// "quote not on the page" lands, and the proposed link card cracks and drops away
// (`shatterAt` → sync the 3D thread shatter). Then the counter pill morphs into the rule line.
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { REJECTED } from "./data";
import { APP, Avatar, Camera, CamKey, Card, CheckIcon, clamp, ease, FILM_FONT, Float, Glow, SHADOW, Sweep, UI_FONT, useSpring } from "./kit";

export const quoteGateEvents = (at = 0) => ({
  proposalIn: at + 0,       // SFX: thread zip
  pageIn: at + 14,          // SFX: glass whoosh
  push: at + 34,            // camera push into the page starts
  scan: at + 50,            // scan line starts (one sentence per 24 frames; camera follows it)
  verdict: at + 126,        // "quote not on the page" lands, camera pushes onto it; SFX: error tick
  pullBack: at + 156,       // camera eases back so the link card is in frame
  crack: at + 186,          // crack lines draw
  shatterAt: at + 196,      // card splits and falls — sync the 3D thread shatter + SFX crunch
  counterMorph: at + 222,   // pill → "1 link thrown out" and rises to centre; the page recedes
  ruleMorph: at + 252,      // pill → rule line (hold to ~at + 300)
});

const RED = "#E5484D";
// page card layout (native px inside the card) used to aim the camera
const PAGE_X = 1290, PAGE_TOP = 380, PAGE_H = 330;
const LINE_Y = [128, 190, 242], VERDICT_Y = 300;

export const QuoteGate: React.FC<{ at?: number; scale?: number }> = ({ at = 0, scale = 2.2 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = quoteGateEvents(at);

  const prop = sp(ev.proposalIn, { damping: 17, stiffness: 110 });
  const page = sp(ev.pageIn, { damping: 18, stiffness: 100 });
  const recede = sp(ev.counterMorph, { damping: 22, stiffness: 70 });
  // camera (stage coords): push onto each scanned sentence, then the verdict, then pull back for the crack
  const ly = (ny: number) => PAGE_TOP + PAGE_H / 2 + (ny - PAGE_H / 2) * scale; // page-native y → stage y
  const LX = PAGE_X - 30;
  const keys: CamKey[] = [
    { f: at, cx: 900, cy: 540, s: 1 }, { f: ev.push, cx: 1000, cy: 540, s: 1.02 },
    { f: ev.scan, cx: LX, cy: ly(LINE_Y[0]), s: 1.7 }, { f: ev.scan + 20, cx: LX, cy: ly(LINE_Y[0]), s: 1.72 },
    { f: ev.scan + 28, cx: LX, cy: ly(LINE_Y[1]), s: 1.72 }, { f: ev.scan + 44, cx: LX, cy: ly(LINE_Y[1]), s: 1.74 },
    { f: ev.scan + 52, cx: LX, cy: ly(LINE_Y[2]), s: 1.74 }, { f: ev.scan + 70, cx: LX, cy: ly(LINE_Y[2]), s: 1.76 },
    { f: ev.verdict + 6, cx: PAGE_X - 200 * scale + 150 * scale, cy: ly(VERDICT_Y), s: 2.3 }, { f: ev.pullBack, cx: PAGE_X - 200 * scale + 150 * scale, cy: ly(VERDICT_Y), s: 2.42 },
    { f: ev.crack - 6, cx: 880, cy: 540, s: 1.0 }, { f: ev.ruleMorph + 60, cx: 960, cy: 520, s: 1.08 },
  ];

  const lines = REJECTED.page;
  const scanT = interpolate(frame, [ev.scan, ev.scan + 24 * lines.length], [0, lines.length], clamp);
  const verdict = sp(ev.verdict, { damping: 12, stiffness: 180 });

  const crack = ease(frame, ev.crack, ev.crack + 10);
  const fallT = Math.max(0, frame - ev.shatterAt);
  const fall = (dir: number) => ({
    x: dir * (fallT * 2.2 + fallT * fallT * 0.02),
    y: fallT * fallT * 0.55,
    r: dir * fallT * 0.9,
    o: interpolate(fallT, [10, 34], [1, 0], clamp),
  });
  const L = fall(-1), R = fall(1);
  const threadRed = interpolate(frame, [ev.verdict, ev.verdict + 8], [0, 1], clamp);

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={keys}>
      <Glow x={PAGE_X} y={560} r={700} opacity={0.35} />
      <Glow x={470} y={520} r={420} color="229,72,77" opacity={0.18 * interpolate(frame, [ev.verdict, ev.verdict + 20], [0, 1], clamp)} />
      <div style={{
        position: "absolute", inset: 0, transform: `translateY(${-40 * recede}px)`,
        opacity: 1 - 0.75 * recede, filter: recede > 0.01 ? `blur(${6 * recede}px)` : undefined,
      }}>
        {/* proposed link */}
        <Float scale={scale} seed={2} ry={6} style={{
          position: "absolute", left: 470 - 150, top: 470 - 80, width: 300,
          opacity: Math.min(1, prop * 1.3), transform: `translateY(${(1 - prop) * 80}px)`,
        }}>
          {[{ clip: "polygon(0 0, 54% 0, 47% 38%, 55% 62%, 44% 100%, 0 100%)", f: L }, { clip: "polygon(54% 0, 100% 0, 100% 100%, 44% 100%, 55% 62%, 47% 38%)", f: R }].map((half, k) => (
            <div key={k} style={{
              position: k === 0 ? "relative" : "absolute", inset: k === 0 ? undefined : 0, width: 300,
              clipPath: frame >= ev.shatterAt ? half.clip : undefined,
              transform: `translate(${half.f.x}px, ${half.f.y}px) rotate(${half.f.r}deg)`, opacity: half.f.o,
              visibility: frame < ev.shatterAt && k === 1 ? "hidden" : "visible",
            }}>
              <Card pad={18} style={{ width: 300 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: APP.muted, letterSpacing: 0.2 }}>Proposed link</div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 12 }}>
                  <Avatar name={REJECTED.from} size={38} />
                  <svg width="70" height="14" viewBox="0 0 70 14" style={{ flexShrink: 0 }}>
                    <line x1="2" y1="7" x2="68" y2="7" stroke={interpolateColor(threadRed)} strokeWidth="2.2" strokeLinecap="round"
                      strokeDasharray="5 5" strokeDashoffset={-frame * 0.6} />
                  </svg>
                  <Avatar name={REJECTED.to} size={38} />
                </div>
                <div style={{ marginTop: 10, fontSize: 15, fontWeight: 600 }}>{REJECTED.from} <span style={{ color: APP.muted, fontWeight: 400 }}>{REJECTED.relation}</span> {REJECTED.to}</div>
                <p style={{ margin: "10px 0 0", fontSize: 14, lineHeight: 1.5, color: APP.ink, background: APP.soft, borderRadius: APP.radiusSm, padding: "10px 12px" }}>
                  “{REJECTED.claimed}”
                </p>
                <div style={{ marginTop: 10, fontSize: 12.5, color: APP.muted }}>cites {REJECTED.domain}{REJECTED.path}</div>
                {/* crack */}
                {crack > 0 && (
                  <svg viewBox="0 0 300 260" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
                    <path d="M162 0 L141 99 L165 161 L132 260" fill="none" stroke="rgba(30,30,30,.55)" strokeWidth="1.6"
                      pathLength={1} strokeDasharray={1} strokeDashoffset={1 - crack} />
                    <path d="M141 99 L112 120 M165 161 L196 150 L214 171" fill="none" stroke="rgba(30,30,30,.35)" strokeWidth="1.1"
                      pathLength={1} strokeDasharray={1} strokeDashoffset={1 - crack} />
                  </svg>
                )}
                <Sweep at={ev.proposalIn + 10} dur={34} radius={APP.radius} />
              </Card>
            </div>
          ))}
        </Float>

        {/* the cited page */}
        <Float scale={scale} seed={5} ry={-6} style={{
          position: "absolute", left: PAGE_X - 200, top: PAGE_TOP, width: 400,
          opacity: Math.min(1, page * 1.3), transform: `translateX(${(1 - page) * 300}px)`,
        }}>
          <Card pad={0} lift={1.2} style={{ width: 400 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", borderBottom: `1px solid ${APP.line}`, background: "#FBFBFB" }}>
              <span style={{ display: "flex", gap: 5 }}>{[0, 1, 2].map(i => <i key={i} style={{ width: 8, height: 8, borderRadius: 8, background: "#E2E2E2" }} />)}</span>
              <span style={{ flex: 1, marginLeft: 6, fontSize: 12.5, color: APP.muted, background: APP.bg, border: `1px solid ${APP.line}`, borderRadius: 999, padding: "3px 10px" }}>
                <b style={{ color: APP.ink, fontWeight: 600 }}>{REJECTED.domain}</b>{REJECTED.path}
              </span>
            </div>
            <div style={{ padding: "16px 18px 18px", position: "relative" }}>
              <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: "-0.01em" }}>{REJECTED.title}</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                {lines.map((l, i) => {
                  const on = scanT > i && scanT < i + 1;
                  const done = scanT >= i + 1;
                  return (
                    <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                      <p style={{
                        margin: 0, flex: 1, fontSize: 14, lineHeight: 1.5, color: done ? "#8A8A8A" : APP.ink, borderRadius: 6, padding: "2px 6px",
                        background: on ? "rgba(229,72,77,.10)" : "transparent", boxShadow: on ? `inset 2px 0 0 ${RED}` : undefined,
                      }}>{l}</p>
                      <span style={{ width: 18, marginTop: 4, opacity: interpolate(scanT, [i + 0.85, i + 1], [0, 1], clamp), color: RED, fontSize: 14, fontWeight: 700, textAlign: "center" }}>≠</span>
                    </div>
                  );
                })}
              </div>
              {/* scan beam */}
              {scanT > 0 && scanT < lines.length && (
                <div style={{
                  position: "absolute", left: 0, right: 0, height: 2, top: 52 + (scanT / lines.length) * 190,
                  background: `linear-gradient(90deg, transparent, ${RED}, transparent)`, boxShadow: `0 0 14px 3px rgba(229,72,77,.45)`,
                }} />
              )}
              {frame >= ev.verdict && (
                <div style={{
                  marginTop: 14, display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 12px", borderRadius: 999,
                  background: "#FEECEC", color: "#B4232A", fontWeight: 600, fontSize: 14,
                  transform: `scale(${0.6 + 0.4 * verdict})`, opacity: Math.min(1, verdict * 1.5), transformOrigin: "left center",
                  boxShadow: `inset 0 0 0 1px rgba(229,72,77,.25)`,
                }}>
                  <svg viewBox="0 0 16 16" width="14" height="14"><path d="M4 4l8 8M12 4l-8 8" stroke="#B4232A" strokeWidth="2.4" strokeLinecap="round" /></svg>
                  {REJECTED.reason}
                </div>
              )}
            </div>
            <Sweep at={ev.pageIn + 10} dur={36} radius={APP.radius} />
          </Card>
        </Float>
      </div>
      </Camera>

      <CounterPill frame={frame} ev={ev} />
    </div>
  );
};

function interpolateColor(t: number) {
  const a = [214, 31, 105], b = [229, 72, 77];
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * t));
  return `rgb(${c.join(",")})`;
}

/** The counter: "Checking the source" → "1 link thrown out" → the rule line, morphing width and content. */
const CounterPill: React.FC<{ frame: number; ev: ReturnType<typeof quoteGateEvents> }> = ({ frame, ev }) => {
  const sp = useSpring();
  const appear = sp(ev.counterMorph - 4, { damping: 18 });
  const m1 = sp(ev.counterMorph, { damping: 16, stiffness: 140 });
  const m2 = sp(ev.ruleMorph, { damping: 18, stiffness: 120 });
  const widths = [420, 520, 1640];
  const w = interpolate(m2, [0, 1], [interpolate(m1, [0, 1], [widths[0], widths[1]]), widths[2]]);
  const state = frame < ev.counterMorph ? 0 : frame < ev.ruleMorph ? 1 : 2;
  const local = state === 0 ? 1 : state === 1 ? m1 : m2;
  const rise = sp(ev.counterMorph, { damping: 20, stiffness: 80 });
  const content = [
    <><span style={{ width: 14, height: 14, borderRadius: 14, background: APP.accent, opacity: 0.5 + 0.5 * Math.sin(frame / 4) ** 2 }} />Checking the source…</>,
    <><span style={{ fontWeight: 800, color: RED, fontVariantNumeric: "tabular-nums" }}>1</span>link thrown out</>,
    <>Kept only if:{REJECTED.rule.map((r, i) => {
      const p = sp(ev.ruleMorph + 8 + i * 6, { damping: 13, stiffness: 200 });
      return <span key={r} style={{ display: "inline-flex", alignItems: "center", gap: 8, transform: `scale(${0.7 + 0.3 * p})`, opacity: Math.min(1, p * 1.5) }}>
        <span style={{ width: 44, height: 44, borderRadius: 44, background: "rgba(48,255,180,.16)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <CheckIcon size={26} color="#30FFB4" width={2.4} progress={p} /></span>{r}</span>;
    })}</>,
  ][state];
  return (
    <div style={{
      position: "absolute", left: 960 - w / 2, top: interpolate(rise, [0, 1], [700, 481]), width: w, height: interpolate(rise, [0, 1], [84, 118]), borderRadius: 118,
      scale: `${1 + 0.04 * ease(frame, ev.ruleMorph, ev.ruleMorph + 70)}`,
      background: "rgba(14,20,60,.62)", border: "1px solid rgba(255,255,255,.14)", backdropFilter: "blur(18px)",
      boxShadow: SHADOW(1.2), color: "#fff", fontSize: interpolate(rise, [0, 1], [34, 50]), fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center",
      opacity: appear, translate: `0 ${(1 - appear) * 40}px`, overflow: "hidden", whiteSpace: "nowrap", fontFamily: FILM_FONT,
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, opacity: Math.min(1, local * 1.4), transform: `translateY(${(1 - local) * 22}px)`, filter: `blur(${(1 - Math.min(1, local)) * 6}px)` }}>
        {content}
      </div>
    </div>
  );
};
