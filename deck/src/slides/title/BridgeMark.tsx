import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { easing } from "maath";
import * as THREE from "three";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";

// The StanLead mark (app/icon.svg) rebuilt in 3D: the arch `M14 42c4-13 10-19 18-19s14 6 18 19`
// as a matte tube between three nodes: you (left), the friend (apex, purple-soft), the person
// who can say yes (right). On arrival the arch draws itself left to right and each node settles
// in as the tip passes it (critically damped, no overshoot). Step 1 moves the mark into the
// lockup beside the wordmark: 1.0 s power2.inOut, matching the DOM move in 01-title.tsx.
// The only idle motion is a slow sway of the mark, read as a camera drift.

const ARCH_W = 3.4;                       // world units, svg x 14..50
const K = ARCH_W / 36;
const P = (x: number, y: number) => new THREE.Vector3((x - 32) * K, (33.5 - y) * K, 0);
const TUBE_R = 0.17, SEGS = 220, RADIAL = 28;

// Mark placement per step: [x, y], scale. Tuned against the DOM lockup in 01-title.tsx.
const POSE = [
  { pos: new THREE.Vector3(0, 0.95, 0), s: 1 },
  { pos: new THREE.Vector3(-2.29, 1.0, 0), s: 0.5 },
];
const MOVE_S = 0.85, BACK_S = 0.45;        // forward = the lockup move (leads the wordmark by a beat so they never cross); back = the deck's rewind

const C = { blue: "#3E68FF", purple: "#6355FF", violet: "#6D55FF", deep: "#4D3DF2", soft: "#B5BCFF", navy: "#131F60" };

function shadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(19,31,96,0.12)");
  grad.addColorStop(0.6, "rgba(19,31,96,0.035)");
  grad.addColorStop(1, "rgba(19,31,96,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const inOut2 = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

export function BridgeMarkScene({ step }: SlideProps) {
  const rm = useMemo(() => reducedMotion(), []);
  const curve = useMemo(() => {
    const path = new THREE.CurvePath<THREE.Vector3>();
    path.add(new THREE.CubicBezierCurve3(P(14, 42), P(18, 29), P(24, 23), P(32, 23)));
    path.add(new THREE.CubicBezierCurve3(P(32, 23), P(40, 23), P(46, 29), P(50, 42)));
    return path;
  }, []);

  const tube = useMemo(() => {
    const g = new THREE.TubeGeometry(curve, SEGS, TUBE_R, RADIAL, false);
    // Stan's blue → purple along the arch, from "you" to the target.
    const uv = g.getAttribute("uv"), col = new Float32Array(uv.count * 3);
    const a = new THREE.Color(C.blue), b = new THREE.Color(C.violet), m = new THREE.Color(C.purple), t = new THREE.Color();
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      if (u < 0.5) t.lerpColors(a, m, u * 2); else t.lerpColors(m, b, (u - 0.5) * 2);
      t.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setDrawRange(0, 0);
    return g;
  }, [curve]);
  const shadow = useMemo(shadowTexture, []);

  const nodes = useMemo(() => [
    { u: 0, at: P(14, 43), r: 0.3, friend: false },
    { u: 0.5, at: curve.getPointAt(0.5), r: 0.25, friend: true },
    { u: 1, at: P(50, 43), r: 0.3, friend: false },
  ], [curve]);

  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const tip = useRef<THREE.Mesh>(null);
  const nodeRefs = useRef<(THREE.Group | null)[]>([]);
  const st = useRef({
    t: 0, draw: rm ? 1 : 0, pop: nodes.map(() => ({ x: rm ? 1 : 0 })),
    move: { step: -1, t0: 0, dur: MOVE_S, fromPos: POSE[0].pos.clone(), fromS: POSE[0].s },
  });

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const s = st.current;
    s.t += dt;                               // real time (capped), so the intro keeps pace on a slow GPU
    const g = group.current!, sp = spin.current!;

    // Lockup move: a timed power2.inOut from wherever the mark is to this step's pose.
    const target = POSE[Math.min(step, POSE.length - 1)];
    const mv = s.move;
    if (mv.step !== step) {
      mv.dur = mv.step >= 0 && step < mv.step ? BACK_S : MOVE_S;
      mv.step = step; mv.t0 = s.t;
      mv.fromPos.copy(g.position); mv.fromS = g.scale.x;
    }
    const k = rm ? 1 : inOut2(THREE.MathUtils.clamp((s.t - mv.t0) / mv.dur, 0, 1));
    g.position.lerpVectors(mv.fromPos, target.pos, k);
    g.scale.setScalar(THREE.MathUtils.lerp(mv.fromS, target.s, k));

    // Drift: a slow, small sway so the light moves across the tube.
    sp.rotation.y = rm ? 0 : Math.sin(s.t * 0.3) * 0.18;
    sp.rotation.x = -0.1;

    // Draw on: 0.2 s settle, then 1.1 s with an ease-in-out.
    if (!rm) {
      const d = THREE.MathUtils.clamp((s.t - 0.2) / 1.1, 0, 1);
      s.draw = d < 0.5 ? 4 * d * d * d : 1 - Math.pow(-2 * d + 2, 3) / 2;
    }
    const segs = Math.round(s.draw * SEGS);
    tube.setDrawRange(0, segs * RADIAL * 6);
    const tp = tip.current!;
    tp.visible = s.draw > 0.001 && s.draw < 0.999;
    if (tp.visible) tp.position.copy(curve.getPointAt(segs / SEGS));

    // Nodes settle in as the tip passes them: exponential damping, never past 1.
    nodes.forEach((n, i) => {
      const p = s.pop[i];
      const want = s.draw >= n.u - 0.02 ? 1 : 0;
      if (rm) p.x = want; else easing.damp(p, "x", want, 0.12, dt);
      nodeRefs.current[i]?.scale.setScalar(Math.max(p.x, 0.0001));
    });
  });

  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 5, 6]} intensity={1.3} />
      <directionalLight position={[-5, -2, 3]} intensity={0.35} color={C.blue} />
      <Environment resolution={64} frames={1}>
        <Lightformer form="rect" intensity={1.6} position={[0, 4, 4]} scale={[10, 3, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[-5, 0, 3]} scale={[3, 6, 1]} color="#EBEDFF" />
        <Lightformer form="rect" intensity={0.8} position={[5, 1, 2]} scale={[3, 6, 1]} color="#EBEDFF" />
      </Environment>
      <group ref={group} position={POSE[0].pos}>
        <sprite position={[0, -1.32, -0.4]} scale={[4.6, 0.7, 1]}><spriteMaterial map={shadow} depthWrite={false} /></sprite>
        <group ref={spin}>
          <mesh geometry={tube}>
            <meshStandardMaterial vertexColors roughness={0.55} metalness={0} envMapIntensity={0.7} />
          </mesh>
          <mesh ref={tip}>
            <sphereGeometry args={[TUBE_R, 24, 16]} />
            <meshStandardMaterial color={C.purple} roughness={0.55} envMapIntensity={0.7} />
          </mesh>
          {nodes.map((n, i) => (
            <group key={i} position={n.at} ref={el => { nodeRefs.current[i] = el; }} scale={0.0001}>
              <mesh>
                <sphereGeometry args={[n.r, 48, 32]} />
                {n.friend
                  ? <meshStandardMaterial color={C.soft} roughness={0.5} envMapIntensity={0.8} />
                  : <meshStandardMaterial color="#FFFFFF" roughness={0.45} envMapIntensity={0.9} />}
              </mesh>
              {/* a thin purple rim so the white nodes hold their edge on the light canvas */}
              {!n.friend && (
                <mesh>
                  <torusGeometry args={[n.r * 1.06, 0.028, 12, 64]} />
                  <meshStandardMaterial color={C.deep} roughness={0.5} />
                </mesh>
              )}
            </group>
          ))}
        </group>
      </group>
    </>
  );
}
