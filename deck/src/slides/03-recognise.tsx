import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { clipWipe, lineRise, rise } from "../deck/motion";
import { Scene } from "./recognise/Scene";
import { JORDAN, MAYA, OFFERS, PEOPLE, TALK, TARGETS, creator, labelEls } from "./recognise/data";
import "./recognise/recognise.css";

// Slide 3, the centrepiece: the brief's three parts as a calm numbered list on the left, the
// orbit in 3D on the right, and at most one card. s0 headline + goal · s1 pick who to reach
// (3 targets, Maya chosen) · s2 who can introduce you (the orbit fills) · s3 she recognises
// Jordan · s4 the path lights and Jordan's name travels into the talking-point card's route.
const FIRST = (n: string) => n.split(" ")[0];
// The brief's three parts. Titles only: the presenter carries the explanation (see notes).
const ITEMS = ["Pick who you want to reach", "See who can introduce you", "Get things to talk about"];

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const el = root.current!;
    // Frame coordinates (1920x1080) of an element's top-left, whatever the stage scale.
    const at = (sel: string) => {
      const R = el.getBoundingClientRect(), r = el.querySelector(sel)!.getBoundingClientRect(), k = R.width / 1920;
      return { x: (r.left - R.left) / k, y: (r.top - R.top) / k };
    };
    const activate = (i: number, t: gsap.Position) => {
      tl.to(`.rc-item${i}`, { opacity: 1, duration: 0.6, ease: "out" }, t);
      if (i > 1) tl.to(`.rc-item${i - 1}`, { opacity: 0.5, duration: 0.6, ease: "out" }, t);
    };

    // s0: the claim, the goal, what StanLead read from her store. The list waits, dim.
    lineRise(tl, ".rc-h", 0);
    rise(tl, [".rc-goal", ".rc-read"], 0.2, { stagger: 0.06 });
    rise(tl, ".rc-item", 0.2, { stagger: 0.06 });
    tl.addLabel("s0");

    // s1: pick who you want to reach. The goal has done its job and steps aside.
    tl.addLabel("a1");
    tl.to([".rc-goal", ".rc-read"], { opacity: 0, y: -8, duration: 0.45, ease: "power2.in" }, "a1");
    activate(1, "a1");
    // Once the three have risen, the best fit is marked and the other two step back.
    tl.to(".rc-tcard:not(.best)", { opacity: 0.45, duration: 0.6, ease: "out" }, "a1+=1.2")
      .from(".rc-tcard.best .fit", { opacity: 0, y: 8, duration: 0.6, ease: "out" }, "a1+=1.2")
      .addLabel("s1");

    // s2: the orbit fills; the count ticks with the arrivals.
    tl.addLabel("a2");
    activate(2, "a2");
    tl.to({}, { duration: 0.7 + 0.14 * PEOPLE.length }, "a2");   // hold while the orbit fills (scene)
    tl.addLabel("s2");

    // s3: recognition happens on Jordan's name (CSS, from step); hold here.
    tl.to({}, { duration: 1.2 }).addLabel("s3");

    // s4: the card wipes up and Jordan's name travels from the orbit into its route line.
    tl.addLabel("a4");
    activate(3, "a4");
    clipWipe(tl, ".rc-card", null, "a4", { from: "bottom", duration: 1.1 });
    rise(tl, ".rc-card .col > *", "a4+=0.2", { stagger: 0.06 });
    tl.set(".rc-j .who", { autoAlpha: 0 }, "a4+=0.25")
      .set(".rc-ghost", { autoAlpha: 1 }, "a4+=0.25")
      .set(".rc-card .rj", { autoAlpha: 0 }, "a4")
      .fromTo(".rc-ghost",
        { x: () => at(".rc-j .nm").x, y: () => at(".rc-j .nm").y, scale: 1, color: "#FFFFFF" },
        { x: () => at(".rc-card .rj").x, y: () => at(".rc-card .rj").y, scale: 30 / 28, color: "#6355FF",
          duration: 1.1, ease: "inout", immediateRender: false }, "a4+=0.25")
      .set(".rc-card .rj", { autoAlpha: 1 }, "a4+=1.35")
      .set(".rc-ghost", { autoAlpha: 0 }, "a4+=1.35")
      .addLabel("s4");
  });

  const reg = (k: string) => (el: HTMLDivElement | null) => { labelEls[k] = el; };
  const jCls = `rc-j${step === 3 ? " ask" : ""}${step >= 3 ? " known" : ""}`;
  return (
    <div ref={root} className="slide dark rc">
      <h2 className="rc-h">You don't remember your network.<br />You <span className="hl">recognise</span> it.</h2>
      <div className="rc-goal"><span className="lbl">Goal</span>{creator.goal}<span className="sep">·</span><span className="lbl">Knows</span>{JORDAN.name}<span className="sep">·</span><span className="url">stan.store/kaybeauty</span></div>
      <div className="rc-read"><span className="lbl">Sells</span>{OFFERS.join("  ·  ")}</div>

      <ol className="rc-list">
        {ITEMS.map((t, i) => (
          <li key={t} className={`rc-item rc-item${i + 1}`}>
            <span className="n">{`0${i + 1}`}</span><span className="t">{t}</span>
          </li>
        ))}
      </ol>

      <div className="rc-labels">
        {TARGETS.map(t => (
          <div key={t.id} className="rc-lbl" ref={reg(`t:${t.id}`)}>
            <div className={`rc-tcard${t.id === MAYA.id ? " best" : ""}`}><div className="nm">{t.name}</div><div className="org">{t.org}</div>
              <div className="why">{t.reason}</div>
              {t.id === MAYA.id && <div className="fit">Best fit for the goal</div>}</div>
          </div>
        ))}
        <div className="rc-lbl" ref={reg("maya")}>
          <div className="rc-maya"><div className="nm">{MAYA.name}</div><div className="org">{MAYA.org}</div></div>
        </div>
        {PEOPLE.map(p => {
          const side = -Math.cos(p.angle) > 0 ? "pr" : "pl";   // labels sit on the inner side of their dot
          return (
            <div key={p.id} className="rc-lbl" ref={reg(`p:${p.id}`)}>
              {p.id === JORDAN.id ? (
                <div className={`${side} ${jCls}`}>
                  <span className="ring" />
                  <span className="who"><span className="nm">{p.name}</span><span className="check"> ✓</span></span>
                </div>
              ) : (
                <div className={`${side} rc-p ${p.ring}`}>{p.name}</div>
              )}
            </div>
          );
        })}
        <div className="rc-lbl" ref={reg("hop1")}><div className="rc-hop up">you know {FIRST(JORDAN.name)}</div></div>
        <div className="rc-lbl" ref={reg("hop2")}><div className="rc-hop dn">on a panel together</div></div>
        <div className="rc-lbl" ref={reg("you")}>
          <div className="rc-you"><div className="nm">You</div><div className="sm">{creator.name}</div></div>
        </div>
      </div>

      <div className="rc-card">
        <div className="col">
          <div className="cap">Talk to {FIRST(MAYA.name)} about</div>
          <div className="pt">{TALK.point}</div>
          <div className="route">You → <span className="rj">{JORDAN.name}</span> → {MAYA.name}</div>
        </div>
        <div className="col">
          <div className="q">{`“${TALK.quote}”`}</div>
          <div className="src">{TALK.url.split("/")[0]}</div>
        </div>
      </div>
      <div className="rc-ghost">{JORDAN.name}</div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

const def: SlideDef = {
  id: "recognise", title: "Recognise, don't recall", section: "How it works", steps: 5, dark: true, Slide, Scene,
  notes: [
    "[s0] Here's the insight. Ask a creator who she knows at a brand and she goes blank. Show her a face and she knows at once. So Kay gives StanLead one goal, a friend's name, and her Stan link, and it reads her store to learn what she sells.",
    "[s1] Part one: who to reach. StanLead's AI researches and ranks three people who can actually say yes, each with a reason. Maya Lee runs creator deals at Glow Recipe, right in Kay's niche, so she's the best fit.",
    "[s2] Part two: who can introduce her. StanLead maps eight people around Maya from public pages and search results. The inner ring is linked to Maya on a page; the outer ring works at Glow Recipe. Every one comes with a source.",
    "[s3] Kay named Jordan when she set her goal, so StanLead checked him first, and there he is, right next to Maya. She doesn't have to remember anyone. She recognises Jordan and taps.",
    "[s4] Part three: what to talk about. The path lights up: Kay, to Jordan, to Maya. And the opener comes straight from the page that shows Jordan and Maya on a panel together. That quote is on screen because you should see it, not take our word for it.",
    "[→ next] A path is only half of it. Next: the ask itself, written in Kay's own voice.",
  ].join("\n\n"),
};
export default def;
