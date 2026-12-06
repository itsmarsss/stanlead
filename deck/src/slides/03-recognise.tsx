import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";

// STUB: replaced by the slide's owner. Shows the build step so navigation can be tested.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    tl.from(".stub-h", { y: 40, opacity: 0 }).addLabel("s0");
    for (let i = 1; i < 5; i++) tl.from(`.stub-b${i}`, { y: 20, opacity: 0 }).addLabel(`s${i}`);
  });
  return (
    <div ref={root} className="slide dark">
      <div className="kicker">{"How it works"}</div>
      <h2 className="h2 stub-h">{"You don't remember your network. You recognise it."}</h2>
      {Array.from({ length: 4 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "recognise", title: "Recognise, don't recall", steps: 5, dark: true, notes: "Goal and one link in. Bridge finds who can say yes, maps the people around them, she taps who she knows, and the path lights up.", Slide };
export default def;
