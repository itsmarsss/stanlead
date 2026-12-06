// Beat 8, recognition: the orbit around Maya (OrbitChip / KnowPopover on main). The other chips
// drift soft-focus; Jordan's chip brightens (suggested glow), a cursor glides in and taps
// (ripple), the "Do you know Jordan?" popover springs up, "Know well" is chosen, and the chip
// flips to the known state (accent, check, closeness dots).
import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { ORBIT, TARGETS } from "./data";
import { APP, Avatar, Camera, CheckIcon, clamp, easeInOut, Float, Glow, SHADOW, Sweep, UI_FONT, useSpring } from "./kit";

export const orbitTapEvents = (at = 0) => ({
  ringsIn: at,
  brighten: at + 22,     // Jordan's chip glows
  cursorIn: at + 30,
  tap: at + 58,          // SFX: tap
  popover: at + 63,      // SFX: soft pop
  choose: at + 92,       // tap on "Know well"
  known: at + 98,        // chip → known; SFX: ping
  popoverOut: at + 112,
});

const CX = 480, CY = 270, R = [170, 250], EY = 0.74;
const ANGLES: Record<string, number> = {
  "Jordan Park": -32, "Aisha Khan": 75, "Nina Cho": 246, "Tom Reyes": 158,
  "Chris Tan": -172, "Priya Shah": -84, "Ben Alvarez": 120,
};

