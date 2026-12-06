import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";

// STUB: replaced by the slide's owner. Shows the build step so navigation can be tested.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    tl.from(".stub-h", { y: 40, opacity: 0 }).addLabel("s0");
    for (let i = 1; i < 4; i++) tl.from(`.stub-b${i}`, { y: 20, opacity: 0 }).addLabel(`s${i}`);
  });
  return (
    <div ref={root} className="slide">
      <div className="kicker">{"Proof, not plausibility"}</div>
      <h2 className="h2 stub-h">{"The model proposes. Code decides."}</h2>
      {Array.from({ length: 3 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "gate", title: "The honesty gate", steps: 4, notes: "Every link is quote-checked in code. 215 pages read, 9 verified, 29 rejected: about 3 of every 4 links our own model proposed were thrown out.", Slide };
export default def;
