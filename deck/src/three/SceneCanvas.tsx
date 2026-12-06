import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import type { SlideDef } from "../deck/types";

// One WebGL context for the whole deck: mounting a canvas per slide stutters and can lose the
// context on a projector laptop. The active slide's Scene renders inside it; slides without one
// leave it empty (and transparent, so the slide's background shows).
export function SceneCanvas({ slide, step }: { slide: SlideDef; step: number }) {
  const { Scene } = slide;
  return (
    <Canvas dpr={[1, 1.75]} gl={{ antialias: true, alpha: true }} camera={{ position: [0, 0, 10], fov: 35 }}
      style={{ pointerEvents: "none" }}>
      <Suspense fallback={null}>{Scene && <Scene key={slide.id} step={step} />}</Suspense>
    </Canvas>
  );
}
