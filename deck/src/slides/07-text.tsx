import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";

// STUB: replaced by the slide's owner. Shows the build step so navigation can be tested.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    tl.from(".stub-h", { y: 40, opacity: 0 }).addLabel("s0");
    for (let i = 1; i < 2; i++) tl.from(`.stub-b${i}`, { y: 20, opacity: 0 }).addLabel(`s${i}`);
  });
  return (
    <div ref={root} className="slide dark">
      <div className="kicker">{"The judge participates"}</div>
      <h2 className="h2 stub-h">{"No app. Just text it."}</h2>
      {Array.from({ length: 1 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "text", title: "Text Bridge", steps: 2, dark: true, notes: "Hand a judge the phone. 43.3 seconds from first text to Path Card link (sim, warm cache).", Slide };
export default def;
