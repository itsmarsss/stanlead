import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import type { SlideDef } from "../deck/types";

// One WebGL context for the whole deck: mounting a canvas per slide stutters and can lose the
// context on a projector laptop. The active slide's Scene renders inside it; slides without one
// leave it empty (and transparent, so the slide's background shows).
//
// On a slide change the canvas fades out, swaps scenes while invisible, then fades back in, so
// 3D follows the slide DOM's cross-fade instead of popping under the outgoing slide.
const OUT_MS = 220;

export function SceneCanvas({ slide, step }: { slide: SlideDef; step: number }) {
  const [shown, setShown] = useState(slide);
  const [visible, setVisible] = useState(true);
  // The outgoing scene holds its last step while it fades, rather than snapping back to step 0.
  const held = useRef(step);
  if (shown.id === slide.id) held.current = step;
  useEffect(() => {
    if (slide.id === shown.id) return;
    if (!shown.Scene && !slide.Scene) { setShown(slide); return; }
    setVisible(false);
    const t = setTimeout(() => { setShown(slide); setVisible(true); }, OUT_MS);
    return () => clearTimeout(t);
  }, [slide, shown]);
  const { Scene } = shown;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: visible ? 1 : 0,
      transition: `opacity ${visible ? 420 : OUT_MS}ms cubic-bezier(.22,1,.36,1)` }}>
      <Canvas dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }} camera={{ position: [0, 0, 10], fov: 35 }}
        style={{ pointerEvents: "none" }}>
        <Suspense fallback={null}>{Scene && <Scene key={shown.id} step={held.current} />}</Suspense>
      </Canvas>
    </div>
  );
}
