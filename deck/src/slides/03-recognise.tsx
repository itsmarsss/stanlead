import { useEffect, useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { SplitText, useStepTimeline } from "../deck/timeline";
import { Scene } from "./recognise/Scene";
import { JORDAN, MAYA, OFFERS, PEOPLE, STREAM, TALK, TARGETS, creator, labelEls } from "./recognise/data";
import "./recognise/recognise.css";

// Slide 3, the centrepiece: the three parts of the brief, built on the mock run.
// s0 headline + goal · s1 pick who to reach (3 targets, Maya chosen) · s2 who can introduce you
// (the orbit fills) · s3 recognition (tap Jordan) · s4 the path lights + a thing to talk about.
const TAGS = [
  ["Pick who you want to reach", "StanLead finds 3 people who can say yes"],
  ["See who can introduce you", "From public pages and search results. You tap who you know."],
  ["Get things to talk about", "Each one quoted from a source page"],
];

const lit = { opacity: 1, duration: 0.45 };
const litNum = { backgroundColor: "#30FFB4", borderColor: "#30FFB4", color: "#10092F", scale: 1, duration: 0.5, ease: "back.out(2.5)" };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const words = SplitText.create(".rc-h", { type: "words", mask: "words" }).words;
    tl.from(".rc-kicker", { y: 16, opacity: 0, duration: 0.5 })
      .from(words, { yPercent: 115, duration: 0.8, stagger: 0.045, ease: "power4.out" }, "<0.05")
      .from(".rc-goal > *", { y: 18, opacity: 0, stagger: 0.1, duration: 0.55 }, "-=0.45")
      // StanLead reads her Stan Store: a scan under the link, then what it found.
      .from(".rc-goal .scan", { scaleX: 0, duration: 0.7, ease: "power2.inOut" }, "-=0.2")
      .from(".rc-read .rd-now", { opacity: 0, duration: 0.25 }, "<")
      .from(".rc-read .f", { y: 12, autoAlpha: 0, stagger: 0.14, duration: 0.4 }, "-=0.2")
      .to(".rc-read .rd-now", { opacity: 0, duration: 0.25 }, "-=0.2")
      .from(".rc-read .rd-done", { opacity: 0, duration: 0.25 }, "<")
      .to(".rc-goal .scan", { opacity: 0.35, duration: 0.3 }, "<")
      .from(".rc-tag", { x: -28, autoAlpha: 0, stagger: 0.08, duration: 0.5 }, "-=0.3")
      .addLabel("s0");
    // s1: pick who you want to reach.
    tl.to(".rc-tag1", lit).fromTo(".rc-tag1 .num", { scale: 0.7 }, litNum, "<").to(".rc-tag1 .sub", { opacity: 1, duration: 0.4 }, "<0.15")
      .to({}, { duration: 0.9 })
      .addLabel("s1");
    // s2: the orbit fills; the counter ticks with the stream of arrivals.
    const n = { v: 0 };
    const count = root.current!.querySelector(".rc-count .n")!;
    tl.to(".rc-read, .rc-goal .scan", { autoAlpha: 0, duration: 0.35 })   // the store read-out has done its job; make room for You
      .to(".rc-tag2", lit, "<").fromTo(".rc-tag2 .num", { scale: 0.7 }, litNum, "<").to(".rc-tag2 .sub", { opacity: 1, duration: 0.4 }, "<0.15")
      .from(".rc-count", { y: 24, autoAlpha: 0, duration: 0.5 }, "<")
      .to(n, { v: PEOPLE.length, duration: STREAM.gap * (PEOPLE.length - 1) + 0.3, ease: "none",
        onUpdate: () => { count.textContent = String(Math.round(n.v)); } }, `<${STREAM.delay - 0.15}`)
      .addLabel("s2");
    // s3: recognition happens on the Jordan chip (CSS, from step); hold the timeline here.
    tl.to(".rc-tag2 .sub", { color: "#30FFB4", duration: 0.4, delay: 0.9 }).addLabel("s3");
    // s4: the path lights and the talking point arrives.
    tl.to(".rc-tag2 .sub", { color: "#B5BCFF", duration: 0.3 })
      .to(".rc-tag3", lit, "<").fromTo(".rc-tag3 .num", { scale: 0.7 }, litNum, "<").to(".rc-tag3 .sub", { opacity: 1, duration: 0.4 }, "<0.15")
      .to(".rc-count", { autoAlpha: 0, y: 12, duration: 0.4 }, "<")
      .from(".rc-card", { y: 80, autoAlpha: 0, duration: 0.7, ease: "expo.out" }, "<0.25")
      .from(".rc-card > div > *", { y: 16, opacity: 0, stagger: 0.07, duration: 0.5 }, "<0.15")
      .addLabel("s4");
  });

  // The counter's resting value, whatever way we arrived (the tween only writes while it plays).
  const last = useRef(step);
  useEffect(() => {
    const el = root.current?.querySelector(".rc-count .n");
    const playing = step === 2 && last.current === 1;
    last.current = step;
    if (el && !playing) el.textContent = String(step >= 2 ? PEOPLE.length : 0);
  }, [step]);

  const reg = (k: string) => (el: HTMLDivElement | null) => { labelEls[k] = el; };
  const jCls = `rc-j${step === 3 ? " ask" : ""}${step >= 3 ? " known" : ""}`;
  return (
    <div ref={root} className="slide dark rc">
      <div className="kicker rc-kicker">How it works</div>
      <h2 className="rc-h">You don't remember your network. You <span className="hl">recognise</span> it.</h2>
      <div className="rc-goal">
        <span className="pill"><b>Goal</b> {creator.goal}</span>
        <span className="url">stan.store/kaybeauty<i className="scan" /></span>
      </div>
      <div className="rc-read">
        <span className="rd-lbl"><span className="rd-now">Reading…</span><span className="rd-done">✓ Read</span></span>
        <span className="f nm">{creator.name}</span><span className="f">· {creator.about}</span><span className="f">· {OFFERS} offers</span>
      </div>
      <div className="example-tag">Example · names are illustrative</div>

      <div className="rc-tags">
        {TAGS.map(([t, sub], i) => (
          <div key={t} className={`rc-tag rc-tag${i + 1}`}>
            <div className="num">{i + 1}</div><div className="txt">{t}</div><div className="sub">{sub}</div>
          </div>
        ))}
      </div>

      <div className="rc-count">
        <div className="row"><span className="n">0</span><span className="l">{`people around ${MAYA.name}, each with a source`}</span></div>
        <div className="key"><span><i className="in" />linked to {MAYA.name.split(" ")[0]} on a page</span><span><i className="out" />works at {MAYA.org}</span></div>
      </div>

      <div className="rc-labels">
        {TARGETS.map(t => (
          <div key={t.id} className="rc-lbl" ref={reg(`t:${t.id}`)}>
            <div className="rc-tcard"><div className="nm">{t.name}</div><div className="org">{t.org}</div>{t.id === MAYA.id && <div className="fit">best fit for the goal</div>}</div>
          </div>
        ))}
        <div className="rc-lbl" ref={reg("maya")}>
          <div className="rc-maya"><div className="nm">{MAYA.name}</div>
            <div className="org">{MAYA.org}</div></div>
        </div>
        {PEOPLE.map(p => (
          <div key={p.id} className="rc-lbl" ref={reg(`p:${p.id}`)}>
            {p.id === JORDAN.id ? (
              <div className={jCls}>
                <span className="badge">You mentioned {JORDAN.name.split(" ")[0]}</span>
                <span className="ripple" /><span className="ripple r2" />
                <div className="rc-chip"><span className="dot" />{p.name}<span className="check">✓</span></div>
              </div>
            ) : (
              <div><div className={`rc-chip ${p.ring}`}><span className="dot" />{p.name}</div></div>
            )}
          </div>
        ))}
        <div className="rc-lbl" ref={reg("hop1")}><div className="rc-hop up">you know {JORDAN.name.split(" ")[0]}</div></div>
        <div className="rc-lbl" ref={reg("hop2")}><div className="rc-hop src">on a panel together · sourced</div></div>
        <div className="rc-lbl" ref={reg("you")}>
          <div className="rc-you"><div className="nm">You</div><div className="sm">{creator.name}</div></div>
        </div>
      </div>

      <div className="rc-card">
        <div>
          <div className="k">Things to talk about with {MAYA.name.split(" ")[0]}</div>
          <div className="pt">{TALK.point}</div>
          <div className="route">You → <b>{JORDAN.name}</b> → {MAYA.name}</div>
        </div>
        <div>
          <div className="k">The proof</div>
          <div className="q">{`“${TALK.quote}”`}</div>
          <div className="src"><span className="ok">✓ found on</span> {TALK.url.split("/")[0]}</div>
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "recognise", title: "Recognise, don't recall", steps: 5, dark: true, Slide, Scene,
  notes: [
    "Ask anyone who in their network knows someone at a brand: they go blank. Show them a face and they know at once. Kay types one goal and her Stan link, and StanLead reads her store: who she is and what she sells.",
    "Part one, pick who to reach: StanLead finds three people who can actually say yes. Kay picks Maya Lee at Glow Recipe.",
    "Part two, who can introduce you: StanLead maps the people around Maya from public pages and search results. Inner ring is linked to Maya on a page, outer ring works at Glow Recipe.",
    "Kay mentioned Jordan when she set her goal, so StanLead checked Jordan first and found him next to Maya. She recognises him and taps: yes, I know Jordan.",
    "Part three, things to talk about: the path lights, You, Jordan, Maya, with a talking point quoted from the page that proves Jordan and Maya know each other.",
  ].join("\n\n"),
};
export default def;
