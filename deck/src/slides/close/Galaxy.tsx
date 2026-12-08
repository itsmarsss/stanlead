import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { easing } from "maath";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";
import { lockupAt } from "../../ui/Mark";

// The close's scene. s0: a slow camera pull-back from one orbit to a quiet, matte constellation
// of asks, each with one lit path You → friend → target. s1: holds. s2: every person flies into
// the shape of the StanLead mark at the lockup point and fades there as the flat DOM mark
// (ui/Mark.tsx, drawn by 09-close.tsx) draws in. State is damped toward targets derived from `step`.

// Asks; order follows the layout, clockwise from the front.
export const GOALS = ["Brand deal", "Speaking gig", "Podcast slot", "Coffee chat", "Collab", "Sponsor"];

// The end lockup's centre on the 1920 frame; the slide places the DOM lockup with the same call.
export const LOCK = { cx: 960, cy: 380 };

// Stan hexes as raw sRGB triples: the point shader writes them untouched.
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
const C = { purple: hex("#6355FF"), soft: hex("#B5BCFF"), lav: hex("#EBEDFF"), white: hex("#FFFFFF") };

const TILT = 0.5;                     // the disc leans back so we look down onto it
const END = new THREE.Vector3(3.2, -0.2, 0);
const R = 1.75;                       // cluster distance from You
const RING = [0.2, 0.38];
const RING_N = [5, 9];
const DUST = 300;
const DUST_TO_ARCH = 70;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const clusterPos = GOALS.map((_, k) => {
  const a = THREE.MathUtils.degToRad(118 + 60 * k);
  return new THREE.Vector3(R * Math.cos(a) * 1.04, (k % 2 ? 0.16 : -0.1), R * Math.sin(a) * 0.9);
});
const friendPos = clusterPos.map(c => c.clone().add(c.clone().setY(0).normalize().multiplyScalar(-RING[1])));

function quad(a: THREE.Vector3, b: THREE.Vector3, lift: number, n: number) {
  const ctl = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(0, lift, 0));
  return new THREE.QuadraticBezierCurve3(a, ctl, b).getPoints(n);
}
const paths = clusterPos.map((c, k) => [...quad(new THREE.Vector3(), friendPos[k], 0.7, 40), ...quad(friendPos[k], c, 0.22, 16).slice(1)]);

// The open-door mark's outline (ui/Mark.tsx, viewBox 0 0 128 128, path
// `M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z`): the disc rim (centre 64,64, r 38)
// broken at the bottom by the doorway (x 54–74, round top r 10 at y 66). Sampled as an evenly
// spaced polyline, mapped from the mark's DOM box on the 1920 frame into world units at z 0
// (1 unit ≈ 171.4 px with the deck camera).
const PX = 540 / (10 * Math.tan(THREE.MathUtils.degToRad(35 / 2)));
type Box = { left: number; top: number; width: number };
function markShape(box: Box) {
  const k = box.width / 128;
  const P = (x: number, y: number) => new THREE.Vector3((box.left + x * k - 960) / PX, (540 - (box.top + y * k)) / PX, 0);
  const svg: [number, number][] = [];
  const gap = Math.asin(10 / 38);                       // half-angle of the doorway at the rim
  for (let j = 0; j <= 120; j++) {                       // rim: from the door's right jamb round to its left
    const a = Math.PI / 2 + gap + (j / 120) * (2 * Math.PI - 2 * gap);
    svg.push([64 + 38 * Math.cos(a), 64 + 38 * Math.sin(a)]);
  }
  for (let j = 1; j <= 12; j++) svg.push([54, 100.66 - (j / 12) * 34.66]);                    // left jamb up
  for (let j = 1; j <= 16; j++) { const a = Math.PI + (j / 16) * Math.PI; svg.push([64 + 10 * Math.cos(a), 66 + 10 * Math.sin(a)]); } // round top
  for (let j = 1; j <= 12; j++) svg.push([74, 66 + (j / 12) * 34.66]);                        // right jamb down
  const curve = new THREE.CatmullRomCurve3(svg.map(([x, y]) => P(x, y)), true, "centripetal");
  return { curve, jitter: (2.5 * k) / PX };
}

// ---------- point sprites: plain soft discs, normal blending, no glow ----------
const vert = /* glsl */ `
  attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
  uniform float uPx; uniform float uFocus;
  varying vec3 vColor; varying float vAlpha; varying float vBlur;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float depth = -mv.z;
    gl_Position = projectionMatrix * mv;
    float blur = clamp(abs(depth - uFocus) / 6.0, 0.0, 0.8);    // gentle depth of field
    float near = smoothstep(0.4, 1.8, depth);
    float fog = mix(1.0, 0.4, smoothstep(10.5, 15.0, depth));
    vBlur = blur;
    vAlpha = aAlpha * near * fog / (1.0 + blur * 1.5);
    vColor = aColor;
    gl_PointSize = depth > 0.05 ? min(aSize * (1.0 + blur) * uPx / depth, 64.0) : 0.0;
  }`;
