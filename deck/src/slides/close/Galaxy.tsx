import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { easing } from "maath";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";

// Slide 9's scene. s0: the camera pulls back from one orbit to a constellation of five, one per
// kind of ask, each with a lit path You → friend → target and mint pulses on it. s1: unchanged
// (the DOM adds the "Next" line). s2: every person flies into the StanLead mark, an arch between two
// dots (app/icon.svg). All state is damped toward targets derived from `step`, so back works.

// Creator asks; order follows the layout (front, left, back-left, back-right, right).
export const GOALS = ["brand deal", "speaking gig", "podcast slot", "collab", "sponsor"];

// Stan hexes (theme.css), as raw sRGB triples: the shaders write them untouched.
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const C = {
  purple: hex("#6355FF"), soft: hex("#B5BCFF"), lav: hex("#EBEDFF"), mint: hex("#30FFB4"),
  white: hex("#FFFFFF"), blue: hex("#3E68FF"), dim: hex("#4D3DF2"),
};

const TILT = 0.5;                     // the disc leans back so we look down onto it
const END = new THREE.Vector3(3.2, -0.2, 0);
const R = 1.75;                       // cluster distance from You
const RING = [0.22, 0.42];
const RING_N = [8, 13];
const DUST = 900;
const DUST_TO_ARCH = 230;

// Rng with a seed so the layout is the same every run.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const clusterPos = GOALS.map((_, k) => {
  const a = THREE.MathUtils.degToRad(112 + 72 * k);
  return new THREE.Vector3(R * Math.cos(a) * 1.04, (k % 2 ? 0.16 : -0.1), R * Math.sin(a) * 0.9);
});
const friendPos = clusterPos.map(c => c.clone().add(c.clone().setY(0).normalize().multiplyScalar(-RING[1])));

function quad(a: THREE.Vector3, b: THREE.Vector3, lift: number, n: number) {
  const ctl = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, lift, 0));
  return new THREE.QuadraticBezierCurve3(a, ctl, b).getPoints(n);
}
const paths = clusterPos.map((c, k) => {
  const a = quad(new THREE.Vector3(), friendPos[k], 0.7, 40);
  const b = quad(friendPos[k], c, 0.22, 16).slice(1);
  return [...a, ...b];
});
const pathCurves = paths.map(p => new THREE.CatmullRomCurve3(p));

// The StanLead mark from app/icon.svg (viewBox 64): M14 42 c4-13 10-19 18-19 s14 6 18 19, dots at
// (14,44) and (50,44) r 5.5. Mapped to world units, centred above the end-card text.
const S = 0.07, YC = 1.37;
const svg = (u: number, v: number) => new THREE.Vector3((u - 32) * S, (33 - v) * S + YC, 0);
const archCurve = new THREE.CurvePath<THREE.Vector3>();
archCurve.add(new THREE.CubicBezierCurve3(svg(14, 42), svg(18, 29), svg(24, 23), svg(32, 23)));
archCurve.add(new THREE.CubicBezierCurve3(svg(32, 23), svg(40, 23), svg(46, 29), svg(50, 42)));
const archSmooth = new THREE.CatmullRomCurve3(archCurve.getSpacedPoints(80));
const DOT_L = svg(14, 44), DOT_R = svg(50, 44), DOT_R_W = 5.5 * S;

// ---------- point sprites ----------
const vert = /* glsl */ `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  uniform float uPx; uniform float uFocus;
  varying vec3 vColor; varying float vAlpha; varying float vBlur;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float depth = -mv.z;
    gl_Position = projectionMatrix * mv;
    float blur = clamp(abs(depth - uFocus) / 5.0, 0.0, 1.6);   // fake depth of field
    float near = smoothstep(0.4, 1.8, depth);
    float fog = mix(1.0, 0.35, smoothstep(10.5, 15.0, depth));
    vBlur = blur;
    vAlpha = aAlpha * near * fog / (1.0 + blur * 2.2);
    vColor = aColor;
    gl_PointSize = depth > 0.05 ? min(aSize * (1.0 + blur * 1.4) * uPx / depth, 140.0) : 0.0;
  }`;
