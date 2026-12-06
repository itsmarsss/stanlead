// Shared scene plumbing: the beat wrapper (time-stretch + slots API), anchors, and the cluster.
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Basis, V3, project, clamp01, ramp, E, FRAME, LABELS } from "../engine/math";
import { Node, Thread, G } from "../engine/Space";
import { BEATS, BeatKey, MAYA, DEV, LENA, KAY, ORBIT, orbitPos, DEV_NEAR, LENA_NEAR, satellite, JORDAN_I, TARGETS } from "../world";

export interface Anchor { x: number; y: number; s: number; visible: boolean }
export type Anchors = Record<string, Anchor>;

/** Props every beat composition accepts. All optional: the defaults render a complete scene. */
export interface GraphBeatProps {
  /** Screen-space slot above the space, e.g. the UI agent's TargetCards. Gets beat time + node anchors. */
  overlay?: (ctx: SceneCtx) => React.ReactNode;
  /** Draw the graph's own minimal UI (target cards, message card, rule line). Default true. */
  fallbackUI?: boolean;
  /** Draw the kinetic type that belongs to the beat ("You want a brand deal.", step labels). Default true. */
  type?: boolean;
  /** Override the beat's length in seconds (default BEATS[key].dur); the scene time-stretches. */
  dur?: number;
  /** Hide all graph node labels between these beat-clock seconds (0.4 s fades), e.g. under a composited insert. */
  quietFrom?: number;
  quietTo?: number;
}
export interface SceneCtx {
  /** seconds on the scene's choreographed clock (0..base), already time-stretched */
  t: number;
  /** global film seconds (BEATS start + real elapsed) for continuous drifts */
  gt: number;
  /** the beat's choreographed length */
  base: number;
  anchors: Anchors;
  fallbackUI: boolean;
  type: boolean;
}
export type SceneFn = (ctx: Omit<SceneCtx, "anchors">) => { space: React.ReactNode; anchors: Anchors; front?: React.ReactNode };

export const anchor = (b: Basis, p: V3): Anchor => {
  const pr = project(b, p);
  return { x: pr.x, y: pr.y, s: pr.s, visible: pr.visible };
};

/** Default label-quiet windows (beat clock): B06 hides labels under the editor's live-run insert (9.4–11.6). */
export const QUIET: Partial<Record<BeatKey, [number, number]>> = { b06: [9.2, 11.8] };

/** Wraps a scene function as a beat composition component. */
export function makeBeat(key: BeatKey, scene: SceneFn): React.FC<GraphBeatProps> {
  const C: React.FC<GraphBeatProps> = ({ overlay, fallbackUI = true, type = true, dur, quietFrom = QUIET[key]?.[0], quietTo = QUIET[key]?.[1] }) => {
    const frame = useCurrentFrame();
    const { fps, width, height } = useVideoConfig();
    FRAME.W = width;
    FRAME.H = height;
    const beat = BEATS[key];
    const real = frame / fps;
    const d = dur ?? beat.dur;
    const t = real * (beat.base / d);
    const gt = beat.start + real;
    LABELS.mul = quietFrom != null && quietTo != null ? 1 - ramp(t, quietFrom - 0.4, quietFrom, E.inOut) * (1 - ramp(t, quietTo, quietTo + 0.4, E.inOut)) : 1;
    const { space, anchors, front } = scene({ t, gt, base: beat.base, fallbackUI, type });
    return (
      <AbsoluteFill style={{ fontFamily: G.font }}>
        {space}
        {front}
        {overlay && <AbsoluteFill style={{ zIndex: 400000 }}>{overlay({ t, gt, base: beat.base, anchors, fallbackUI, type })}</AbsoluteFill>}
      </AbsoluteFill>
    );
  };
  C.displayName = BEATS[key].id;
  return C;
}

// ─── The cluster: three targets, Maya's orbit, and the satellites of Dev and Lena ───────────
export interface ClusterProps {
  gt: number;
  opacity?: number;
  labels?: number; // 0..1 name labels
  orbitLabels?: number;
  threads?: number; // 0..1 cluster threads drawn (staggered)
  targetGlow?: number; // 0..1 the three targets light up
  dim?: number; // 0..1 everything recedes
  devSink?: number; // 0..1 the stale candidate sinks and dims
  hideMayaLena?: boolean;
  jordan?: number; // 0..1 Jordan brightens to mint
  orbitBlur?: number; // extra blur on orbit names except Jordan
  scale?: number;
  showOrbit?: number; // 0..1 orbit people visible
  skipJordan?: boolean; // the caller draws Jordan itself
  satLabels?: number; // labels on Dev's and Lena's satellites (default = orbitLabels)
}
export const targetPos = { maya: MAYA, dev: DEV, lena: LENA, kay: KAY };