const frag = /* glsl */ `
  varying vec3 vColor; varying float vAlpha; varying float vBlur;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float edge = mix(0.5, 1.0, vBlur);
    float a = (1.0 - smoothstep(edge * 0.6, edge, r)) * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(vColor, a);
  }`;

type Field = {
  n: number;
  local: Float32Array;
  arch: Float32Array; toArch: Uint8Array; delay: Float32Array;
  col: Float32Array; size: Float32Array; alpha: Float32Array;
};

function buildField(box: Box): Field {
  const r = rng(9), mark = markShape(box);
  const people = GOALS.length * (RING_N[0] + RING_N[1] + 2) + 1;
  const n = people + DUST;
  const f: Field = {
    n, local: new Float32Array(n * 3),
    arch: new Float32Array(n * 3), toArch: new Uint8Array(n), delay: new Float32Array(n),
    col: new Float32Array(n * 3), size: new Float32Array(n), alpha: new Float32Array(n),
  };
  let i = 0;
  const put = (col: number[], size: number, alpha: number, p: THREE.Vector3) => {
    f.col.set(col, i * 3); f.size[i] = size; f.alpha[i] = alpha; f.local.set([p.x, p.y, p.z], i * 3);
    return i++;
  };
  put(C.white, 0.2, 1, new THREE.Vector3());
  GOALS.forEach((_, k) => {
    put(C.white, 0.16, 1, clusterPos[k]);
    put(C.lav, 0.1, 1, friendPos[k]);
    RING.forEach((rad, ri) => {
      for (let j = 0; j < RING_N[ri]; j++) {
        const a = (j / RING_N[ri]) * Math.PI * 2 + r() * 0.25 + ri * 0.4, c = clusterPos[k];
        put(ri ? C.soft : C.lav, ri ? 0.05 : 0.06, ri ? 0.55 : 0.75,
          new THREE.Vector3(c.x + Math.cos(a) * rad, c.y + (r() - 0.5) * 0.05, c.z + Math.sin(a) * rad));
      }
    });
  });
  for (let d = 0; d < DUST; d++) {
    const far = r() < 0.2;
    const rad = far ? 4 + r() * 6 : 0.4 + Math.pow(r(), 0.7) * 5.2;
    const arm = (d % 2) * Math.PI + rad * 0.55 + (r() - 0.5) * 1.3;
    const y = (r() - 0.5) * (far ? 5 : 0.25 + rad * 0.08);
    put(r() < 0.6 ? C.purple : C.soft, 0.03 + r() * 0.025, 0.25 + r() * 0.3,
      new THREE.Vector3(Math.cos(arm) * rad, y, Math.sin(arm) * rad));
  }
  // Who flies into the mark: every person, plus a little dust, spread evenly along its outline.
  const dustIdx = Array.from({ length: DUST }, (_, d) => people + d).sort(() => r() - 0.5).slice(0, DUST_TO_ARCH);
  const goers = [...Array.from({ length: people }, (_, p) => p), ...dustIdx];
  const v = new THREE.Vector3();
  goers.forEach((id, gi) => {
    f.toArch[id] = 1;
    mark.curve.getPointAt((gi * 0.618034) % 1, v);
    const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * mark.jitter;
    v.x += Math.cos(a) * rr; v.y += Math.sin(a) * rr;
    f.arch.set([v.x, v.y, v.z], id * 3);
    f.delay[id] = r();
  });
  return f;
}

const smooth = (x: number) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };

export function Galaxy({ step }: SlideProps) {
  const field = useMemo(() => buildField(lockupAt(LOCK.cx, LOCK.cy).mark), []);
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const lines = useRef<(THREE.Object3D & { material: THREE.Material })[]>([]);
  const rings = useRef<(THREE.Object3D & { material: THREE.Material })[]>([]);
  const labels = useRef<HTMLDivElement[]>([]);
  const st = useRef({ pull: reducedMotion() ? 1 : 0, conv: step >= 2 ? 1 : 0, t0: -1 });

  // Start pose: close on the brand-deal orbit, so the pull-back reveals the rest.
  const start = useMemo(() => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT + 0.25, -0.7, 0));
    const pos = new THREE.Vector3(0.25, 0.05, 5.6).sub(clusterPos[0].clone().applyQuaternion(q));
    return { pos, yaw: -0.7, tilt: TILT + 0.25 };
  }, []);

  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(field.n * 3), 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(field.col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(new Float32Array(field.size), 1));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(new Float32Array(field.n), 1));
    const m = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      uniforms: { uPx: { value: 800 }, uFocus: { value: 10 } } });
    return { g, m };
  }, [field]);

  const ringPts = useMemo(() => clusterPos.map(c => RING.map(rad =>
    Array.from({ length: 65 }, (_, j) => { const a = (j / 64) * Math.PI * 2; return new THREE.Vector3(c.x + Math.cos(a) * rad, c.y, c.z + Math.sin(a) * rad); }))), []);

  // Labels: plain DOM over the canvas, positioned by projecting each target every frame.
  const gl = useThree(s => s.gl);
  useEffect(() => {
    const host = gl.domElement.parentElement!;
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
    labels.current = [...GOALS, "You"].map(txt => {
      const el = document.createElement("div");
      el.textContent = txt;
      el.style.cssText = `position:absolute;left:0;top:0;font-family:var(--sans);font-weight:500;white-space:nowrap;
        opacity:0;will-change:transform,opacity;color:rgb(255 255 255 / .55)`;
      box.appendChild(el);
      return el;
    });
    host.appendChild(box);
    return () => { box.remove(); labels.current = []; };
  }, [gl]);
  useEffect(() => () => { pts.g.dispose(); pts.m.dispose(); }, [pts]);
  const labelAt = useMemo(() => [...clusterPos.map((c, k) => k === 0 ? new THREE.Vector3(c.x, c.y - 0.05, c.z + 0.58)
    : new THREE.Vector3(c.x, c.y + 0.32, c.z)), new THREE.Vector3(0.34, -0.2, 0)], []);

  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  const w = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const s = st.current, t = state.clock.elapsedTime;
    if (s.t0 < 0) s.t0 = t;
    const convTo = step >= 2 ? 1 : 0;
    if (reducedMotion()) { s.pull = 1; s.conv = convTo; }
    else { easing.damp(s, "pull", t - s.t0 > 0.2 ? 1 : 0, 0.5, dt); easing.damp(s, "conv", convTo, 0.42, dt); }
    const pull = s.pull, conv = s.conv;

    pts.m.uniforms.uPx.value = (state.size.height * state.viewport.dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(35 / 2)));

    // Camera move: pull back, then only a slow drift.
    const o = outer.current!, inn = inner.current!;
    o.position.lerpVectors(start.pos, END, pull);
    o.rotation.x = THREE.MathUtils.lerp(start.tilt, TILT, pull);
    inn.rotation.y = THREE.MathUtils.lerp(start.yaw, 0, pull) + Math.sin(t * 0.06) * 0.03 + conv * 0.25;
    o.updateMatrixWorld(true);
    m4.copy(inn.matrixWorld);
    pts.m.uniforms.uFocus.value = 10 - o.position.z;

    const galaxyA = 1 - smooth(conv * 2.2);
    const reveal = smooth((pull - 0.55) / 0.4);
    lines.current.forEach(l => { if (l) l.material.opacity = galaxyA * reveal * 0.7; });
    rings.current.forEach(l => { if (l) l.material.opacity = galaxyA * reveal * 0.12; });
    const W = state.size.width, H = state.size.height;
    const fs = `${Math.round(24 * Math.min(W / 1920, H / 1080))}px`;
    labels.current.forEach((el, k) => {
      v.copy(labelAt[k]).applyMatrix4(m4).project(state.camera);
      el.style.transform = `translate(${(v.x * 0.5 + 0.5) * W}px, ${(-v.y * 0.5 + 0.5) * H}px) translate(-50%, -50%)`;
      el.style.fontSize = fs;
      el.style.opacity = String(galaxyA * reveal);
    });

    // Points: galaxy position → the mark's shape at the lockup point, staggered; they fade as they
    // land, handing over to the flat DOM mark drawing in at the same place.
    const Pp = pts.g.attributes.position.array as Float32Array;
    const AL = pts.g.attributes.aAlpha.array as Float32Array;
    const f = field;
    for (let i = 0; i < f.n; i++) {
      const i3 = i * 3;
      v.set(f.local[i3], f.local[i3 + 1], f.local[i3 + 2]).applyMatrix4(m4);
      let mix = 0;
      if (f.toArch[i]) {
        mix = smooth((conv - f.delay[i] * 0.3) / 0.7);
        if (mix > 0) {
          w.set(f.arch[i3], f.arch[i3 + 1], f.arch[i3 + 2]);
          v.lerp(w, mix);
          v.z += Math.sin(Math.PI * mix) * 0.6;
        }
      }
      Pp[i3] = v.x; Pp[i3 + 1] = v.y; Pp[i3 + 2] = v.z;
      AL[i] = f.toArch[i] ? f.alpha[i] * (1 - smooth((mix - 0.85) / 0.15)) : f.alpha[i] * (1 - conv * 0.6);
    }
    pts.g.attributes.position.needsUpdate = true;
    pts.g.attributes.aAlpha.needsUpdate = true;
  });

  return (
    <>
      <group ref={outer}>
        <group ref={inner}>
          {paths.map((p, k) => (
            <Line key={k} ref={el => { lines.current[k] = el as never; }} points={p} color="#B5BCFF"
              lineWidth={2} transparent opacity={0} toneMapped={false} depthWrite={false} />
          ))}
          {ringPts.flatMap((rs, k) => rs.map((r, ri) => (
            <Line key={`${k}-${ri}`} ref={el => { rings.current[k * 2 + ri] = el as never; }} points={r} color="#B5BCFF"
              lineWidth={1} transparent opacity={0} toneMapped={false} depthWrite={false} />
          )))}
        </group>
      </group>
      <points geometry={pts.g} material={pts.m} frustumCulled={false} renderOrder={1} />
    </>
  );
}
