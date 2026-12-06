import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { easing } from "maath";
import * as THREE from "three";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";
import { C, FLOOR, GY, PILE_X, R, RINGS } from "./layout";

// "The model proposes. Code decides." A stream of proposed links (two dots and a bar: person,
// person, the claimed connection) flows from the left into three check rings. Links that fail a
// check turn red, break apart and drop into the rejected heap; the rest turn purple and join the
// verified grid. Stream fates are 16 rejects to 5 passes (3.2:1), and the heap and grid hold
// exactly 29 and 9, the live numbers (content/numbers.ts), so the picture matches the counters.

const N = 21;                  // links in flight per cycle
const T = 8;                   // seconds per cycle
const V = 1.75;                // world units / second
const X0 = -6.4;               // spawn, just off the left edge
const FALL = 0.9;              // seconds from a failed check to the heap
const FADE = 0.35;
// -1 passes all three checks; 0..2 fails that check. 16 rejects : 5 passes.
const FATES = [0, 1, -1, 2, 0, 1, 0, -1, 1, 2, 0, 1, -1, 0, 2, 1, 0, -1, 1, 2, -1];
const HEAP_ROWS = [9, 8, 7, 5];                          // 29 rejected links
const HEAP = HEAP_ROWS.reduce((a, b) => a + b, 0);
const PILE = 9;                                           // 3 x 3 verified links

const rand = (i: number, k = 0) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const backOut = (v: number) => { const t = clamp01(v), s = 1.9; return 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };

const cMuted = new THREE.Color(C.muted), cPurple = new THREE.Color(C.purple), cNo = new THREE.Color(C.no);
const cSoft = new THREE.Color(C.soft), cMint = new THREE.Color(C.mint), cDeep = new THREE.Color(C.deep);

