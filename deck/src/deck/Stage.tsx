import { useEffect, useState, type ReactNode } from "react";

export const W = 1920, H = 1080;

// Letterboxes a 1920x1080 frame into the window. `under` (the WebGL canvas) is laid out at the
// real on-screen size, so it renders at native resolution; `children` (the slide DOM) is
// authored at 1920x1080 and scaled with a transform.
export function Stage({ under, children, background }: { under?: ReactNode; children: ReactNode; background: string }) {
  const [s, setS] = useState(1);
  useEffect(() => {
    const fit = () => setS(Math.min(innerWidth / W, innerHeight / H));
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, []);
  return (
    <div style={{ position: "fixed", inset: 0, display: "grid", placeItems: "center", background: "var(--night)" }}>
      <div style={{ position: "relative", width: W * s, height: H * s, overflow: "hidden", background,
        transition: "background .6s var(--ease)" }}>
        {under && <div style={{ position: "absolute", inset: 0 }}>{under}</div>}
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: `scale(${s})`, transformOrigin: "0 0" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
