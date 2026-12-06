import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Line } from "@react-three/drei";
import { easing } from "maath";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";
import { CENTRE, CHOSEN, JORDAN, PEOPLE, R, STREAM, TARGETS, TILT, YOU, labelEls, ringPos } from "./data";

// Slide 3's 3D layer. Everything derives from `step` plus the time since the step was reached
// (stepping back counts as "long ago", so it lands on that step's resting state), damped every
// frame. Name labels are DOM on the slide layer; this scene moves them to their projections.
const PURPLE = new THREE.Color("#6355FF"), SOFT = new THREE.Color("#B5BCFF"), MINT = new THREE.Color("#30FFB4");
const ROW = [0.3, 2.1, 3.9];                                   // s1: the three targets side by side
// Where the two targets not chosen drift to: faint, far back, top right (index = order in TARGETS minus the chosen one).
const AWAY: [number, number, number][] = [[5.2, 2.6, -8], [7.8, 1.9, -8]];
const lerp = THREE.MathUtils.lerp;

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.22, "rgba(255,255,255,.45)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function ringGeometry(r: number) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 160; i++) { const a = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function stars(n: number) {
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    p[i * 3] = (Math.random() - 0.5) * 34;
    p[i * 3 + 1] = (Math.random() - 0.5) * 20;
    p[i * 3 + 2] = -4 - Math.random() * 18;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  return g;
}

const v3 = new THREE.Vector3();
const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Vector3();

