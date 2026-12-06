// Beat 9, the path: You → Jordan → Maya draws itself as an animated stroke; each node locks in
// (ring pulse, check), the last lock is the chime moment (the whole path brightens), and the
// receipt quote floats up from the Jordan → Maya hop with its source chip (SourceChip on main).
import React from "react";
import { useCurrentFrame } from "remotion";
import { PATH } from "./data";
import { APP, Avatar, Camera, Card, CheckIcon, ease, Float, Glow, SHADOW, SourceChip, Sweep, UI_FONT, useSpring } from "./kit";

export const pathLockEvents = (at = 0) => ({
  nodesIn: at,
  hop1: at + 12,        // stroke You → Jordan (SFX: thread zip)
  lock1: at + 38,       // Jordan locks (SFX: soft tick)
  hop2: at + 44,        // stroke Jordan → Maya (SFX: thread zip)
  lock2: at + 72,       // Maya locks
  chime: at + 76,       // path complete: SFX chime / "lock"
  receipt: at + 92,     // receipt floats up (SFX: glass whoosh)
});

const Y = 480;
const XS = [380, 960, 1540];

export const PathLock: React.FC<{ at?: number }> = ({ at = 0 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = pathLockEvents(at);

  const d1 = ease(frame, ev.hop1, ev.lock1);
  const d2 = ease(frame, ev.hop2, ev.lock2);
  const chime = sp(ev.chime, { damping: 14, stiffness: 120 });
  const glowPulse = frame >= ev.chime ? Math.exp(-(frame - ev.chime) / 14) : 0;
  const receipt = sp(ev.receipt, { damping: 17, stiffness: 90 });
  const locks = [ev.nodesIn + 2, ev.lock1, ev.lock2];
  const mid2 = (XS[1] + XS[2]) / 2;

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={[
        { f: at, cx: 560, cy: 520, s: 1.45 }, { f: ev.hop1, cx: 600, cy: 520, s: 1.45 },
        { f: ev.lock1 + 2, cx: 900, cy: 520, s: 1.4 }, { f: ev.lock2, cx: 1230, cy: 515, s: 1.36 },
        { f: ev.chime + 12, cx: 960, cy: 500, s: 1.02 }, { f: ev.receipt + 4, cx: 1000, cy: 480, s: 1.05 },
        { f: ev.receipt + 34, cx: 1250, cy: 360, s: 1.45 }, { f: ev.receipt + 120, cx: 1180, cy: 400, s: 1.32 },
      ]}>
      <Glow x={960} y={480} r={800} opacity={0.3} />
      <Glow x={1540} y={480} r={360} color="48,255,180" opacity={0.25 * chime} />
      <Float scale={1} tilt={0.6} seed={6} style={{ position: "absolute", inset: 0 }}>
        <div style={{ position: "relative", width: 1920, height: 1080 }}>
          <svg width="1920" height="1080" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            <defs>
              <linearGradient id="pl-g" gradientUnits="userSpaceOnUse" x1={XS[0]} y1={Y} x2={XS[2]} y2={Y}>
                <stop offset="0" stopColor="#30FFB4" /><stop offset="0.5" stopColor={APP.accent} /><stop offset="1" stopColor="#6355FF" />
              </linearGradient>
              <filter id="pl-blur" filterUnits="userSpaceOnUse" x={0} y={Y - 80} width={1920} height={160}><feGaussianBlur stdDeviation="10" /></filter>
            </defs>
            {/* faint track */}
            <line x1={XS[0]} y1={Y} x2={XS[2]} y2={Y} stroke="rgba(255,255,255,.12)" strokeWidth="3" strokeDasharray="2 10" strokeLinecap="round" />
            {[[XS[0], XS[1], d1], [XS[1], XS[2], d2]].map(([a, b, d], i) => (
              <g key={i}>
                <line x1={a} y1={Y} x2={a + (b - a) * d} y2={Y} stroke="url(#pl-g)" strokeWidth={14} opacity={0.35 + 0.5 * glowPulse} filter="url(#pl-blur)" />
                <line x1={a} y1={Y} x2={a + (b - a) * d} y2={Y} stroke="url(#pl-g)" strokeWidth={5 + 2 * chime} strokeLinecap="round" />
                {/* the travelling spark */}
                {d > 0 && d < 1 && <circle cx={a + (b - a) * d} cy={Y} r={9} fill="#fff" style={{ filter: "drop-shadow(0 0 12px #fff)" }} />}
              </g>
            ))}
          </svg>

          {/* hop labels */}
          <div style={{ position: "absolute", left: (XS[0] + XS[1]) / 2 - 200, top: Y + 36, width: 400, display: "flex", justifyContent: "center", opacity: ease(frame, ev.lock1 - 4, ev.lock1 + 10), transform: `translateY(${(1 - ease(frame, ev.lock1 - 4, ev.lock1 + 14)) * 12}px)` }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, borderRadius: 999, background: "rgba(255,255,255,.94)", color: APP.ink, padding: "8px 18px", fontSize: 26, fontWeight: 500, boxShadow: SHADOW(0.5) }}>
              <svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke={APP.muted} strokeWidth="1.8"><circle cx="8" cy="5.5" r="2.5" /><path d="M3 13.5c.8-2.4 2.7-3.5 5-3.5s4.2 1.1 5 3.5" strokeLinecap="round" /></svg>
              {PATH.hop1}
            </span>
          </div>
          <div style={{ position: "absolute", left: mid2 - 230, top: Y + 36, width: 460, display: "flex", justifyContent: "center", opacity: ease(frame, ev.lock2 - 4, ev.lock2 + 10), transform: `translateY(${(1 - ease(frame, ev.lock2 - 4, ev.lock2 + 14)) * 12}px)` }}>
            <SourceChip label={PATH.receiptChip} style={{ fontSize: 26, padding: "8px 18px", gap: 9, boxShadow: `inset 0 0 0 1px rgba(21,128,61,.15), ${SHADOW(0.5)}` }} />
          </div>

          {/* nodes */}
          {PATH.nodes.map((n, i) => {
            const inP = sp(ev.nodesIn + i * 5, { damping: 15, stiffness: 130 });
            const lock = sp(locks[i], { damping: 9, stiffness: 240, mass: 0.6 });
            const locked = frame >= locks[i] && (i === 0 || frame >= locks[i]);
            const ringT = frame - locks[i];
            const isLast = i === 2;
            return (
              <div key={n.name} style={{ position: "absolute", left: XS[i] - 150, top: Y - 56, width: 300, display: "flex", flexDirection: "column", alignItems: "center", opacity: Math.min(1, inP * 1.4), transform: `translateY(${(1 - inP) * 40}px)` }}>
                <div style={{ position: "relative", width: 112, height: 112 }}>
                  {i > 0 && ringT >= 0 && ringT < 26 && (
                    <span style={{ position: "absolute", inset: -ringT * 2.4, borderRadius: 999, border: `3px solid ${isLast ? "#30FFB4" : "rgba(255,255,255,.9)"}`, opacity: 1 - ringT / 26 }} />
                  )}
                  <div style={{ transform: `scale(${i > 0 && locked ? 1 + 0.12 * Math.sin(Math.min(1, lock) * Math.PI) : 1})`, borderRadius: 112, boxShadow: `0 0 0 6px rgba(255,255,255,${i === 0 || locked ? 0.95 : 0.35}), ${SHADOW(1)}${isLast && chime > 0.01 ? `, 0 0 ${60 * chime}px rgba(48,255,180,${0.55 * chime})` : ""}` }}>
                    <Avatar name={n.name} size={112} tone={isLast ? "ink" : i === 0 ? "accent" : "soft"} />
                  </div>
                  {i > 0 && locked && (
                    <span style={{ position: "absolute", right: -6, bottom: -2, width: 38, height: 38, borderRadius: 38, background: APP.ok, border: "3px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${lock})`, color: "#fff" }}>
                      <CheckIcon size={20} width={2.6} progress={Math.min(1, lock)} />
                    </span>
                  )}
                </div>
                <div style={{ marginTop: 22, fontSize: 32, fontWeight: 700, color: "#fff", letterSpacing: "-0.01em", whiteSpace: "nowrap", textShadow: "0 2px 16px rgba(0,0,0,.35)" }}>
                  {n.you ? "You" : n.name}
                </div>
                <div style={{ fontSize: 19, color: "rgba(255,255,255,.72)", whiteSpace: "nowrap", marginTop: 2 }}>{n.you ? n.name : n.sub}</div>
              </div>
            );
          })}

          {/* receipt */}
          {frame >= ev.receipt - 1 && (
            <>
              <svg width="1920" height="1080" style={{ position: "absolute", inset: 0 }}>
                <line x1={mid2} y1={Y - 14} x2={mid2} y2={Y - 14 - 66 * receipt} stroke="rgba(255,255,255,.55)" strokeWidth="2" strokeDasharray="3 5" />
              </svg>
              <div style={{
                position: "absolute", left: mid2 - 330, top: 168, width: 660,
                transform: `translateY(${(1 - receipt) * 140}px) scale(${0.85 + 0.15 * receipt})`, opacity: Math.min(1, receipt * 1.5),
                transformOrigin: "50% 100%",
              }}>
                <Card pad={28} lift={1.3} style={{ width: 660 }}>
                  <div style={{ fontSize: 30, lineHeight: 1.38, fontWeight: 500, letterSpacing: "-0.01em" }}>“{PATH.receipt}”</div>
                  <div style={{ marginTop: 18, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <SourceChip label={PATH.receiptChip} style={{ fontSize: 18, padding: "5px 14px" }} />
                    <span style={{ fontSize: 17, color: APP.muted }}>the quote is on the page</span>
                  </div>
                  <Sweep at={ev.receipt + 12} dur={40} radius={APP.radius} />
                </Card>
              </div>
            </>
          )}
        </div>
      </Float>
      </Camera>
    </div>
  );
};