const frag = /* glsl */ `
  varying vec3 vColor; varying float vAlpha; varying float vBlur;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float edge = mix(0.42, 1.0, clamp(vBlur, 0.0, 1.0));
    float core = 1.0 - smoothstep(edge * 0.45, edge, r);
    float glow = pow(max(1.0 - r, 0.0), 3.0) * 0.5;
    float a = (core + glow) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.25), a);
  }`;

function pointsMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 800 }, uFocus: { value: 10 } },
  });
}

type Field = {
  n: number;
  kind: Uint8Array; k: Uint8Array;             // 0 dust, 1 ring person, 2 target, 3 friend, 4 you
  local: Float32Array;                          // static local position (dust, target, friend, you)
  ringR: Float32Array; ringA: Float32Array; ringV: Float32Array; ringY: Float32Array;
  arch: Float32Array; toArch: Uint8Array; delay: Float32Array; phase: Float32Array;
  colA: Float32Array; colB: Float32Array; sizeA: Float32Array; alphaA: Float32Array;
};

function buildField(): Field {
  const r = rng(9);
  const people = GOALS.length * (RING_N[0] + RING_N[1] + 2) + 1;
  const n = people + DUST;
  const f: Field = {
    n, kind: new Uint8Array(n), k: new Uint8Array(n), local: new Float32Array(n * 3),
    ringR: new Float32Array(n), ringA: new Float32Array(n), ringV: new Float32Array(n), ringY: new Float32Array(n),
    arch: new Float32Array(n * 3), toArch: new Uint8Array(n), delay: new Float32Array(n), phase: new Float32Array(n),
    colA: new Float32Array(n * 3), colB: new Float32Array(n * 3), sizeA: new Float32Array(n), alphaA: new Float32Array(n),
  };
  let i = 0;
  const put = (kind: number, k: number, col: number[], size: number, alpha: number, p?: THREE.Vector3) => {
    f.kind[i] = kind; f.k[i] = k; f.colA.set(col, i * 3); f.sizeA[i] = size; f.alphaA[i] = alpha;
    if (p) f.local.set([p.x, p.y, p.z], i * 3);
    f.phase[i] = r() * Math.PI * 2;
    return i++;
  };
  put(4, 0, C.white, 0.34, 1, new THREE.Vector3());
  GOALS.forEach((_, k) => {
    put(2, k, C.lav, 0.3, 1, clusterPos[k]);
    put(3, k, C.mint, 0.17, 1, friendPos[k]);
    RING.forEach((rad, ri) => {
      for (let j = 0; j < RING_N[ri]; j++) {
        const id = put(1, k, ri ? C.soft : C.lav, ri ? 0.075 : 0.09, ri ? 0.7 : 0.85);
        f.ringR[id] = rad; f.ringA[id] = (j / RING_N[ri]) * Math.PI * 2 + r() * 0.25 + ri * 0.4;
        f.ringV[id] = ri ? -0.035 : 0.05; f.ringY[id] = (r() - 0.5) * 0.06;
      }
    });
  });
  for (let d = 0; d < DUST; d++) {
    // a loose two-arm spiral, thicker toward the rim, plus a few far stars
    const far = r() < 0.18;
    const rad = far ? 4 + r() * 6 : 0.4 + Math.pow(r(), 0.7) * 5.2;
    const arm = (d % 2) * Math.PI + rad * 0.55 + (r() - 0.5) * 1.3;
    const y = (r() - 0.5) * (far ? 5 : 0.25 + rad * 0.08);
    const col = r() < 0.5 ? C.purple : r() < 0.6 ? C.soft : C.blue;
    put(0, 0, col, 0.035 + r() * 0.04, 0.35 + r() * 0.45, new THREE.Vector3(Math.cos(arm) * rad, y, Math.sin(arm) * rad));
  }
  // Who flies into the arch: every person, plus some dust for density.
  const dustIdx = Array.from({ length: DUST }, (_, d) => people + d).sort(() => r() - 0.5).slice(0, DUST_TO_ARCH);
  const goers = [...Array.from({ length: people }, (_, p) => p), ...dustIdx];
  const v = new THREE.Vector3();
  goers.forEach((id, gi) => {
    f.toArch[id] = 1;
    const u = r();
    if (u < 0.72) {
      archSmooth.getPointAt((gi * 0.618034) % 1, v);
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * 0.24;
      v.x += Math.cos(a) * rr; v.y += Math.sin(a) * rr; v.z += (r() - 0.5) * 0.12;
    } else {
      v.copy(u < 0.86 ? DOT_L : DOT_R);
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * DOT_R_W * 0.85;
      v.x += Math.cos(a) * rr; v.y += Math.sin(a) * rr; v.z += (r() - 0.5) * 0.12;
    }
    f.arch.set([v.x, v.y, v.z], id * 3);
    f.colB.set(r() < 0.25 ? C.purple : r() < 0.5 ? C.soft : C.lav, id * 3);
    f.delay[id] = r();
  });
  return f;
}