export const OrbitTap: React.FC<{ at?: number; scale?: number; chosen?: "Know well" | "Know a bit" }> = ({ at = 0, scale = 2.1, chosen = "Know well" }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const ev = orbitTapEvents(at);
  const spin = (frame - at) * 0.035;
  const pos = (name: string, ring: number) => {
    const a = ((ANGLES[name] ?? 0) + spin * (ring ? -0.7 : 1)) * (Math.PI / 180);
    return { x: CX + R[ring] * Math.cos(a), y: CY + R[ring] * EY * Math.sin(a) };
  };
  const jp = pos("Jordan Park", 0);

  const bright = sp(ev.brighten, { damping: 20 });
  const pop = sp(ev.popover, { damping: 15, stiffness: 170 });
  const popOut = sp(ev.popoverOut, { damping: 20, stiffness: 140 });
  const popVis = frame >= ev.popover ? Math.max(0, pop - popOut) : 0;
  const known = frame >= ev.known;
  const knownP = sp(ev.known, { damping: 12, stiffness: 200 });
  const focus = Math.max(bright * 0.6, popVis); // how much the others recede

  // popover geometry (native px)
  const PX = 500, PY = 226, PW = 300;
  const btnWell = { x: PX + 20 + 64, y: PY + 132 };
  const btnBit = { x: PX + 20 + 196, y: PY + 132 };
  const btn = chosen === "Know well" ? btnWell : btnBit;

  // cursor path: in from bottom-right → Jordan chip → the chosen button → drift off
  const c1 = easeInOut(frame, ev.cursorIn, ev.tap - 2);
  const c2 = easeInOut(frame, ev.popover + 6, ev.choose - 2);
  const c3 = easeInOut(frame, ev.known + 8, ev.known + 40);
  const start = { x: 900, y: 560 };
  const cx = interpolate(c1, [0, 1], [start.x, jp.x + 30]) + (btn.x - (jp.x + 30)) * c2 + 120 * c3;
  const cy = interpolate(c1, [0, 1], [start.y, jp.y + 8]) + (btn.y - (jp.y + 8)) * c2 + 140 * c3;
  const press = (t: number) => { const d = frame - t; return d >= -3 && d < 6 ? 1 - 0.12 * Math.sin(Math.max(0, d + 3) / 9 * Math.PI) : 1; };
  const ripple = (t: number) => { const d = frame - t; return d >= 0 && d < 22 ? d / 22 : -1; };

  const rings = sp(ev.ringsIn, { damping: 24, stiffness: 60 });
  const maya = TARGETS[0];

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      <Camera keys={[
        { f: at, cx: 960, cy: 560, s: 1.0 }, { f: ev.brighten - 2, cx: 980, cy: 540, s: 1.04 },
        { f: ev.tap - 6, cx: 1180, cy: 470, s: 1.5 }, { f: ev.popover + 8, cx: 1230, cy: 580, s: 1.48 },
        { f: ev.choose - 8, cx: 1240, cy: 590, s: 1.5 }, { f: ev.known + 6, cx: 1240, cy: 580, s: 1.55 },
        { f: ev.popoverOut + 26, cx: 1080, cy: 480, s: 1.25 }, { f: at + 190, cx: 1110, cy: 460, s: 1.32 },
      ]}>
      <Glow x={960} y={540} r={760} opacity={0.32} />
      <Glow x={1262} y={400} r={380} color="214,31,105" opacity={0.22 * bright} />
      <Float scale={scale} tilt={0.5} seed={3} style={{ position: "absolute", left: 960 - CX, top: 540 - CY, width: 960, height: 540 }}>
        <div style={{ position: "relative", width: 960, height: 540 }}>
          {/* rings */}
          <svg width="960" height="540" style={{ position: "absolute", inset: 0, overflow: "visible" }}>
            {R.map((r, i) => (
              <ellipse key={r} cx={CX} cy={CY} rx={r * (0.85 + 0.15 * rings)} ry={r * EY * (0.85 + 0.15 * rings)} fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="1"
                strokeDasharray={i ? "3 6" : undefined} opacity={rings * (1 - 0.4 * focus)} />
            ))}
            {/* the thread to Jordan lights up once known */}
            <line x1={CX} y1={CY} x2={CX + (jp.x - CX) * knownP} y2={CY + (jp.y - CY) * knownP} stroke={APP.accent} strokeWidth="2.5" strokeLinecap="round" opacity={known ? 0.9 : 0} />
          </svg>

          {/* the target in the middle */}
          <div style={{ position: "absolute", left: CX - 60, top: CY - 40, width: 120, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, opacity: rings * (1 - 0.3 * popVis) }}>
            <Avatar name={maya.name} size={56} tone="ink" style={{ boxShadow: `0 0 0 4px rgba(255,255,255,.9), ${SHADOW(0.8)}` }} />
            <span style={{ color: "#fff", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", textShadow: "0 1px 8px rgba(0,0,0,.4)" }}>{maya.name}</span>
            <span style={{ color: "rgba(255,255,255,.7)", fontSize: 11.5, whiteSpace: "nowrap", marginTop: -4 }}>{maya.org}</span>
          </div>

          {/* chips */}
          {ORBIT.map((o, i) => {
            const p = pos(o.name, o.ring);
            const inP = sp(ev.ringsIn + 4 + i * 3, { damping: 15, stiffness: 140 });
            const isJ = o.name === "Jordan Park";
            const blur = isJ ? 0 : 1.2 + 1.6 * focus;
            const glow = isJ ? bright : 0;
            const k = isJ && known;
            return (
              <div key={o.name} style={{
                position: "absolute", left: p.x - 92, top: p.y - 22, width: 184, height: 44,
                transform: `scale(${(0.85 + 0.15 * inP) * (isJ ? (1 + 0.06 * glow) * press(ev.tap) * (k ? 1 + 0.05 * Math.sin(Math.min(1, knownP) * Math.PI) : 1) : 1)})`,
                opacity: inP * (isJ ? 1 : 0.75 - 0.3 * focus), filter: blur ? `blur(${blur}px)` : undefined, zIndex: isJ ? 5 : 1,
              }}>
                <div style={{
                  width: 184, height: 44, borderRadius: 44, display: "flex", alignItems: "center", gap: 8, padding: "0 12px 0 6px",
                  background: k ? APP.accent : APP.bg, color: k ? "#fff" : APP.ink,
                  border: `1px solid ${k ? APP.accent : glow > 0.05 ? `rgba(214,31,105,${0.5 * glow})` : APP.line}`,
                  boxShadow: `${glow > 0.01 && !k ? `0 0 0 ${3 * glow}px ${APP.accentSoft}, 0 0 ${24 * glow}px rgba(214,31,105,${0.45 * glow}), ` : ""}${SHADOW(0.5)}`,
                  position: "relative", overflow: "hidden",
                }}>
                  {k ? (
                    <span style={{ width: 32, height: 32, borderRadius: 32, background: "#fff", color: APP.accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <CheckIcon size={16} width={2.4} progress={Math.min(1, knownP)} />
                    </span>
                  ) : <Avatar name={o.name} size={32} tone={glow > 0.5 ? "accentSoft" : "soft"} />}
                  <span style={{ display: "flex", flexDirection: "column", lineHeight: 1.2, minWidth: 0 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap" }}>{o.name}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      {k && <span style={{ display: "flex", gap: 2 }}>{[1, 2, 3].map(d => <i key={d} style={{ width: 5, height: 5, borderRadius: 5, background: d <= (chosen === "Know well" ? 3 : 2) ? "#fff" : "rgba(255,255,255,.35)" }} />)}</span>}
                      <span style={{ fontSize: 11.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: k ? "rgba(255,255,255,.92)" : glow > 0.5 ? APP.accentStrong : APP.muted, fontWeight: glow > 0.5 && !k ? 500 : 400 }}>
                        {k ? chosen : glow > 0.5 ? "We think you know them" : o.label}
                      </span>
                    </span>
                  </span>
                  {isJ && <Sweep at={ev.brighten} dur={30} radius={44} />}
                </div>
                {isJ && ripple(ev.tap) >= 0 && <Ripple t={ripple(ev.tap)} x={114} y={30} />}
              </div>
            );
          })}

          {/* the popover */}
          {popVis > 0.001 && (
            <div style={{
              position: "absolute", left: PX, top: PY, width: PW, zIndex: 10, borderRadius: APP.radius, background: APP.bg, color: APP.ink,
              padding: 20, boxShadow: SHADOW(1.4), border: `1px solid ${APP.line}`,
              transform: `translateY(${(1 - popVis) * 24}px) scale(${0.94 + 0.06 * popVis})`, opacity: Math.min(1, popVis * 1.4), transformOrigin: "30% 0",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Avatar name="Jordan Park" size={48} tone={known ? "accent" : "soft"} />
                <div style={{ lineHeight: 1.25 }}>
                  <div style={{ fontSize: 19, fontWeight: 600 }}>Jordan Park</div>
                  <div style={{ fontSize: 13.5, color: APP.muted }}>Beauty creator</div>
                </div>
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, margin: "16px 0 10px" }}>Do you know Jordan?</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {(["Know well", "Know a bit"] as const).map((l, i) => {
                  const on = known && l === chosen;
                  const pr = l === chosen ? press(ev.choose) : 1;
                  return (
                    <div key={l} style={{
                      position: "relative", minHeight: 54, borderRadius: APP.radiusSm, padding: "8px 12px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 5,
                      border: `1px solid ${on ? APP.accent : APP.line}`, background: on ? APP.accent : APP.bg, color: on ? "#fff" : APP.ink,
                      fontSize: 15, fontWeight: 500, transform: `scale(${pr})`, overflow: "hidden",
                    }}>
                      {l}
                      <span style={{ display: "flex", gap: 2 }}>{[1, 2, 3].map(d => <i key={d} style={{ width: 6, height: 6, borderRadius: 6, background: d <= (i === 0 ? 3 : 2) ? (on ? "#fff" : APP.accent) : (on ? "rgba(255,255,255,.35)" : APP.line) }} />)}</span>
                      {l === chosen && ripple(ev.choose) >= 0 && <Ripple t={ripple(ev.choose)} x={64} y={28} dark />}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* cursor */}
          {frame >= ev.cursorIn && (
            <svg viewBox="0 0 24 24" width="26" height="26" style={{
              position: "absolute", left: cx, top: cy, zIndex: 20, overflow: "visible",
              opacity: interpolate(frame, [ev.cursorIn, ev.cursorIn + 8, ev.known + 26, ev.known + 40], [0, 1, 1, 0], clamp),
              transform: `scale(${Math.min(press(ev.tap), press(ev.choose))})`, transformOrigin: "4px 3px",
              filter: "drop-shadow(0 3px 6px rgba(0,0,0,.35))",
            }}>
              <path d="M4 2.5 L4 19 L8.4 15 L11.2 21.3 L14 20.1 L11.3 13.9 L17.2 13.6 Z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          )}
        </div>
      </Float>
      </Camera>
    </div>
  );
};

const Ripple: React.FC<{ t: number; x: number; y: number; dark?: boolean }> = ({ t, x, y, dark }) => {
  const e = 1 - Math.pow(1 - t, 3);
  const s = 8 + 90 * e;
  return <span style={{
    position: "absolute", left: x - s / 2, top: y - s / 2, width: s, height: s, borderRadius: s, pointerEvents: "none",
    border: `2px solid ${dark ? "rgba(255,255,255,.85)" : "rgba(214,31,105,.8)"}`, background: dark ? "rgba(255,255,255,.18)" : "rgba(214,31,105,.12)",
    opacity: 1 - t,
  }} />;
};
