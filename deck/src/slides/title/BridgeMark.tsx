import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { easing } from "maath";
import * as THREE from "three";
import type { SlideProps } from "../../deck/types";
import { reducedMotion } from "../../deck/timeline";

// The StanLead mark (app/icon.svg) rebuilt in 3D: the arch `M14 42c4-13 10-19 18-19s14 6 18 19`
// as a glossy gradient tube between three nodes: you (left), the friend (apex), the person who
// can say yes (right). On arrival the arch draws itself left to right, the nodes spring in as
// the tip passes them, then a mint pulse runs you → friend → target. Step 1 eases the mark into
// the lockup beside the wordmark and the pulse keeps looping.

const ARCH_W = 3.4;                       // world units, svg x 14..50
const K = ARCH_W / 36;
const P = (x: number, y: number) => new THREE.Vector3((x - 32) * K, (33.5 - y) * K, 0);
const TUBE_R = 0.17, SEGS = 220, RADIAL = 28;

// Mark placement per step: [x, y], scale. Tuned against the DOM lockup in 01-title.tsx.
const POSE = [
  { pos: new THREE.Vector3(0, 0.95, 0), s: 1 },
  { pos: new THREE.Vector3(-2.05, 1.0, 0), s: 0.56 },
];

const C = { blue: "#3E68FF", purple: "#6355FF", violet: "#6D55FF", deep: "#4D3DF2", mint: "#30FFB4", navy: "#131F60" };