export const devPos = (sink: number): V3 => [DEV[0], DEV[1] + sink * 260, DEV[2] + sink * 200];

export const Cluster: React.FC<ClusterProps> = ({ gt, opacity = 1, labels = 1, orbitLabels = 0, threads = 1, targetGlow = 0, dim = 0, devSink = 0, jordan = 0, orbitBlur = 0, scale = 1, showOrbit = 1, skipJordan = false, satLabels }) => {
  const els: React.ReactNode[] = [];
  const tw = (i: number, n: number) => clamp01((threads * (n + 3) - i) / 3); // staggered 0..1 per thread
  // Maya's orbit
  ORBIT.forEach((o, i) => {
    const p = orbitPos(i, gt);
    const isJ = i === JORDAN_I;
    if (isJ && skipJordan) return;
    const linked = o.ring === 0;
    els.push(<Thread key={`ot${i}`} a={MAYA} b={p} bend={[0, -60, 0]} to={E.inOut(tw(i, ORBIT.length))} color={isJ && jordan > 0 ? G.mint : linked ? G.purple : G.purpleSoft} width={isJ ? 1.8 + jordan * 1.6 : 1.4} opacity={opacity * (1 - dim * 0.6) * showOrbit * (isJ ? 1 : 1 - jordan * 0.45)} glow={0.8} head={false} />);
    els.push(<Node key={`on${i}`} pos={p} r={isJ ? 9 + jordan * 5 : 8} color={isJ && jordan > 0.02 ? G.mint : G.mist} glow={isJ ? 0.5 + jordan * 0.9 : 0.4} opacity={opacity * showOrbit * (1 - dim * 0.5)}
      label={o.name} sub={isJ && jordan > 0.5 ? undefined : undefined} labelOpacity={orbitLabels * (isJ ? 1 : 1 - jordan * 0.35)} labelScale={isJ ? 1 + jordan * 0.35 : 0.95} blurBoost={isJ ? 0 : orbitBlur} dim={isJ ? 0 : jordan * 0.4} />);
  });
  // satellites
  const sats: [V3, string[], string][] = [[devPos(devSink), DEV_NEAR, "d"], [LENA, LENA_NEAR, "l"]];
  sats.forEach(([c, names, k]) => names.forEach((n, i) => {
    const p = satellite(c, i, names.length, gt);
    els.push(<Thread key={`${k}t${i}`} a={c} b={p} bend={[0, -40, 0]} to={E.inOut(tw(i + 2, names.length + 2))} color={G.purple} width={1.2} opacity={opacity * (1 - dim * 0.6) * (k === "d" ? 1 - devSink * 0.7 : 1)} glow={0.6} head={false} />);
    els.push(<Node key={`${k}n${i}`} pos={p} r={6.5} color={G.mist} glow={0.3} opacity={opacity * (1 - dim * 0.5) * (k === "d" ? 1 - devSink * 0.6 : 1)} label={n} labelOpacity={(satLabels ?? orbitLabels) * 0.8} labelScale={0.7} />);
  }));
  // targets
  const tg: [V3, number, number][] = [[MAYA, 0, 0], [devPos(devSink), 1, devSink], [LENA, 2, 0]];
  tg.forEach(([p, i, sink]) => {
    const T = TARGETS[i];
    els.push(<Node key={`tg${i}`} pos={p} r={15 * scale} color={sink > 0.3 ? "#9AA3C7" : G.mist} glow={(0.55 + targetGlow * 0.8) * (1 - sink * 0.6)} ring={targetGlow * (1 - sink)} opacity={opacity * (1 - sink * 0.45)} dim={sink * 0.7}
      label={T.name} sub={`${T.org}`} labelOpacity={labels * (1 - dim)} labelScale={1.05} />);
  });
  return <>{els}</>;
};

export const fade = (t: number, a: number, b: number) => ramp(t, a, b, E.inOut);
