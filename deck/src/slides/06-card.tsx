import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { clipWipe, lineRise, rise } from "../deck/motion";
import { Phone } from "../ui/Phone";
import { A, B, D } from "./card/data";
import { JordanScreen, MayaScreen, Traveller } from "./card/Screens";
import "./card/card.css";

// Slide 8, the Path Card (example world). Left: the headline, a hairline stepper Found → Confirmed
// → Vouched → Accepted, and one caption per step. Right: the shared flat phone. Signature: the
// Intro Jordan taps becomes a voice-note message that travels into Maya's view.
const RUNGS = ["Found", "Confirmed", "Vouched", "Accepted"];
const RX = [0, 260, 520, 780];

// Layout box of `el` inside `anc` (offsets ignore transforms, so in-flight slides don't matter).
function box(el: HTMLElement, anc: HTMLElement) {
  let x = 0, y = 0, n: HTMLElement | null = el;
  while (n && n !== anc) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
}

const CAPS: { l: string; t: string }[] = [
  { l: `${A.first}'s Path Card`, t: `${A.first} → ${B.first} → ${D.first}: her tap, then a public source to Maya.` },
  { l: `On ${B.first}'s phone`, t: `${B.first} chooses: intro, mention, advice only, or not now. Nothing goes out without them.` },
  { l: `${B.first}'s voice note · 0:08`, t: `${B.first} vouches for ${A.first}, in their own voice.` },
  { l: `On ${D.first}'s phone, at ${D.org}`, t: `${D.first} sees the path, ${B.first}'s voice and ${A.first}'s note.` },
  { l: `${D.first} opens ${A.first}'s Stan page to book`, t: "Her audience turns into income through someone she already knows." },
];

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const $ = (s: string) => root.current!.querySelector<HTMLElement>(s)!;
    const scr = $(".pc-root");
    const intro = box($(".pc-opt-intro"), scr), jSlot = box($(".pc-j-slot"), scr), mSlot = box($(".pc-m-slot"), scr);
    const book = box($(".pc-book"), scr);

    gsap.set(CAPS.slice(1).map((_, i) => `.pc-cap${i + 1}`), { autoAlpha: 0 });
    gsap.set(".pc-m", { autoAlpha: 0, x: 70 });
    gsap.set(".pc-bub", { left: intro.x, top: intro.y, width: intro.w, height: intro.h });

    const caption = (i: number, at: number) => {
      tl.to(`.pc-cap${i - 1}`, { autoAlpha: 0, y: -10, duration: 0.35, ease: "power2.in" }, at)
        .set(`.pc-cap${i}`, { autoAlpha: 1 }, at + 0.3);
      rise(tl, `.pc-cap${i} > *`, at + 0.3, { stagger: 0.08, duration: 0.7 });
    };
    const rung = (i: number, at: number) => {
      tl.to(".pc-fill", { scaleX: i / 3, duration: 0.9, ease: "inout" }, at)
        .to(".pc-cur", { x: RX[i], duration: 0.9, ease: "inout" }, at)
        .to(`.pc-r${i} .pc-dot`, { backgroundColor: "#6355FF", borderColor: "#6355FF", duration: 0.3, ease: "out" }, at + 0.6)
        .to(`.pc-r${i} .pc-rlab`, { color: "#131F60", duration: 0.3, ease: "out" }, at + 0.6);
    };
    const tap = (x: number, y: number, at: number) => {
      tl.fromTo(".pc-touch", { x: x + 70, y: y + 120, opacity: 0, scale: 1 },
        { x, y, opacity: 1, duration: 0.7, ease: "inout", immediateRender: false }, at)
        .to(".pc-touch", { scale: 0.8, duration: 0.14, ease: "power2.in" }, at + 0.72)
        .to(".pc-touch", { scale: 1, opacity: 0, duration: 0.4, ease: "out" }, at + 0.86);
    };

    // ---- s0: everything enters together ----
    lineRise(tl, ".pc-h", 0);
    rise(tl, ".pc-phone", 0, { y: 24, duration: 1 });
    clipWipe(tl, ".pc-root", ".pc-j", 0, { from: "top", duration: 1.1 });
    rise(tl, ".pc-steps", 0, { duration: 0.9 });
    rise(tl, ".pc-cap0 > *", 0, { stagger: 0.08, duration: 0.9 });
    tl.from(".pc-cur", { opacity: 0, duration: 0.4 }, 0.5)
      .to(".pc-r0 .pc-dot", { backgroundColor: "#6355FF", borderColor: "#6355FF", duration: 0.3 }, 0.5)
      .to(".pc-r0 .pc-rlab", { color: "#131F60", duration: 0.3 }, 0.5)
      .addLabel("s0");

    // ---- s1: Jordan taps Intro → Confirmed ----
    let t = tl.duration();
    caption(1, t);
    tap(intro.cx, intro.cy, t);
    tl.to(".pc-opt-intro", { borderColor: "#6355FF", backgroundColor: "#F4F2FF", duration: 0.3, ease: "out" }, t + 0.8)
      .to(".pc-opt-x", { opacity: 0.4, duration: 0.4, ease: "out" }, t + 0.8);
    rung(1, t + 0.5);
    tl.addLabel("s1");

    // ---- s2: the Intro becomes a voice-note message → Vouched ----
    t = tl.duration();
    caption(2, t);
    tl.set(".pc-bub", { opacity: 1 }, t).set(".pc-opt-intro", { opacity: 0 }, t)
      .to(".pc-opt-x, .pc-ans-lab", { opacity: 0, duration: 0.35, ease: "power2.in" }, t)
      .to(".pc-bub", { left: jSlot.x, top: jSlot.y, width: jSlot.w, height: jSlot.h, borderRadius: 34,
        backgroundColor: "#6355FF", borderColor: "#6355FF", duration: 1, ease: "inout" }, t)
      .to(".pc-bub-opt", { opacity: 0, duration: 0.3, ease: "power2.in" }, t)
      .to(".pc-bub-voice", { opacity: 1, duration: 0.5, ease: "out" }, t + 0.55)
      .to(".pc-wave i", { opacity: 1, duration: 0.1, stagger: 0.035, ease: "none" }, t + 1.0)
      .to(".pc-sent", { opacity: 1, duration: 0.5, ease: "out" }, t + 1.0);
    rung(2, t + 0.5);
    tl.addLabel("s2");

    // ---- s3: signature: the message travels into Maya's view ----
    t = tl.duration();
    caption(3, t);
    tl.to(".pc-j", { x: -70, autoAlpha: 0, duration: 0.9, ease: "inout" }, t)
      .to(".pc-m", { x: 0, autoAlpha: 1, duration: 0.9, ease: "inout" }, t + 0.15)
      .to(".pc-bub", { left: mSlot.x, top: mSlot.y, duration: 1.2, ease: "inout" }, t)
      .to(".pc-wave i", { opacity: 0.4, duration: 0.4, ease: "out" }, t + 0.8)
      .addLabel("s3");

    // ---- s4: Maya taps Book → Accepted ----
    t = tl.duration();
    caption(4, t);
    tap(book.cx, book.cy, t);
    tl.to(".pc-book .todo", { opacity: 0, y: -12, duration: 0.3, ease: "power2.in" }, t + 0.8)
      .fromTo(".pc-book .done", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.5, ease: "out", immediateRender: false }, t + 0.95);
    rung(3, t + 0.5);
    tl.addLabel("s4");
  });

  return (
    <div ref={root} className="slide">
      <h2 className="pc-h">A friend <span className="hl">vouches.</span><br />The brand comes to her.</h2>

      <div className="pc-steps">
        <div className="pc-track"><div className="pc-fill" /></div>
        {RUNGS.map((r, i) => (
          <div key={r} className={`pc-rung pc-r${i}`} style={{ left: RX[i] }}>
            <div className="pc-dot" />
            <div className="pc-rlab">{r}</div>
          </div>
        ))}
        <div className="pc-cur" />
      </div>

      <div className="pc-caps">
        {CAPS.map((c, i) => (
          <div key={i} className={`pc-cap pc-cap${i}`}>
            <div className="pc-cap-l">{c.l}</div>
            <div className="pc-cap-t">{c.t}</div>
          </div>
        ))}
      </div>

      <Phone width={420} className="pc-phone" style={{ position: "absolute", left: 1356, top: 140 }}>
        <div className="pc-root">
          <JordanScreen />
          <MayaScreen />
          <Traveller />
          <div className="pc-touch" />
        </div>
      </Phone>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

const def: SlideDef = {
  id: "card",
  title: "Path Card",
  section: "Path Card",
  steps: 5,
  notes: [
    "What travels is the Path Card: one link Kay sends to a friend. Kay to Jordan is her own tap; Jordan to Maya at Glow Recipe has a public source. It starts at Found.",
    "Jordan opens it and chooses: intro, mention, advice only, or not now. Nothing goes out without them. Jordan taps Intro. Confirmed.",
    "The intro goes with Jordan's voice, eight seconds. Vouched. That's what a brand can't get from a cold pitch.",
    "And it travels: this is Maya's phone. She sees the path, Jordan's voice and Kay's note.",
    "One button opens Kay's Stan page, where Maya can book a call. Accepted means she tapped it. Her audience turns into income through someone she already knows.",
  ].join("\n\n"),
  Slide,
};
export default def;
