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
    <div ref={root} className="slide">
      <div className="kicker">{"HackAI 3.0 · Toronto"}</div>
      <h2 className="h2 stub-h">{"Bridge"}</h2>
      {Array.from({ length: 1 }, (_, i) => <p key={i} className={`lead stub-b${i + 1}`}>Build step {i + 1}</p>)}
    </div>
  );
}

const def: SlideDef = { id: "title", title: "Title", steps: 2, notes: "Bridge gets a creator their first brand deal through people they already know.", Slide };
export default def;
