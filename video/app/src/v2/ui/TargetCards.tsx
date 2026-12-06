// Beats 4–5: three target cards rise (TargetTabs on main: name · role · org · % match, plus a
// fit bar). At `staleAt` one candidate's own post slides in, the key phrase gets a marker sweep,
// a "Moved on" stamp thunks onto their card, and the card sinks and dims while the others
// re-rank. Pass staleAt={null} for the rise only.
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { displayName } from "../names";
import { STALE, TARGETS, TargetRow } from "./data";
import { APP, Avatar, Camera, CamKey, Card, clamp, ease, Float, Glow, Sweep, UI_FONT, useSpring } from "./kit";

export const targetCardsEvents = (staleAt: number) => ({
  postIn: staleAt,              // SFX: glass whoosh
  highlight: staleAt + 18,      // marker sweep
  stampThunk: staleAt + 50,     // SFX: stamp thunk (impact frame = +4)
  rerank: staleAt + 72,         // SFX: soft slide
});

const CARD_W = 420, CARD_H = 88, GAP = 14;

export const TargetCards: React.FC<{
  staleAt?: number | null; riseAt?: number; scale?: number; targets?: TargetRow[]; staleIndex?: number;
  /** cards already on screen with full bars (use when this beat follows an earlier rise); only the stale beat animates */
  barsSettled?: boolean;
}> = ({ staleAt = 60, riseAt = 0, scale = 2.3, targets = TARGETS, staleIndex = STALE.index, barsSettled = false }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = targetCardsEvents(staleAt ?? 1e6);
  const n = targets.length;

  const rr = sp(ev.rerank, { damping: 20, stiffness: 90 });
  // slots before / after: the stale card goes last, everyone below it moves up one
  const after = (i: number) => (i === staleIndex ? n - 1 : i > staleIndex ? i - 1 : i);
  const stamp = sp(ev.stampThunk, { damping: 9, stiffness: 260, mass: 0.7 });
  const impact = frame - (ev.stampThunk + 4);
  const shake = impact > 0 ? Math.sin(impact * 2.3) * 7 * Math.exp(-impact / 5) : 0;
  const dim = sp(ev.rerank - 6, { damping: 26 });

  const post = sp(ev.postIn, { damping: 19, stiffness: 110 });
  const hl = ease(frame, ev.highlight, ev.highlight + 22);
  const postOut = sp(ev.rerank + 24, { damping: 22, stiffness: 80 });

  const stackH = n * CARD_H + (n - 1) * GAP;
  const S = staleAt ?? 1e6;
  const keys: CamKey[] = staleAt === null
    ? [{ f: riseAt, cx: 960, cy: 560, s: 1.0 }, { f: riseAt + 120, cx: 700, cy: 540, s: 1.2 }]
    : [
      { f: riseAt, cx: 960, cy: 560, s: 1.0 }, { f: S - 4, cx: 860, cy: 540, s: 1.12 },
      { f: S + 16, cx: 1000, cy: 530, s: 1.05 }, { f: ev.stampThunk - 8, cx: 1000, cy: 530, s: 1.07 },
      { f: ev.stampThunk + 2, cx: 800, cy: 540, s: 1.38 }, { f: ev.rerank + 8, cx: 780, cy: 560, s: 1.36 },
      { f: ev.rerank + 46, cx: 680, cy: 540, s: 1.18 }, { f: ev.rerank + 140, cx: 660, cy: 540, s: 1.26 },
    ];
  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={keys}>
      <Glow x={620} y={560} r={640} opacity={0.4} />
      {staleAt !== null && <Glow x={1470} y={520} r={420} color="255,196,64" opacity={0.16 * Math.min(1, post)} />}
      <Float scale={scale} seed={1} style={{ position: "absolute", left: 600 - CARD_W / 2, top: 540 - stackH / 2, width: CARD_W, height: stackH }}>
        <div style={{ position: "relative", width: CARD_W, height: stackH }}>
          {targets.map((t, i) => {
            const rise = barsSettled ? 1 : sp(riseAt + i * 6, { damping: 16, stiffness: 110 });
            const slot = interpolate(rr, [0, 1], [i, after(i)]);
            const stale = i === staleIndex;
            const arc = stale ? Math.sin(Math.min(1, Math.max(0, rr)) * Math.PI) * 26 : 0; // passes behind, offset right
            const fill = barsSettled ? 1 : Math.min(1, sp(riseAt + i * 6 + 12, { damping: 22, stiffness: 70 }));
            const d = stale ? dim : 0;
            return (
              <div key={t.id} style={{
                position: "absolute", left: 0, top: slot * (CARD_H + GAP), width: CARD_W, height: CARD_H,
                transform: `translateY(${(1 - rise) * 70}px) translateX(${stale ? shake + arc : 0}px) scale(${(0.92 + 0.08 * rise) * (1 - 0.05 * d)})`,
                opacity: Math.min(1, rise * 1.3) * (1 - 0.45 * d), zIndex: stale ? 1 : 2,
                filter: d > 0.01 ? `saturate(${1 - 0.85 * d})` : undefined,
              }}>
                <Card pad={0} lift={0.7 - 0.35 * d} style={{ height: CARD_H, display: "flex", alignItems: "center", gap: 12, padding: "0 16px" }}>
                  <span style={{ width: 14, fontSize: 13, fontWeight: 600, color: APP.muted, fontVariantNumeric: "tabular-nums" }}>{Math.round(slot) + 1}</span>
                  <Avatar name={t.name} size={44} />
                  <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1, lineHeight: 1.3 }}>
                    <span style={{ fontSize: 16, fontWeight: 600 }}>{displayName(t.name)}</span>
                    <span style={{ fontSize: 13, color: APP.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.role}</span>
                    <span style={{ fontSize: 13, color: APP.ink, fontWeight: 500 }}>{t.org}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6, width: 86, flexShrink: 0 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{Math.round(t.fit * 100 * fill)}% match</span>
                    <div style={{ width: 86, height: 6, borderRadius: 6, background: APP.soft, boxShadow: `inset 0 0 0 1px ${APP.line}`, overflow: "hidden" }}>
                      <div style={{ width: `${t.fit * 100 * fill}%`, height: "100%", borderRadius: 6, background: d > 0.5 ? "#9A9A9A" : APP.accent }} />
                    </div>
                  </div>
                  {!barsSettled && <Sweep at={riseAt + i * 6 + 14} dur={34} radius={APP.radius} />}
                </Card>
                {stale && frame >= ev.stampThunk - 1 && (
                  <div style={{
                    position: "absolute", right: 6, top: 25, transform: `rotate(-8deg) scale(${interpolate(stamp, [0, 1], [2.6, 1])})`,
                    opacity: interpolate(stamp, [0, 0.2], [0, 1], clamp),
                    padding: "6px 12px", borderRadius: 8, border: `2.5px solid ${APP.warn}`, background: "rgba(253,244,231,.97)",
                    color: APP.warn, fontWeight: 700, fontSize: 15, letterSpacing: 0.4, whiteSpace: "nowrap", textTransform: "uppercase",
                    boxShadow: `0 ${interpolate(stamp, [0, 1], [20, 2])}px ${interpolate(stamp, [0, 1], [28, 5])}px rgba(120,60,0,${interpolate(stamp, [0, 1], [0.06, 0.25])})`,
                  }}>{STALE.stamp}</div>
                )}
              </div>
            );
          })}
        </div>
      </Float>

      {staleAt !== null && frame >= ev.postIn - 1 && (
        <Float scale={scale * 0.88 * (1 - 0.08 * postOut)} seed={4} ry={-5} style={{
          position: "absolute", left: 1470 - 165, top: 500 - 70, width: 330,
          transform: `translateX(${(1 - post) * 460 + postOut * 140}px) translateY(${-postOut * 20}px)`,
          opacity: Math.min(1, post * 1.4) * Math.max(0, 1 - 1.1 * postOut),
        }}>
          <Card pad={18} lift={1.1} style={{ width: 330 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Avatar name={targets[staleIndex].name} size={34} />
              <div style={{ lineHeight: 1.3, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{displayName(targets[staleIndex].name)}</div>
                <div style={{ fontSize: 12, color: APP.muted }}>{STALE.source} · {STALE.domain}</div>
              </div>
            </div>
            <p style={{ margin: "14px 0 0", fontSize: 17, lineHeight: 1.5 }}>
              <Marked text={STALE.reason} mark={STALE.highlight} p={hl} />
            </p>
            <Sweep at={ev.postIn + 8} dur={36} radius={APP.radius} />
          </Card>
        </Float>
      )}
      </Camera>
    </div>
  );
};

/** Marker sweep across one phrase: a highlighter band that grows left → right behind the text. */
export const Marked: React.FC<{ text: string; mark: string; p: number; color?: string }> = ({ text, mark, p, color = "rgba(255,196,64,.5)" }) => {
  const i = text.indexOf(mark);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span style={{
        backgroundImage: `linear-gradient(${color}, ${color})`, backgroundRepeat: "no-repeat",
        backgroundSize: `${p * 100}% 80%`, backgroundPosition: "0 75%", borderRadius: 3, padding: "0 2px", margin: "0 -2px",
        WebkitBoxDecorationBreak: "clone",
      }}>{mark}</span>
      {text.slice(i + mark.length)}
    </>
  );
};