function radialTexture(stops: [number, string][]) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const pulseVert = /* glsl */ `
  varying float vU; varying vec3 vN; varying vec3 vView;
  void main() {
    vU = uv.x;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal); vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const pulseFrag = /* glsl */ `
  uniform float uHead; uniform float uLen; uniform float uAmp; uniform vec3 uColor;
  varying float vU; varying vec3 vN; varying vec3 vView;
  void main() {
    float tail = smoothstep(uHead - uLen, uHead, vU) * (1.0 - smoothstep(uHead, uHead + 0.015, vU));
    float rim = 0.55 + 0.45 * pow(1.0 - abs(dot(vN, vView)), 1.5);
    float a = tail * uAmp * rim;
    if (a < 0.003) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), tail * tail * 0.35), a);
  }`;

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
    // Stan badge gradient along the arch, blue at "you" to violet at the target.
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
  const pulseGeo = useMemo(() => new THREE.TubeGeometry(curve, SEGS, TUBE_R * 1.22, RADIAL, false), [curve]);
  const pulseMat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: pulseVert, fragmentShader: pulseFrag, transparent: true, depthWrite: false,
    uniforms: { uHead: { value: -1 }, uLen: { value: 0.22 }, uAmp: { value: 0 }, uColor: { value: new THREE.Color(C.mint) } },
  }), []);
  const halo = useMemo(() => radialTexture([[0, "rgba(99,85,255,0.16)"], [0.45, "rgba(99,85,255,0.06)"], [1, "rgba(99,85,255,0)"]]), []);
  const mintHalo = useMemo(() => radialTexture([[0, "rgba(48,255,180,0.75)"], [0.4, "rgba(48,255,180,0.22)"], [1, "rgba(48,255,180,0)"]]), []);
  const shadow = useMemo(() => radialTexture([[0, "rgba(19,31,96,0.14)"], [0.6, "rgba(19,31,96,0.04)"], [1, "rgba(19,31,96,0)"]]), []);

  const nodes = useMemo(() => [
    { u: 0, at: P(14, 43), r: 0.3, mint: false },
    { u: 0.5, at: curve.getPointAt(0.5), r: 0.25, mint: true },
    { u: 1, at: P(50, 43), r: 0.3, mint: false },
  ], [curve]);

  const group = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const tip = useRef<THREE.Mesh>(null);
  const nodeRefs = useRef<(THREE.Group | null)[]>([]);
  const flash = useRef<(THREE.Sprite | null)[]>([]);
  const st = useRef({ t: 0, draw: rm ? 1 : 0, springs: nodes.map(() => ({ x: rm ? 1 : 0, v: 0 })), pulseT0: -1, flare: [0, 0, 0] });

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    const s = st.current;
    s.t += Math.min(dtRaw, 0.1);   // real time, so the intro keeps pace on a slow GPU
    const pose = POSE[Math.min(step, POSE.length - 1)];
    const g = group.current!, sp = spin.current!;
    if (rm) { g.position.copy(pose.pos); g.scale.setScalar(pose.s); }
    else {
      easing.damp3(g.position, pose.pos, 0.32, dt);
      easing.damp(g.scale, "x", pose.s, 0.32, dt);
      g.scale.y = g.scale.z = g.scale.x;
    }
    // Idle: a slow float and a gentle turn, enough to catch the light.
    g.position.y += Math.sin(s.t * 0.9) * 0.0009;
    sp.rotation.y = Math.sin(s.t * 0.45) * 0.32;
    sp.rotation.x = -0.12 + Math.sin(s.t * 0.33) * 0.06;

    // Draw on: 0.25 s settle, then 1.05 s with an ease-in-out.
    if (!rm) {
      const k = THREE.MathUtils.clamp((s.t - 0.25) / 1.05, 0, 1);
      s.draw = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    }
    const segs = Math.round(s.draw * SEGS);
    tube.setDrawRange(0, segs * RADIAL * 6);
    const tp = tip.current!;
    tp.visible = s.draw > 0.001 && s.draw < 0.999;
    if (tp.visible) tp.position.copy(curve.getPointAt(segs / SEGS));

    // Nodes spring in as the tip passes them (under-damped: a little overshoot).
    nodes.forEach((n, i) => {
      const sp2 = s.springs[i];
      const target = s.draw >= n.u - 0.02 ? 1 : 0;
      if (rm) sp2.x = target;
      else {
        // fixed sub-steps keep the spring stable when a frame is slow
        for (let n2 = Math.ceil(dt / (1 / 120)), h = dt / n2; n2 > 0; n2--) {
          sp2.v += ((target - sp2.x) * 260 - sp2.v * 15) * h; sp2.x += sp2.v * h;
        }
      }
      const ref = nodeRefs.current[i];
      if (ref) {
        const breathe = 1 + Math.sin(s.t * 1.6 + i * 1.3) * 0.025;
        const f = s.flare[i];
        ref.scale.setScalar(Math.max(sp2.x, 0) * breathe * (1 + f * 0.22));
      }
      s.flare[i] = Math.max(0, s.flare[i] - dt * 2.4);
      const fl = flash.current[i];
      if (fl) { const m = fl.material as THREE.SpriteMaterial; m.opacity = s.flare[i] * 0.9; fl.scale.setScalar(1.0 + s.flare[i] * 1.2); }
    });

    // Mint pulse: once after the draw on step 0, looping gently from step 1.
    if (s.draw >= 1 && s.pulseT0 < 0) s.pulseT0 = s.t + 0.15;
    const DUR = 1.5, PERIOD = 3.2;
    let head = -1;
    if (s.pulseT0 >= 0 && s.t > s.pulseT0) {
      const el = s.t - s.pulseT0;
      if (step >= 1) head = ((el % PERIOD) / DUR) * 1.25;
      else if (el < DUR) head = (el / DUR) * 1.25;
    }
    const prevHead = pulseMat.uniforms.uHead.value as number;
    // Light up each node as the pulse reaches it.
    nodes.forEach((n, i) => { if (prevHead < n.u && head >= n.u && head < 1.3) s.flare[i] = 1; });
    pulseMat.uniforms.uHead.value = head;
    const amp = head < 0 || head > 1.24 ? 0 : 1;
    pulseMat.uniforms.uAmp.value = amp;
  });

  return (
    <>
      <ambientLight intensity={0.55} />
      <directionalLight position={[3, 5, 6]} intensity={1.6} />
      <directionalLight position={[-5, -2, 3]} intensity={0.5} color={C.blue} />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={3} position={[0, 4, 4]} scale={[10, 2, 1]} />
        <Lightformer form="rect" intensity={1.4} position={[-5, 0, 3]} scale={[2, 6, 1]} color="#B5BCFF" />
        <Lightformer form="rect" intensity={1.2} position={[5, 1, 2]} scale={[2, 6, 1]} color="#EBEDFF" />
        <Lightformer form="ring" intensity={2} position={[0, 0, 6]} scale={3} />
      </Environment>
      <group ref={group} position={POSE[0].pos}>
        <sprite position={[0, -0.05, -1]} scale={[6.4, 4.6, 1]}><spriteMaterial map={halo} depthWrite={false} /></sprite>
        <sprite position={[0, -1.32, -0.4]} scale={[4.6, 0.7, 1]}><spriteMaterial map={shadow} depthWrite={false} /></sprite>
        <group ref={spin}>
          <mesh geometry={tube}>
            <meshPhysicalMaterial vertexColors roughness={0.18} metalness={0.15} clearcoat={1} clearcoatRoughness={0.06}
              envMapIntensity={1.2} />
          </mesh>
          <mesh geometry={pulseGeo} material={pulseMat} renderOrder={2} />
          <mesh ref={tip}>
            <sphereGeometry args={[TUBE_R, 24, 16]} />
            <meshPhysicalMaterial color={C.violet} roughness={0.2} clearcoat={1} emissive={C.mint} emissiveIntensity={0.25} />
          </mesh>
          {nodes.map((n, i) => (
            <group key={i} position={n.at} ref={el => { nodeRefs.current[i] = el; }} scale={0}>
              <mesh>
                <sphereGeometry args={[n.r, 48, 32]} />
                {n.mint
                  ? <meshPhysicalMaterial color={C.mint} emissive={C.mint} emissiveIntensity={0.35} roughness={0.12} clearcoat={1} />
                  : <meshPhysicalMaterial color="#FFFFFF" roughness={0.1} clearcoat={1} clearcoatRoughness={0.04} sheen={1}
                      sheenColor="#B5BCFF" envMapIntensity={1.4} />}
              </mesh>
              {/* a thin purple ring so the white nodes hold their edge on paper */}
              {!n.mint && (
                <mesh>
                  <torusGeometry args={[n.r * 1.08, 0.03, 12, 64]} />
                  <meshPhysicalMaterial color={C.deep} roughness={0.25} clearcoat={1} />
                </mesh>
              )}
              <sprite scale={n.mint ? 1.5 : 1.2} position={[0, 0, -0.05]}>
                <spriteMaterial map={n.mint ? mintHalo : halo} depthWrite={false} opacity={n.mint ? 0.9 : 0.7} />
              </sprite>
              <sprite ref={el => { flash.current[i] = el; }} position={[0, 0, 0.02]}>
                <spriteMaterial map={mintHalo} depthWrite={false} transparent opacity={0} />
              </sprite>
            </group>
          ))}
        </group>
      </group>
    </>
  );
}
