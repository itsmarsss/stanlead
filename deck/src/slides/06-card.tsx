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
      <div className="kicker">{"What travels"}</div>
      <h2 className="h2 stub-h">{"A friend vouches. The brand books a call."}</h2>
      {Array.from({ length: 3 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "card", title: "Path Card", steps: 4, notes: "The Path Card: Found, Confirmed, Vouched, Accepted. Her friend vouches by voice; the brand books a call on her Stan page.", Slide };
export default def;