const smooth = (x: number) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };

export function Galaxy({ step }: SlideProps) {
  const field = useMemo(buildField, []);
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const lines = useRef<(THREE.Object3D & { material: THREE.Material })[]>([]);
  const rings = useRef<(THREE.Object3D & { material: THREE.Material })[]>([]);
  const labels = useRef<HTMLDivElement[]>([]);
  const tube = useRef<THREE.Mesh>(null);
  const dotL = useRef<THREE.Mesh>(null);
  const dotR = useRef<THREE.Mesh>(null);
  const st = useRef({ pull: reducedMotion() ? 1 : 0, conv: step >= 2 ? 1 : 0, t0: -1 });

  // Start pose: close in on the brand-deal orbit, so the pull-back reveals the rest.
  const start = useMemo(() => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT + 0.25, -0.7, 0));
    const pos = new THREE.Vector3(0.25, 0.05, 5.6).sub(clusterPos[0].clone().applyQuaternion(q));
    return { pos, yaw: -0.7, tilt: TILT + 0.25 };
  }, []);

  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(field.n * 3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(field.n * 3), 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(field.n), 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(field.n), 1));
    return { g, m: pointsMaterial() };
  }, [field]);

  // Pulses: two per lit path, plus one that runs along the arch at the end.
  const PULSES = GOALS.length * 2 + 1;
  const pulse = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PULSES * 3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(Array.from({ length: PULSES }, () => C.mint).flat()), 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(PULSES).fill(0.2), 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(PULSES), 1));
    return { g, m: pointsMaterial() };
  }, [PULSES]);
  const archPulse = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(C.mint), 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array([0.6]), 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(1), 1));
    return { g, m: pointsMaterial() };
  }, []);

  // A soft purple halo behind the finished mark (a cheap stand-in for bloom).
  const glow = useMemo(() => {
    const n = 34, g = new THREE.BufferGeometry(), pos: number[] = [];
    for (let j = 0; j < 32; j++) pos.push(...archSmooth.getPointAt(j / 31).toArray());
    pos.push(...DOT_L.toArray(), ...DOT_R.toArray());
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pos.map((x, j) => (j % 3 === 2 ? x - 0.3 : x))), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => C.purple).flat()), 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(n).fill(1.5), 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(n), 1));
    return { g, m: pointsMaterial() };
  }, []);

  const pathColors = useMemo(() => paths.map(p => p.map((_, j) => {
    const t = j / (p.length - 1);
    return new THREE.Color().setRGB(...(t < 0.7 ? C.purple : C.mint), THREE.SRGBColorSpace).lerp(
      new THREE.Color().setRGB(...(t < 0.7 ? C.soft : C.mint), THREE.SRGBColorSpace), t < 0.7 ? t / 0.7 : 1);
  })), []);
  const ringPts = useMemo(() => clusterPos.map(c => RING.map(rad =>
    Array.from({ length: 65 }, (_, j) => { const a = (j / 64) * Math.PI * 2; return new THREE.Vector3(c.x + Math.cos(a) * rad, c.y, c.z + Math.sin(a) * rad); }))), []);
  // The mark's tube carries Stan's badge gradient, blue at the left dot → purple → violet.
  const tubeGeo = useMemo(() => {
    const g = new THREE.TubeGeometry(archSmooth, 120, 0.21, 16);
    const uv = g.getAttribute("uv"), col = new Float32Array(uv.count * 3), c = new THREE.Color();
    const a = new THREE.Color("#3E68FF"), m = new THREE.Color("#6355FF"), b = new THREE.Color("#6D55FF");
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      if (u < 0.5) c.lerpColors(a, m, u * 2); else c.lerpColors(m, b, (u - 0.5) * 2);
      c.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);

  // Labels: plain DOM over the canvas, positioned by projecting each target every frame (crisp
  // text, no extra React roots). Removed with the scene.
  const gl = useThree(s => s.gl);
  useEffect(() => {
    const host = gl.domElement.parentElement!;
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    labels.current = [...GOALS, "you"].map((txt, k) => {
      const el = document.createElement("div");
      el.textContent = txt;
      const you = k === GOALS.length;
      el.style.cssText = `position:absolute;left:0;top:0;font-family:var(--mono);font-weight:600;letter-spacing:.12em;
        text-transform:uppercase;white-space:nowrap;opacity:0;will-change:transform,opacity;
        color:${you ? "#30FFB4" : "#EBEDFF"};text-shadow:0 0 18px ${you ? "rgb(48 255 180 / .6)" : "rgb(99 85 255 / .9)"}`;
      box.appendChild(el);
      return el;
    });
    host.appendChild(box);
    return () => { box.remove(); labels.current = []; };
  }, [gl]);
  useEffect(() => () => {
    for (const o of [pts, pulse, archPulse, glow]) { o.g.dispose(); o.m.dispose(); }
    tubeGeo.dispose();
  }, [pts, pulse, archPulse, glow, tubeGeo]);
  const labelAt = useMemo(() => [...clusterPos.map((c, k) => k === 0 ? new THREE.Vector3(c.x, c.y - 0.05, c.z + 0.62) : new THREE.Vector3(c.x, c.y + 0.34, c.z)), new THREE.Vector3(0.36, -0.2, 0)], []);

  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const w = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, dt) => {
    const s = st.current, t = state.clock.elapsedTime;
    if (s.t0 < 0) s.t0 = t;
    const rm = reducedMotion();
    const convTo = step >= 2 ? 1 : 0;
    if (rm) { s.pull = 1; s.conv = convTo; }
    else { easing.damp(s, "pull", t - s.t0 > 0.3 ? 1 : 0, 0.65, dt); easing.damp(s, "conv", convTo, 0.42, dt); }
    const pull = s.pull, conv = s.conv;
    const pe = pull; // already eased by damping

    const uPx = (state.size.height * state.viewport.dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(35 / 2)));
    for (const m of [pts.m, pulse.m, archPulse.m, glow.m]) m.uniforms.uPx.value = uPx;

    const o = outer.current!, inn = inner.current!;
    o.position.lerpVectors(start.pos, END, pe);
    o.rotation.x = THREE.MathUtils.lerp(start.tilt, TILT, pe);
    inn.rotation.y = THREE.MathUtils.lerp(start.yaw, 0, pe) + Math.sin(t * 0.09) * 0.07 + conv * 0.5;
    o.position.y += Math.sin(t * 0.35) * 0.04;
    o.updateMatrixWorld(true);
    m4.copy(inn.matrixWorld);

    // Paths, rings, labels fade as the constellation folds into the mark.
    const galaxyA = 1 - smooth(conv * 2.2);
    const reveal = smooth((pull - 0.55) / 0.4);
    lines.current.forEach((l, k) => { if (l) (l.material as THREE.Material).opacity = galaxyA * smooth(reveal * 1.4 - k * 0.08) * 0.95; });
    rings.current.forEach(l => { if (l) (l.material as THREE.Material).opacity = galaxyA * 0.16; });
    const labelA = galaxyA * reveal;
    const W = state.size.width, H = state.size.height, fs = Math.round(21 * W / 1920);
    labels.current.forEach((el, k) => {
      v.copy(labelAt[k]).applyMatrix4(m4).project(state.camera);
      el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px, ${(-v.y * 0.5 + 0.5) * H}px) translate(-50%, -50%)`;
      el.style.fontSize = `${fs}px`;
      el.style.opacity = String(k === GOALS.length ? labelA : labelA * smooth(reveal * 1.5 - k * 0.1));
    });
    pts.m.uniforms.uFocus.value = 10 - o.position.z;

    // Points: galaxy position (through the group transform) → arch position, staggered.
    const P = pts.g.attributes.position.array as Float32Array;
    const COL = pts.g.attributes.aColor.array as Float32Array;
    const SZ = pts.g.attributes.aSize.array as Float32Array;
    const AL = pts.g.attributes.aAlpha.array as Float32Array;
    const f = field;
    for (let i = 0; i < f.n; i++) {
      const kind = f.kind[i], i3 = i * 3;
      if (kind === 1) {
        const c = clusterPos[f.k[i]], a = f.ringA[i] + t * f.ringV[i];
        v.set(c.x + Math.cos(a) * f.ringR[i], c.y + f.ringY[i], c.z + Math.sin(a) * f.ringR[i]);
      } else {
        v.set(f.local[i3], f.local[i3 + 1] + (kind === 0 ? Math.sin(t * 0.5 + f.phase[i]) * 0.03 : 0), f.local[i3 + 2]);
      }
      v.applyMatrix4(m4);
      let mix = 0;
      if (f.toArch[i]) {
        mix = smooth((conv - f.delay[i] * 0.35) / 0.65);
        if (mix > 0) {
          w.set(f.arch[i3] + Math.sin(t * 1.3 + f.phase[i]) * 0.015, f.arch[i3 + 1] + Math.cos(t * 1.1 + f.phase[i]) * 0.015, f.arch[i3 + 2]);
          v.lerp(w, mix);
          v.z += Math.sin(Math.PI * mix) * 1.1;                   // swoop toward the lens mid-flight
        }
      }
      P[i3] = v.x; P[i3 + 1] = v.y; P[i3 + 2] = v.z;
      for (let c = 0; c < 3; c++) COL[i3 + c] = f.colA[i3 + c] + (f.colB[i3 + c] - f.colA[i3 + c]) * mix;
      const twinkle = kind === 0 ? 0.75 + 0.25 * Math.sin(t * 1.7 + f.phase[i]) : 1;
      SZ[i] = f.sizeA[i] + (0.05 - f.sizeA[i]) * mix;
      const base = f.alphaA[i] * twinkle;
      // In flight they glow; once landed they fade to a faint sparkle so the mark carries the look.
      AL[i] = f.toArch[i] ? base * (1 - mix) + Math.sin(Math.PI * mix) * 0.5 + mix * 0.06 : base * (1 - conv * 0.65);
      if (kind === 3) AL[i] *= 0.4 + 0.6 * reveal;               // friends light up with their paths
    }
    pts.g.attributes.position.needsUpdate = true;
    pts.g.attributes.aColor.needsUpdate = true;
    pts.g.attributes.aSize.needsUpdate = true;
    pts.g.attributes.aAlpha.needsUpdate = true;

    // Pulses ride each lit path (in the inner group's local space).
    const PP = pulse.g.attributes.position.array as Float32Array;
    const PA = pulse.g.attributes.aAlpha.array as Float32Array;
    pathCurves.forEach((curve, k) => {
      for (let j = 0; j < 2; j++) {
        const id = k * 2 + j, u = (t * 0.32 + j * 0.5 + k * 0.17) % 1;
        curve.getPointAt(u, v);
        PP.set([v.x, v.y, v.z], id * 3);
        PA[id] = Math.sin(Math.PI * u) * galaxyA * reveal;
      }
    });
    pulse.g.attributes.position.needsUpdate = true;
    pulse.g.attributes.aAlpha.needsUpdate = true;

    // The mark draws itself left to right once the points have mostly landed.
    const draw = smooth((conv - 0.55) / 0.4);
    const tg = tube.current!.geometry as THREE.TubeGeometry;
    const per = 16 * 6;
    const count = Math.floor(draw * 120) * per;
    tg.setDrawRange(0, count);
    (tube.current!.material as THREE.MeshBasicMaterial).opacity = draw;
    (glow.g.attributes.aAlpha.array as Float32Array).fill(draw * (0.3 + 0.05 * Math.sin(t * 1.6)));
    glow.g.attributes.aAlpha.needsUpdate = true;
    const sL = smooth((conv - 0.6) / 0.2), sR = smooth((draw - 0.85) / 0.15);
    dotL.current!.scale.setScalar(Math.max(sL, 0.0001));
    dotR.current!.scale.setScalar(Math.max(sR, 0.0001));
    const ap = archPulse.g.attributes.position.array as Float32Array;
    const u = (t * 0.28) % 1;
    archSmooth.getPointAt(u, v);
    ap.set([v.x, v.y, v.z + 0.25]);
    (archPulse.g.attributes.aAlpha.array as Float32Array)[0] = smooth((draw - 0.9) / 0.1) * Math.sin(Math.PI * u);
    archPulse.g.attributes.position.needsUpdate = true;
    archPulse.g.attributes.aAlpha.needsUpdate = true;
  });

  return (
    <>
      <group ref={outer}>
        <group ref={inner}>
          {paths.map((p, k) => (
            <Line key={k} ref={el => { lines.current[k] = el as never; }} points={p} vertexColors={pathColors[k]}
              lineWidth={3.2} transparent opacity={0} toneMapped={false} depthWrite={false} />
          ))}
          {ringPts.flatMap((rs, k) => rs.map((r, ri) => (
            <Line key={`${k}-${ri}`} ref={el => { rings.current[k * 2 + ri] = el as never; }} points={r} color="#B5BCFF"
              lineWidth={1.2} transparent opacity={0} toneMapped={false} depthWrite={false} />
          )))}
          <points geometry={pulse.g} material={pulse.m} frustumCulled={false} />
        </group>
      </group>
      <points geometry={pts.g} material={pts.m} frustumCulled={false} renderOrder={1} />
      <points geometry={glow.g} material={glow.m} frustumCulled={false} />
      <mesh ref={tube} geometry={tubeGeo}>
        <meshStandardMaterial vertexColors roughness={0.32} metalness={0.15} transparent opacity={0} toneMapped={false} />
      </mesh>
      <mesh ref={dotL} position={DOT_L} scale={0.0001}>
        <sphereGeometry args={[DOT_R_W, 40, 24]} />
        <meshStandardMaterial color="#3E68FF" roughness={0.32} metalness={0.15} toneMapped={false} />
      </mesh>
      <mesh ref={dotR} position={DOT_R} scale={0.0001}>
        <sphereGeometry args={[DOT_R_W, 40, 24]} />
        <meshStandardMaterial color="#6D55FF" roughness={0.32} metalness={0.15} toneMapped={false} />
      </mesh>
      <ambientLight intensity={0.9} />
      <directionalLight position={[-3, 4, 6]} intensity={2.2} />
      <directionalLight position={[4, -2, 3]} intensity={0.6} color="#B5BCFF" />
      <points geometry={archPulse.g} material={archPulse.m} frustumCulled={false} renderOrder={2} />
    </>
  );
}
