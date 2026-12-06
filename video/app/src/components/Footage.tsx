// UI footage shots: the browser frame (desktop captures) and the device frame (phone captures),
// each with the camera (zoom/pan on manifest key moments), callouts, click ripples and the honesty
// badges. Missing footage renders a tasteful placeholder so the whole cut renders end to end.
import React, { useMemo } from "react";
import { AbsoluteFill, Freeze, interpolate, OffthreadVideo, Sequence, staticFile, useCurrentFrame } from "remotion";
import { buildKeys, Cam, camAt, transformFor, widthFit } from "../camera";
import { C, EASE_OUT, FONT } from "../theme";
import { ADDRESS_BAR_HOST, FPS, ResolvedClip, Segment } from "../timeline";
import { Badge, Callout, ClickRipple, MockBadge, SimBadge, SpeedBadge } from "./Overlays";
import { GradientBackdrop, Kicker, SoftBackdrop } from "./primitives";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// ─── Geometry per layout ────────────────────────────────────────────────────────────────────
const BROWSER = {
  h: { x: 220, y: 22, w: 1480, chrome: 48, vh: 832, mode: "fit" as const, radius: 18 }, // bottom at 902: captions sit below
  // 9:16: label at y 270 (below the Reels/TikTok top bar), window 330–1120, captions 1130–1280
  v: { x: 40, y: 330, w: 1000, chrome: 46, vh: 744, mode: "cover" as const, radius: 22 },
};