export function GateScene({ step }: SlideProps) {
  const dots = useRef<THREE.InstancedMesh>(null);
  const bars = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<(THREE.Group | null)[]>([]);
  const st = useRef({ show: 0, gate: 0, fill: 0, t: 0, flashNo: [0, 0, 0], flashOk: [0, 0, 0] });
  const tmp = useMemo(() => ({ o: new THREE.Object3D(), c: new THREE.Color() }), []);

  // Static layouts: the rejected heap (one red dot per rejected link, 29) and the verified grid (9).
  const heap = useMemo(() => {
    const out: { x: number; y: number; z: number }[] = [];
    HEAP_ROWS.forEach((n, row) => {
      for (let j = 0; j < n; j++) {
        const i = out.length;
        out.push({ x: (j - (n - 1) / 2) * 0.3 + (rand(i, 1) - 0.5) * 0.04, y: FLOOR + 0.1 + row * 0.15,
          z: (rand(i, 3) - 0.5) * 0.1 });
      }
    });
    return out;
  }, []);
  const pile = useMemo(() => Array.from({ length: PILE }, (_, i) => ({
    x: PILE_X + ((i % 3) - 1) * 0.5, y: GY + (1 - Math.floor(i / 3)) * 0.3, z: 0,
  })), []);
  const ringAt = useMemo(() => FATES.map(f => (f < 0 ? -1 : f)), []);
  const jitter = useMemo(() => FATES.map((_, i) => ({ y: (rand(i, 6) - 0.5) * 0.75, z: (rand(i, 7) - 0.5) * 0.6, r: (rand(i, 8) - 0.5) * 0.7,
    land: (rand(i, 9) - 0.5) * 2.4 })), []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const s = st.current;
    const snap = reducedMotion();
    const gateTarget = step >= 1 ? 1 : 0;
    if (snap) { s.show = 1; s.gate = gateTarget; s.fill = gateTarget; }
    else {
      easing.damp(s, "show", 1, 0.3, dt);
      easing.damp(s, "gate", gateTarget, 0.25, dt);
      s.fill = gateTarget ? Math.min(1, s.fill + dt / 1.5) : Math.max(0, s.fill - dt / 0.35);
    }
    s.t += dt;
    const t = s.t, g = s.gate;
    const { o, c } = tmp;
    const D = dots.current!, B = bars.current!;
    for (let k = 0; k < 3; k++) { s.flashNo[k] = Math.max(0, s.flashNo[k] - dt * 3); s.flashOk[k] = Math.max(0, s.flashOk[k] - dt * 3.5); }

    let di = 0, bi = 0;
    const putLink = (x: number, y: number, z: number, rot: number, sep: number, scale: number, bar: number, col: THREE.Color) => {
      const dx = Math.cos(rot) * sep, dy = Math.sin(rot) * sep;
      for (const sgn of [-1, 1]) {
        o.position.set(x + sgn * dx, y + sgn * dy, z); o.rotation.set(0, 0, 0); o.scale.setScalar(scale);
        o.updateMatrix(); D.setMatrixAt(di, o.matrix); D.setColorAt(di, col); di++;
      }
      o.position.set(x, y, z); o.rotation.set(0, 0, rot); o.scale.set(sep * 2 * bar * Math.min(1, scale * 3), scale, scale);
      o.updateMatrix(); B.setMatrixAt(bi, o.matrix); B.setColorAt(bi, col); bi++;
    };

    // In-flight links.
    for (let i = 0; i < N; i++) {
      const tau = (t + (i * T) / N) % T;
      const fate = ringAt[i], j = jitter[i];
      let x = X0 + V * tau, y = GY, z = j.z, rot = j.r, sep = 0.13, bar = 1, sc = 1;
      c.copy(cMuted);
      const funnel = clamp01((RINGS[0] - 0.3 - x) / 3.2);
      const fail = fate >= 0 ? (RINGS[fate] - X0) / V : Infinity;
      if (tau < fail) {
        y = GY + j.y * funnel + 0.03 * Math.sin(t * 2.2 + i);
        z = j.z * funnel; rot = j.r * funnel;
        const passed = RINGS.filter(rx => x > rx).length;
        c.lerpColors(cMuted, cPurple, passed / 3);
        if (passed === 3) c.copy(cDeep);
        // Flash each ring as a link clears it.
        if (g > 0.5) RINGS.forEach((rx, k) => { const tk = (rx - X0) / V; if (tk <= tau && tk > tau - dt) s.flashOk[k] = 1; });
        // Passing links fly into the verified grid and fade into it.
        const end = (PILE_X - 0.9 - X0) / V;
        if (fate < 0 && tau > end) {
          const u = (tau - end) / FADE;
          x = PILE_X - 0.9 + u * 0.7; sc = 1 - smooth(u);
        }
        if (fate < 0 && tau > end + FADE) sc = 0;
      } else {
        // Failed: flash red, break the bar, bounce back and drop into the heap.
        const d = tau - fail, rx = RINGS[fate];
        if (g > 0.5 && d < dt) s.flashNo[fate] = 1;
        const u = clamp01(d / FALL);
        const landX = j.land, landY = FLOOR + 0.35;
        x = rx + (landX - rx) * u - 0.35 * Math.sin(Math.PI * u);
        y = GY + (landY - GY) * u * u + 0.55 * u * (1 - u);
        z = 0; rot = (j.r + d * 3);
        sep = 0.13 + 0.09 * smooth(d / 0.3);
        bar = 1 - smooth(d / 0.18);
        c.copy(cNo);
        if (d > FALL) sc = 1 - smooth((d - FALL) / FADE);
      }
      // Before the gate exists (step 0) the stream fades out as it reaches the middle.
      const beforeGate = clamp01((-2.0 - x) / 0.7);
      sc *= beforeGate + (1 - beforeGate) * g;
      sc *= smooth((x - X0) / 0.6);
      if (snap) sc = 0;
      putLink(x, y, z, rot, sep, Math.max(0, sc), bar, c);
    }

    // Rejected heap: 29 dots, bottom row first.
    const fh = s.fill * HEAP;
    heap.forEach((h, k) => {
      o.position.set(h.x, h.y + 0.012 * Math.sin(t * 1.3 + k * 0.7), h.z); o.rotation.set(0, 0, 0);
      o.scale.setScalar(1.45 * Math.max(0, backOut((fh - k) * 0.8)));
      o.updateMatrix(); D.setMatrixAt(di, o.matrix); D.setColorAt(di, cNo); di++;
    });
    // Verified grid: 9 links, arriving more slowly (they are the rare ones).
    const fp = smooth((s.fill - 0.15) / 0.85) * PILE;
    pile.forEach((p, k) => putLink(p.x, p.y + 0.02 * Math.sin(t * 1.6 + k), p.z, 0, 0.15, backOut((fp - k) * 0.9) * 1.15, 1, cPurple));

    D.count = di; B.count = bi;
    D.instanceMatrix.needsUpdate = true; B.instanceMatrix.needsUpdate = true;
    if (D.instanceColor) D.instanceColor.needsUpdate = true;
    if (B.instanceColor) B.instanceColor.needsUpdate = true;

    // Rings: staggered spring in, red flash on a reject, mint on a pass, a scan line sweeping.
    rings.current.forEach((grp, k) => {
      if (!grp) return;
      const a = backOut(s.show * 1.5 - k * 0.22) * (0.9 + 0.1 * g);
      const fl = Math.max(s.flashNo[k], s.flashOk[k] * 0.6);
      grp.scale.setScalar(Math.max(0.0001, a * (1 + 0.07 * fl)));
      const [torus, disc, scan] = grp.children as THREE.Mesh[];
      const tm = torus.material as THREE.MeshStandardMaterial;
      tm.color.copy(cSoft).lerp(cPurple, g).lerp(cNo, s.flashNo[k]);
      tm.emissive.copy(cNo).multiplyScalar(s.flashNo[k] * 0.6);
      const dm = disc.material as THREE.MeshBasicMaterial;
      dm.color.copy(cPurple).lerp(cMint, s.flashOk[k] * 0.7).lerp(cNo, s.flashNo[k]);
      dm.opacity = (0.07 + 0.2 * fl) * g;
      (scan.material as THREE.MeshBasicMaterial).opacity = 0.55 * g;
      const sy = Math.sin(t * 1.7 + k * 1.3) * R * 0.85;
      scan.position.y = sy;
      scan.scale.x = 2 * Math.sqrt(Math.max(0, R * R - sy * sy));
    });
  });

  return (
    <group>
      <ambientLight intensity={1.4} />
      <directionalLight position={[3, 5, 8]} intensity={1.6} />
      <instancedMesh ref={dots} args={[undefined, undefined, N * 2 + HEAP + PILE * 2]} frustumCulled={false}>
        <sphereGeometry args={[0.055, 16, 12]} />
        <meshStandardMaterial roughness={0.35} metalness={0.05} />
      </instancedMesh>
      <instancedMesh ref={bars} args={[undefined, undefined, N + PILE]} frustumCulled={false}>
        <boxGeometry args={[1, 0.026, 0.026]} />
        <meshStandardMaterial roughness={0.4} />
      </instancedMesh>
      {RINGS.map((x, k) => (
        <group key={k} position={[x, GY, 0]} rotation={[0, 0.95, 0]} ref={el => { rings.current[k] = el; }} scale={0.0001}>
          <mesh>
            <torusGeometry args={[R, 0.03, 20, 120]} />
            <meshStandardMaterial color={C.purple} roughness={0.3} metalness={0.15} />
          </mesh>
          <mesh>
            <circleGeometry args={[R, 64]} />
            <meshBasicMaterial color={C.lavender} transparent opacity={0.5} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 0, 0.002]}>
            <boxGeometry args={[1, 0.012, 0.004]} />
            <meshBasicMaterial color={C.purple} transparent opacity={0.55} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
