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
      <div className="kicker">{"Any goal"}</div>
      <h2 className="h2 stub-h">{"A source for every link. Someone who knows you, vouching."}</h2>
      {Array.from({ length: 1 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "close", title: "Close", steps: 2, dark: true, notes: "Same engine for an agency, an investor, a podcast, a mentor. Next: creator APIs with consent, never a login agent.", Slide };
export default def;
