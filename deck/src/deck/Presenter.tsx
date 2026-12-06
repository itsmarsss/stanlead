import { useEffect, useRef, useState } from "react";
import { slides } from "../slides";
import { useDeck } from "./useDeck";
import { W, H } from "./Stage";
import { useTightPunctuation } from "./typo";

// Speaker window (P from the deck, or ?present): this slide and the next at thumbnail size, the
// notes, the build step and a clock. It drives the audience window over the BroadcastChannel.
// Thumbnails skip the 3D scene so the presenter laptop only runs one WebGL context.
export function Presenter() {
  const { pos, next, prev } = useDeck(slides);
  const def = slides[pos.slide];
  const after = pos.step < def.steps - 1 ? { i: pos.slide, step: pos.step + 1 } : { i: pos.slide + 1, step: 0 };
  const [t0] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, []);
  const secs = Math.floor((now - t0) / 1000);
  const root = useRef<HTMLDivElement>(null);
  useTightPunctuation(root);
  return (
    <div ref={root} style={{ height: "100%", background: "#0B0720", color: "#fff", display: "grid", gridTemplateColumns: "1.6fr 1fr",
      gap: 24, padding: 24, fontFamily: "var(--sans)" }}>
      <div style={{ display: "grid", gridTemplateRows: "auto 1fr", gap: 16 }}>
        <Thumb i={pos.slide} step={pos.step} scale={0.38} />
        <div style={{ fontSize: 22, lineHeight: 1.5, overflow: "auto", whiteSpace: "pre-wrap", color: "#E6E4FF" }}>{def.notes}</div>
      </div>
      <div style={{ display: "grid", gridTemplateRows: "auto auto 1fr auto", gap: 16 }}>
        <div className="mono" style={{ fontSize: 56, fontWeight: 600 }}>{String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")}</div>
        <div className="mono" style={{ color: "#B5BCFF" }}>
          Slide {pos.slide + 1}/{slides.length} · {def.title} · step {pos.step + 1}/{def.steps}
        </div>
        {after.i < slides.length ? <div><div style={{ color: "#808EB6", marginBottom: 8 }}>Next</div><Thumb i={after.i} step={after.step} scale={0.22} /></div> : <div />}
        <div style={{ display: "flex", gap: 12 }}>
          <button onClick={prev} style={btn}>← Back</button><button onClick={next} style={{ ...btn, background: "#6355FF" }}>Next →</button>
        </div>
      </div>
    </div>
  );
}

const btn: React.CSSProperties = { flex: 1, padding: "18px 0", fontSize: 22, fontWeight: 700, border: 0, borderRadius: 14,
  background: "#24204A", color: "#fff", cursor: "pointer" };

function Thumb({ i, step, scale }: { i: number; step: number; scale: number }) {
  const def = slides[i];
  const { Slide } = def;
  return (
    <div style={{ width: W * scale, height: H * scale, overflow: "hidden", borderRadius: 12, position: "relative",
      background: def.dark ? "var(--night)" : "var(--paper)", outline: "1px solid #2E2A55" }}>
      <div className={`slide${def.dark ? " dark" : ""}`} style={{ width: W, height: H, padding: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }}>
        <Slide step={step} />
      </div>
    </div>
  );
}
