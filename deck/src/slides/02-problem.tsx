import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";

// STUB: replaced by the slide's owner. Shows the build step so navigation can be tested.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    tl.from(".stub-h", { y: 40, opacity: 0 }).addLabel("s0");
    for (let i = 1; i < 3; i++) tl.from(`.stub-b${i}`, { y: 20, opacity: 0 }).addLabel(`s${i}`);
  });
  return (
    <div ref={root} className="slide">
      <div className="kicker">{"The problem"}</div>
      <h2 className="h2 stub-h">{"She can't reach the person who can say yes."}</h2>
      {Array.from({ length: 2 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "problem", title: "The problem", steps: 3, notes: "Cold DMs to a brand get ignored. She almost certainly knows someone who knows the partnerships lead; she just can't remember who.", Slide };
export default def;