// ─── Placeholder ────────────────────────────────────────────────────────────────────────────
function Placeholder({ id, label, w, h }: { id: string; label: string; w: number; h: number }) {
  const f = useCurrentFrame();
  const phone = h > w;
  const u = phone ? w / 400 : w / 1536; // ~1 at the frame's display size
  const sheen = ((f * 1.2) % 260) - 80;
  const block = (x: number, y: number, bw: number, bh: number, r = 10 * u, c = "#E6E8F0") => (
    <div style={{ position: "absolute", left: x, top: y, width: bw, height: bh, borderRadius: r, background: c }} />
  );
  return (
    <div style={{ position: "relative", width: w, height: h, background: "#F7F8FB", overflow: "hidden", fontFamily: FONT }}>
      {/* app-like skeleton: top bar, a column of cards */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 64 * u, background: "#fff", borderBottom: `1px solid ${C.appLine}` }} />
      {block(24 * u, 18 * u, 28 * u, 28 * u, 9 * u, "#D9DBF7")}
      {block(62 * u, 26 * u, 90 * u, 12 * u, 6 * u)}
      {!phone && block(w / 2 - 240 * u, 18 * u, 480 * u, 28 * u, 14 * u, "#EFF0F5")}
      {phone
        ? [0, 1, 2, 3].map((i) => block(20 * u, (100 + i * 170) * u, w - 40 * u, 140 * u, 18 * u, "#fff"))
        : [0, 1, 2].map((i) => block(w * 0.08 + i * (w * 0.29), h * 0.62, w * 0.26, h * 0.26, 16 * u, "#fff"))}
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(100deg, transparent ${sheen}%, rgba(255,255,255,.55) ${sheen + 10}%, transparent ${sheen + 20}%)` }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: phone ? h * 0.36 : h * 0.3, textAlign: "center", color: C.navy }}>
        <div style={{ fontSize: (phone ? 30 : 46) * u, fontWeight: 700, letterSpacing: "-0.01em" }}>
          <span style={{ color: C.purple }}>{id}</span> · {label}
        </div>
        <div style={{ fontSize: (phone ? 18 : 22) * u, color: C.appMuted, marginTop: 12 * u, fontWeight: 500 }}>placeholder · footage pending</div>
      </div>
    </div>
  );
}

// ─── One clip, inside its viewport, with camera + overlays ──────────────────────────────────
function ClipLayer({ clip, seg, vw, vh, mode, defaultZoom, uiScale, radius, still, fixed }: { clip: ResolvedClip; seg: Segment; vw: number; vh: number; mode: "fit" | "cover"; defaultZoom: number; uiScale: number; radius: string; still?: boolean; fixed?: Cam }) {
  const rel = useCurrentFrame(); // frame within the clip
  const f = rel + clip.from; // frame within the segment
  const cw = clip.width, ch = clip.height;
  const keys = useMemo(() => {
    // Without key moments, a slow 3 % push keeps the frame alive.
    // phones never zoom (any push crops the page's left/right edge); the base frame shows full width
    const view = { vw, vh, cw, ch, mode };
    const base: Cam = { s: widthFit(view), cx: 0.5, cy: 0.5 };
    if (fixed) return [{ f: 0, ...fixed }];
    if (still) return [{ f: 0, ...base }];
    const k = buildKeys(clip.moments, base, 2.0, defaultZoom, clip.from, view); // 2560-wide captures: <= ~1.33x upscale at 2.0
    return k.map((x) => ({ ...x, f: x.f - clip.from }));
  }, [clip, defaultZoom, vw, vh, cw, ch, mode, still, fixed]);
  // a slow 2–3 % push keeps every frame alive, including held frames
  const drift = clip.def.blurRects || still || fixed ? 1 : interpolate(rel, [0, clip.frames], [1, clip.moments.some((m) => !m.noZoom && (m.rect || m.x != null)) ? 1.02 : 1.03]); // live clip: keep its clock overlay fully in frame
  const cam0 = camAt(keys, rel);
  const cam = { ...cam0, s: cam0.s * drift };
  const tf = transformFor(cam, cw, ch, vw, vh, mode);
  const frozen = rel >= clip.playFrames;
  const callouts = seg.callouts.filter((c) => seg.clips[c.clip] === clip);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: radius, background: "#F7F8FB" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: cw, height: ch, transform: `translate(${tf.tx}px, ${tf.ty}px) scale(${tf.k})`, transformOrigin: "0 0" }}>
        {clip.file ? (
          <Freeze frame={Math.max(0, clip.playFrames - 1)} active={frozen}>
            <OffthreadVideo src={staticFile(clip.file)} trimBefore={Math.round(clip.srcIn * FPS)} playbackRate={clip.rate} muted style={{ width: cw, height: ch }} />
          </Freeze>
        ) : (
          <Placeholder id={clip.def.id} label={clip.def.label} w={cw} h={ch} />
        )}
        {(clip.def.blurRects ?? []).map(([x, y, w, h], i) => (
          // privacy: frosted, feathered patch in source coordinates (moves with the camera)
          <div key={`b${i}`} style={{
            position: "absolute", left: x * cw, top: y * ch, width: w * cw, height: h * ch,
            backdropFilter: "blur(34px)", WebkitBackdropFilter: "blur(34px)", background: "rgba(255,255,255,.45)", borderRadius: 999,
          }} />
        ))}
      </div>
      {clip.def.maskTop ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: vh * clip.def.maskTop, background: "linear-gradient(#fff 72%, rgba(255,255,255,0))" }} />
      ) : null}
      {clip.moments.filter((m) => m.type === "click" && m.x != null && m.ripple !== false).map((m, i) => {
        const p = tf.map(m.x!, m.y!);
        return <ClickRipple key={i} x={p.x} y={p.y} f={f - m.f} scale={uiScale} />;
      })}
      </div>
      {callouts.map((c, i) => {
        const p = tf.map(c.x, c.y);
        return <Callout key={i} text={c.text} x={p.x} y={p.y} f={f - c.f} frames={c.frames} side={c.side} scale={uiScale} len={c.len} />;
      })}
    </AbsoluteFill>
  );
}

function Clips({ seg, vw, vh, mode, defaultZoom, uiScale, radius = "0", still }: { seg: Segment; vw: number; vh: number; mode: "fit" | "cover"; defaultZoom: number; uiScale: number; radius?: string; still?: boolean }) {
  return (
    <>
      {seg.clips.map((clip, i) => clip.def.float ? null : (
        <Sequence key={i} from={clip.from} durationInFrames={clip.frames} layout="none">
          <ClipLayer clip={clip} seg={seg} vw={vw} vh={vh} mode={mode} defaultZoom={defaultZoom} uiScale={uiScale} radius={radius} still={still} />
        </Sequence>
      ))}
    </>
  );
}

function useActiveClip(seg: Segment) {
  const f = useCurrentFrame();
  return seg.clips.find((c) => f >= c.from && f < c.from + c.frames) ?? seg.clips[seg.clips.length - 1];
}

function Badges({ seg, size, tone, direction = "row", clip: fixed }: { seg: Segment; size: number; tone: "light" | "dark"; direction?: "row" | "column"; clip?: ResolvedClip }) {
  const active = useActiveClip(seg);
  const clip = fixed ?? active;
  return (
    <div style={{ display: "flex", flexDirection: direction, gap: size * 0.5, alignItems: direction === "row" ? "center" : "flex-start" }}>
      {clip && clip.rate > 1.01 && <SpeedBadge rate={clip.rate} size={size} />}
      {seg.shot.sim && <SimBadge tone={tone} size={size} />}
      {seg.shot.mock && <MockBadge tone={tone} size={size} />}
      {seg.shot.liveFootage && <Badge tone={tone} dot={C.mint} size={size}>{seg.shot.liveFootage}</Badge>}
    </div>
  );
}

// ─── Browser frame ──────────────────────────────────────────────────────────────────────────
export function BrowserShot({ seg }: { seg: Segment }) {
  const v = seg.layout === "v";
  const g = BROWSER[seg.layout];
  const f = useCurrentFrame();
  const clip = useActiveClip(seg);
  const chrome = clip?.asset?.chrome !== true; // capture already has browser chrome → don't double it
  const lift = 1 + interpolate(f, [0, seg.frames], [0, 0.012], clamp);
  const floating = !!clip?.def.float;
  const kick = interpolate(f, [0, 14], [0, 1], { ...clamp, easing: EASE_OUT });
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <GradientBackdrop />
      {v && seg.shot.chapter && (
        <div style={{ position: "absolute", left: 84, top: 270, right: 150, opacity: kick, transform: `translateY(${(1 - kick) * 12}px)` }}>
          <Kicker size={28}>{seg.shot.chapter}</Kicker>
        </div>
      )}
      <div style={{
        position: "absolute", left: g.x, top: g.y, width: g.w, height: (chrome ? g.chrome : 0) + g.vh, borderRadius: g.radius,
        background: "#fff", boxShadow: "0 50px 140px rgba(3,6,30,.55), 0 0 0 1px rgba(255,255,255,.10)",
        transform: `scale(${lift})`, transformOrigin: "50% 40%", visibility: floating ? "hidden" : "visible",
      }}>
        {chrome && (
          <div style={{ height: g.chrome, borderRadius: `${g.radius}px ${g.radius}px 0 0`, background: "#F4F5F8", borderBottom: "1px solid #E4E6EC", display: "flex", alignItems: "center", padding: "0 20px", gap: 8, position: "relative" }}>
            {[0, 1, 2].map((i) => <div key={i} style={{ width: 13, height: 13, borderRadius: 99, background: "#D5D8E0" }} />)}
            <div style={{
              position: "absolute", left: "50%", transform: "translateX(-50%)", height: g.chrome - 18, minWidth: v ? 360 : 520,
              borderRadius: 10, background: "#fff", border: "1px solid #E4E6EC", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
              fontSize: v ? 17 : 18, color: "#5B6075", fontWeight: 500,
            }}>
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden><rect x="3" y="7" width="10" height="7" rx="2" fill="#8D92A6" /><path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="#8D92A6" strokeWidth="1.6" fill="none" /></svg>
              {ADDRESS_BAR_HOST}
            </div>
            {!v && <div style={{ marginLeft: "auto" }}><Badges seg={seg} size={17} tone="light" /></div>}
          </div>
        )}
        <div style={{ position: "relative", width: g.w, height: g.vh }}>
          <Clips seg={seg} vw={g.w} vh={g.vh} mode={g.mode} defaultZoom={1.3} uiScale={v ? 0.9 : 1} radius={chrome ? `0 0 ${g.radius}px ${g.radius}px` : `${g.radius}px`} />
          {(v || !chrome) && <div style={{ position: "absolute", left: 18, top: 18 }}><Badges seg={seg} size={v ? 22 : 17} tone="dark" /></div>}
        </div>
      </div>
      <FloatingClips seg={seg} />
    </AbsoluteFill>
  );
}

// ─── Device frame (generic modern phone, no trademarks) ─────────────────────────────────────
/** Floating panels: a tight-crop clip shown as a card on the backdrop (no browser window). */
function FloatingClips({ seg }: { seg: Segment }) {
  const v = seg.layout === "v";
  return (
    <>
      {seg.clips.map((clip, i) => {
        if (!clip.def.float) return null;
        const c = clip.def.crop ?? [0, 0, 1, 1];
        const w = Math.round(clip.width * c[2] * clip.def.float), h = Math.round(clip.height * c[3] * clip.def.float);
        return (
          <Sequence key={i} from={clip.from} durationInFrames={clip.frames} layout="none">
            <FloatCard clip={clip} seg={seg} w={w} h={h} v={v} />
          </Sequence>
        );
      })}
    </>
  );
}
function FloatCard({ clip, seg, w, h, v }: { clip: ResolvedClip; seg: Segment; w: number; h: number; v: boolean }) {
  const f = useCurrentFrame();
  const p = interpolate(f, [0, 12], [0, 1], { ...clamp, easing: EASE_OUT });
  const W = v ? 1080 : 1920;
  const cy = v ? 640 : 470;
  return (
    <div style={{ position: "absolute", left: (W - w) / 2, top: cy - h / 2, width: w, height: h, borderRadius: 22, overflow: "hidden", background: "#fff",
      boxShadow: "0 50px 140px rgba(3,6,30,.55), 0 0 0 1px rgba(255,255,255,.10)", opacity: p, transform: `translateY(${(1 - p) * 16}px) scale(${0.98 + 0.02 * p})` }}>
      <ClipLayer clip={clip} seg={seg} vw={w} vh={h} mode="fit" defaultZoom={1} uiScale={1} radius="22px"
        fixed={clip.def.crop ? { s: 1 / Math.min(clip.def.crop[2], clip.def.crop[3]), cx: clip.def.crop[0] + clip.def.crop[2] / 2, cy: clip.def.crop[1] + clip.def.crop[3] / 2 } : undefined} />
      <div style={{ position: "absolute", right: 14, top: 14 }}><Badges seg={seg} clip={clip} size={v ? 20 : 17} tone="light" /></div>
    </div>
  );
}

export function PhoneShot({ seg }: { seg: Segment }) {
  const v = seg.layout === "v";
  const f = useCurrentFrame();
  const clip = useActiveClip(seg);
  const aspect = clip ? clip.width / clip.height : 9 / 19.5;
  const bezel = v ? 16 : 15;
  const screenH = v ? 980 : 960;
  const screenW = Math.round(screenH * aspect);
  const bodyW = screenW + bezel * 2, bodyH = screenH + bezel * 2;
  const simParts = seg.shot.sim?.split(" · ");
  const sim = simParts ? [simParts[0], simParts.slice(1).join(" · ")] : undefined;
  const cx = v ? 540 : 1290; // 16:9: phone right of centre, type + captions in the left column
  const top = v ? 330 : (1080 - bodyH) / 2;
  const float = Math.sin(f / 45) * 5;
  const enter = interpolate(f, [0, 16], [0, 1], { ...clamp, easing: EASE_OUT });
  const r = bodyW * 0.15;
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <SoftBackdrop />
      {sim && !v && (
        <div style={{ position: "absolute", left: 180, top: 300, display: "flex", flexDirection: "column", color: C.navy, opacity: enter }}>
          <div style={{ fontSize: 24, fontWeight: 600, letterSpacing: "0.14em", textTransform: "uppercase", color: C.purple, maxWidth: 640, lineHeight: 1.5 }}>{sim[1]}</div>
          <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: "-0.02em", marginTop: 14 }}>{sim[0]}</div>
        </div>
      )}
      {v && seg.shot.chapter && (
        <div style={{ position: "absolute", left: 84, top: 270, right: 150 }}><Kicker size={28} color={C.purple}>{sim ? seg.shot.sim : seg.shot.chapter}</Kicker></div>
      )}
      <div style={{
        position: "absolute", left: cx - bodyW / 2, top: top + float + (1 - enter) * 30, width: bodyW, height: bodyH, borderRadius: r,
        background: "linear-gradient(145deg, #2A2F4E, #10132A 40%, #0A0C1E)", padding: bezel,
        boxShadow: "0 60px 120px rgba(19,31,96,.35), 0 20px 40px rgba(19,31,96,.25), inset 0 0 0 2px rgba(255,255,255,.08)",
      }}>
        {/* side buttons */}
        <div style={{ position: "absolute", right: -4, top: bodyH * 0.24, width: 4, height: bodyH * 0.1, borderRadius: 3, background: "#1A1E38" }} />
        <div style={{ position: "absolute", left: -4, top: bodyH * 0.2, width: 4, height: bodyH * 0.06, borderRadius: 3, background: "#1A1E38" }} />
        <div style={{ position: "absolute", left: -4, top: bodyH * 0.29, width: 4, height: bodyH * 0.06, borderRadius: 3, background: "#1A1E38" }} />
        <div style={{ position: "relative", width: screenW, height: screenH }}>
          <Clips seg={seg} vw={screenW} vh={screenH} mode="fit" defaultZoom={1.2} uiScale={0.8} radius={`${r - bezel}px`} still />
          {/* camera dot */}
          <div style={{ position: "absolute", left: "50%", top: 14, width: 14, height: 14, marginLeft: -7, borderRadius: 99, background: "#05060F", boxShadow: "0 0 0 2px rgba(255,255,255,.05)" }} />
        </div>
      </div>
      <div style={{ position: "absolute", ...(v ? { left: 84, top: 320 } : { left: 180, top: 64 }) }}>
        <Badges seg={seg} size={v ? 22 : 18} tone="light" />
      </div>
    </AbsoluteFill>
  );
}

export { Badge };