export function Scene({ step }: SlideProps) {
  const camera = useThree(s => s.camera);
  const reduce = useMemo(reducedMotion, []);
  const halo = useMemo(haloTexture, []);
  const starGeo = useMemo(() => stars(500), []);
  const rings = useMemo(() => ({ linked: ringGeometry(R.linked), org: ringGeometry(R.org) }), []);
  const spokeGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PEOPLE.length * 6), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(PEOPLE.length * 8), 4));
    return g;
  }, []);
  useEffect(() => () => { halo.dispose(); starGeo.dispose(); rings.linked.dispose(); rings.org.dispose(); spokeGeo.dispose(); },
    [halo, starGeo, rings, spokeGeo]);

  // When we reached this step, and whether we came from a later one.
  const at = useRef({ step, t0: performance.now(), back: true });
  if (at.current.step !== step) at.current = { step, t0: performance.now(), back: step < at.current.step };

  const first = useRef(true);
  const root = useRef<THREE.Group>(null!);
  const orbit = useRef<THREE.Group>(null!);
  const starsRef = useRef<THREE.Points>(null!);
  const ringMat = useRef<{ linked: THREE.LineBasicMaterial | null; org: THREE.LineBasicMaterial | null }>({ linked: null, org: null });
  const tg = useRef<(THREE.Group | null)[]>([]);
  const pg = useRef<(THREE.Group | null)[]>([]);
  const you = useRef<THREE.Group>(null!);
  const path = useRef<ComponentRef<typeof Line>>(null!);
  const glow = useRef<ComponentRef<typeof Line>>(null!);
  const pulse = useRef<THREE.Sprite>(null!);
  const mayaLabel = useRef<THREE.Object3D>(null!);
  const hop1 = useRef<THREE.Object3D>(null!);
  const hop2 = useRef<THREE.Object3D>(null!);

  // Damped state: one number per thing that fades or flies.
  const v = useMemo(() => ({
    tgt: TARGETS.map((_, i) => ({ pos: new THREE.Vector3(ROW[i], -3.6, 0), a: 0, row: 0, s: 1 })),
    ppl: PEOPLE.map(() => ({ f: 0, a: 0, mint: 0 })),
    ring: 0, you: 0, path: 0, dim: 0, lift: 0, shrink: 1, rotY: -0.4, tilt: 0.78, maya: 0,
  }), []);

  useFrame((state, dt) => {
    dt = Math.min(dt, 0.1);
    const T = state.clock.elapsedTime;
    const { step: s, t0, back } = at.current;
    const t = back || reduce ? 99 : (performance.now() - t0) / 1000;
    const d = reduce || first.current ? 1e-4 : undefined;        // snap: reduced motion, or arriving mid-slide
    first.current = false;
    const st = (x: number) => d ?? x;

    const chosen = s >= 2 || (s === 1 && t > 1.15);        // hold the three in a row for a beat, then pick (settled by ~2.3 s)
    // Targets: rise in a row (s1), then the chosen one takes the centre and the others recede.
    TARGETS.forEach((_, i) => {
      const o = v.tgt[i], g = tg.current[i];
      const risen = s >= 2 || (s === 1 && t > 0.1 + i * 0.12);
      let goal: [number, number, number] = risen ? [ROW[i], 0.25, 0] : [ROW[i], -3.6, 0];
      let a = risen ? 1 : 0, scale = 1;
      if (chosen) {
        if (i === CHOSEN) { goal = CENTRE; scale = 1.05; } else { goal = AWAY[i < CHOSEN ? i : i - 1]; a = 0.3; scale = 0.8; }
      }
      easing.damp3(o.pos, goal, st(chosen ? 0.33 : 0.28), dt);
      easing.damp(o, "a", a, st(0.25), dt);
      easing.damp(o, "row", risen && !chosen ? 1 : 0, st(0.2), dt);
      easing.damp(o, "s", scale, st(0.4), dt);
      if (!g) return;
      g.position.copy(o.pos);
      g.position.y += Math.sin(T * 1.1 + i * 2) * 0.04 * (1 - v.ring);
      g.scale.setScalar(Math.max(o.s * (0.4 + 0.6 * o.a), 1e-3));
      g.visible = o.a > 0.01;
      setOpacity(g, o.a * (i === CHOSEN ? 1 : 1 - 0.5 * v.dim));
      place(`t:${TARGETS[i].id}`, g, o.row * o.a);
    });
    easing.damp(v, "maya", chosen ? 1 : 0, st(0.3), dt);
    place("maya", mayaLabel.current, v.maya * (s >= 2 || t > 1.4 ? 1 : 0));

    // The orbit: rings fade in, the view tilts down and pans as people stream in.
    const open = s >= 2;
    easing.damp(v, "ring", open ? 1 : 0, st(0.35), dt);
    easing.damp(v, "dim", s >= 4 ? 1 : 0, st(0.35), dt);
    easing.damp(v, "lift", s >= 4 ? 0.5 : 0, st(0.5), dt);
    easing.damp(v, "shrink", s >= 4 ? 0.9 : 1, st(0.5), dt);
    easing.damp(v, "rotY", open ? 0 : -0.4, st(0.9), dt);
    easing.damp(v, "tilt", open ? TILT : 0.78, st(0.8), dt);
    root.current.position.y = v.lift;
    orbit.current.position.set(...CENTRE);
    orbit.current.scale.setScalar(v.shrink);
    orbit.current.rotation.set(v.tilt, v.rotY, 0);   // still once settled, so names stay put to read; life comes from glows, stars and the path pulse
    const m = ringMat.current;
    if (m.linked) m.linked.opacity = v.ring * (0.55 - 0.3 * v.dim);
    if (m.org) m.org.opacity = v.ring * (0.32 - 0.18 * v.dim);

    const pos = spokeGeo.attributes.position as THREE.BufferAttribute;
    const col = spokeGeo.attributes.color as THREE.BufferAttribute;
    PEOPLE.forEach((p, i) => {
      const o = v.ppl[i], g = pg.current[i];
      const here = s >= 3 || (s === 2 && t > STREAM.delay + i * STREAM.gap);
      const isJ = p.id === JORDAN.id;
      easing.damp(o, "f", here ? 1 : 0, st(0.32), dt);
      easing.damp(o, "a", here ? (s >= 4 && !isJ ? 0.12 : 1) : 0, st(0.3), dt);
      easing.damp(o, "mint", isJ && (s >= 4 || (s === 3 && t > 0.9)) ? 1 : 0, st(0.2), dt);
      const [x1, , z1] = ringPos(p.ring, p.angle);
      const [x0, , z0] = ringPos(p.ring, p.angle + 0.6, R[p.ring] * 1.9);
      const x = lerp(x0, x1, o.f), z = lerp(z0, z1, o.f), y = lerp(1.4, 0, o.f);
      if (g) {
        g.position.set(x, y, z);
        g.visible = o.a > 0.01;
        const core = g.children[0] as THREE.Mesh, h = g.children[1] as THREE.Sprite;
        const c = (core.material as THREE.MeshBasicMaterial).color.copy(p.ring === "linked" ? SOFT : PURPLE).lerp(MINT, o.mint);
        (h.material as THREE.SpriteMaterial).color.copy(c);
        (core.material as THREE.MeshBasicMaterial).opacity = o.a;
        (h.material as THREE.SpriteMaterial).opacity = o.a * (0.55 + 0.45 * o.mint) * (isJ && s === 3 ? 0.75 + 0.25 * Math.sin(T * 6) : 1);
        h.scale.setScalar(0.55 + o.mint * 0.5);
        place(`p:${p.id}`, g, o.a);
      }
      // Spoke back to the target, fading towards it. Jordan's spoke gives way to the lit path at s4.
      const k = o.a * (p.ring === "linked" ? 0.55 : 0.32) * (isJ ? 1 - v.dim : 1);
      pos.setXYZ(i * 2, 0, 0, 0); pos.setXYZ(i * 2 + 1, x, y, z);
      const cc = p.ring === "linked" ? SOFT : PURPLE;
      col.setXYZW(i * 2, cc.r, cc.g, cc.b, k * 0.15);
      col.setXYZW(i * 2 + 1, cc.r, cc.g, cc.b, k);
    });
    pos.needsUpdate = true; col.needsUpdate = true;

    // You, off to the left.
    easing.damp(v, "you", open ? 1 : 0, st(0.3), dt);
    you.current.visible = v.you > 0.01;
    you.current.position.set(YOU[0] - (1 - v.you) * 0.8, YOU[1], YOU[2]);
    setOpacity(you.current, v.you);
    place("you", you.current, v.you);

    // s4: the path You → Jordan → Maya draws itself, then a pulse travels it.
    easing.damp(v, "path", s >= 4 ? 1 : 0, st(s >= 4 ? 0.45 : 0.15), dt);
    const jg = pg.current[JORDAN.i];
    if (jg && path.current && (v.path > 0.01 || path.current.visible)) {
      A.set(...YOU); root.current.worldToLocal(jg.getWorldPosition(B)); C.set(...CENTRE);
      const pts = arc(A, B, C);
      const segs = Math.max(1, Math.round((ARC_N - 1) * Math.min(1, v.path * 1.05)));
      writeLine(path.current, pts, segs);
      writeLine(glow.current, pts, segs);
      (path.current.material as unknown as { opacity: number }).opacity = Math.min(1, v.path * 2);
      (glow.current.material as unknown as { opacity: number }).opacity = Math.min(1, v.path * 2) * 0.22;
      path.current.visible = glow.current.visible = v.path > 0.01;
      const u = ((T * 0.45) % 1);
      const j = Math.min(pts.length / 3 - 1, Math.floor(u * (pts.length / 3)));
      pulse.current.position.set(pts[j * 3], pts[j * 3 + 1], pts[j * 3 + 2]);
      (pulse.current.material as THREE.SpriteMaterial).opacity = v.path > 0.95 ? Math.sin(u * Math.PI) : 0;
      // Name each hop, at its midpoint, once the line has drawn past it.
      hop1.current.position.fromArray(pts, 28 * 3);
      hop2.current.position.fromArray(pts, (57 + 8) * 3);
    }
    place("hop1", hop1.current, s >= 4 ? THREE.MathUtils.clamp((v.path - 0.35) * 4, 0, 1) : 0);
    place("hop2", hop2.current, s >= 4 ? THREE.MathUtils.clamp((v.path - 0.8) * 6, 0, 1) : 0);

    starsRef.current.rotation.y = T * 0.006;
    starsRef.current.rotation.x = Math.sin(T * 0.05) * 0.02;
  });

  function place(key: string, obj: THREE.Object3D | null, alpha: number) {
    const el = labelEls[key];
    if (!el || !obj) return;
    if (alpha < 0.01) { if (el.style.visibility !== "hidden") el.style.visibility = "hidden"; return; }
    obj.updateWorldMatrix(true, false);
    obj.getWorldPosition(v3);
    const depth = v3.z;
    v3.project(camera);
    const x = ((v3.x + 1) / 2) * 1920, y = ((1 - v3.y) / 2) * 1080;
    const sc = THREE.MathUtils.clamp(10 / (10 - depth), 0.78, 1.15);
    el.style.visibility = "visible";
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${sc.toFixed(3)})`;
    el.style.opacity = alpha.toFixed(3);
    el.style.zIndex = String(Math.round(500 + depth * 40));
  }

  const haloMat = (color: THREE.Color, o = 0.6) => (
    <spriteMaterial map={halo} color={color} transparent opacity={o} depthWrite={false} blending={THREE.AdditiveBlending} />
  );

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight position={[0, 3, 6]} intensity={60} color="#B5BCFF" />
      <points ref={starsRef} geometry={starGeo}>
        <pointsMaterial size={0.035} color="#B5BCFF" transparent opacity={0.5} depthWrite={false} sizeAttenuation />
      </points>
      <group ref={root}>
        {TARGETS.map((t, i) => (
          <group key={t.id} ref={el => { tg.current[i] = el; }}>
            <mesh>
              <sphereGeometry args={[0.3, 32, 32]} />
              <meshStandardMaterial color="#6355FF" emissive="#4D3DF2" emissiveIntensity={0.9} roughness={0.25} metalness={0.1} transparent />
            </mesh>
            <sprite scale={1.9}>{haloMat(PURPLE, 0.7)}</sprite>
            {i === CHOSEN && <object3D ref={mayaLabel} position={[0, 0.36, 0]} />}
          </group>
        ))}

        <group ref={orbit}>
          <lineLoop geometry={rings.linked}>
            <lineBasicMaterial ref={el => { ringMat.current.linked = el; }} color="#B5BCFF" transparent opacity={0} depthWrite={false} />
          </lineLoop>
          <lineLoop geometry={rings.org}>
            <lineBasicMaterial ref={el => { ringMat.current.org = el; }} color="#6355FF" transparent opacity={0} depthWrite={false} />
          </lineLoop>
          <lineSegments geometry={spokeGeo}>
            <lineBasicMaterial vertexColors transparent depthWrite={false} />
          </lineSegments>
          {PEOPLE.map((p, i) => (
            <group key={p.id} ref={el => { pg.current[i] = el; }} visible={false}>
              <mesh>
                <sphereGeometry args={[0.07, 12, 12]} />
                <meshBasicMaterial color={p.ring === "linked" ? SOFT : PURPLE} transparent opacity={0} />
              </mesh>
              <sprite scale={0.55}>{haloMat(SOFT, 0)}</sprite>
            </group>
          ))}
        </group>

        <group ref={you} visible={false}>
          <mesh>
            <sphereGeometry args={[0.16, 24, 24]} />
            <meshStandardMaterial color="#FFFFFF" emissive="#B5BCFF" emissiveIntensity={0.6} roughness={0.3} transparent />
          </mesh>
          <sprite scale={1.1}>{haloMat(SOFT, 0.55)}</sprite>
        </group>

        <Line ref={glow} points={ARC_INIT} frustumCulled={false} color="#30FFB4" lineWidth={14} transparent opacity={0} depthWrite={false} />
        <Line ref={path} points={ARC_INIT} frustumCulled={false} color="#30FFB4" lineWidth={4.5} transparent opacity={0} depthWrite={false} />
        <object3D ref={hop1} />
        <object3D ref={hop2} />
        <sprite ref={pulse} scale={0.5}>{haloMat(MINT, 0)}</sprite>
      </group>
    </>
  );
}

// The path has a fixed number of points; drawing it in is done by drawing fewer segments
// (instanceCount), writing positions in place, so the GPU buffers never change size.
const ARC_N = 57 + 28;
const ARC_INIT: [number, number, number][] = Array.from({ length: ARC_N }, (_, i) => [i * 0.01, 0, 0]);
function writeLine(l: ComponentRef<typeof Line>, pts: number[], segs: number) {
  const g = l.geometry as THREE.InstancedBufferGeometry;
  const buf = (g.attributes.instanceStart as THREE.InterleavedBufferAttribute).data;
  const a = buf.array as Float32Array;
  for (let i = 0; i < ARC_N - 1; i++) for (let k = 0; k < 3; k++) { a[i * 6 + k] = pts[i * 3 + k]; a[i * 6 + 3 + k] = pts[(i + 1) * 3 + k]; }
  buf.needsUpdate = true;
  g.instanceCount = segs;
}

// You → friend (a high arc) → target (a short hop), as a flat xyz array of ARC_N points.
function arc(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
  const out: number[] = [];
  const seg = (p: THREE.Vector3, q: THREE.Vector3, lift: number, n: number, skipFirst: boolean) => {
    M.addVectors(p, q).multiplyScalar(0.5); M.y += lift; M.z += 0.4;
    for (let i = skipFirst ? 1 : 0; i <= n; i++) {
      const u = i / n, w0 = (1 - u) ** 2, w1 = 2 * (1 - u) * u, w2 = u * u;
      out.push(w0 * p.x + w1 * M.x + w2 * q.x, w0 * p.y + w1 * M.y + w2 * q.y, w0 * p.z + w1 * M.z + w2 * q.z);
    }
  };
  seg(a, b, 0.4, 56, false);
  seg(b, c, 0.35, 28, true);
  return out;
}

// Fade every material under a group (targets and You).
function setOpacity(g: THREE.Object3D, a: number) {
  g.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (!m) return;
    const base = (m.userData.base ??= (m as THREE.Material & { opacity: number }).opacity || 1) as number;
    (m as THREE.Material & { opacity: number }).opacity = base * a;
  });
}
