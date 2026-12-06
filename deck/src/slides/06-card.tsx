import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, SplitText, useStepTimeline } from "../deck/timeline";
import { A, B, D } from "./card/data";
import { Back, Check, Front, rng, Sparks } from "./card/Phone";
import "./card/card.css";

// Slide 6, "What travels": the Path Card (mock run). Left, the ladder Found → Confirmed → Vouched →
// Accepted climbs a rung per build; right, a floating phone: Jordan's view (tap Intro, voice note),
// then it flips to Maya's (the brand's) view, where she books a call on Kay's Stan page.
const RUNGS = ["Found", "Confirmed", "Vouched", "Accepted"];
const RX = [100, 333, 566, 800];

// Layout position of `el` inside `anc` (sum of offsets; ignores transforms, so 3D tilt doesn't matter).
function posIn(el: HTMLElement, anc: HTMLElement) {
  let x = el.offsetWidth / 2, y = el.offsetHeight / 2, n: HTMLElement | null = el;
  while (n && n !== anc) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }
  return { x, y };
}

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const $ = (s: string) => root.current!.querySelector<HTMLElement>(s)!;
    const $$ = (s: string) => Array.from(root.current!.querySelectorAll<HTMLElement>(s));

    // Resting states that later builds reveal.
    gsap.set(".pc-cap1, .pc-cap2, .pc-cap3, .pc-tag1, .pc-tag2", { autoAlpha: 0 });
    gsap.set(".pc-you-b, .pc-sent", { opacity: 0, scale: 0.5 });
    gsap.set(".pc-phone.back", { visibility: "hidden" });   // only one face is "there" at a time
    const fScreen = $(".front .pc-screen"), bScreen = $(".back .pc-screen");
    const intro = posIn($(".pc-lv-intro"), fScreen), book = posIn($(".pc-book"), bScreen);
    gsap.set(".pc-cursor-f", { x: intro.x + 120, y: intro.y + 170 });
    gsap.set(".pc-cursor-b", { x: book.x + 110, y: book.y - 190 });

    const rung = (i: number, at: number) => {
      tl.to(".pc-rail b", { scaleX: i / 3, duration: 0.6, ease: "power2.inOut" }, Math.max(0, at - 0.35))
        .to(`.pc-r${i} .pc-dot-on`, { scale: 1, duration: 0.55, ease: "back.out(3)" }, at)
        .to(`.pc-r${i} .pc-rlabel .on`, { opacity: 1, duration: 0.3 }, at)
        .to(`.pc-r${i} .pc-rlabel .off`, { opacity: 0, duration: 0.3 }, at)
        .fromTo(`.pc-r${i} .pc-dot-halo`, { scale: 1, opacity: 0.9 }, { scale: 1.9, opacity: 0, duration: 0.8, ease: "power2.out", immediateRender: false }, at);
    };
    const swap = (a: string, b: string, at: number) => {
      tl.to(a, { autoAlpha: 0, y: -18, duration: 0.3, ease: "power2.in" }, at)
        .to(b, { autoAlpha: 1, duration: 0.01 }, at + 0.25)
        .from(`${b} > *`, { y: 30, opacity: 0, stagger: 0.08, duration: 0.6, immediateRender: false }, at + 0.25);
    };
    const burst = (sel: string, at: number, spread: number, seed: number) => {
      const r = rng(seed), els = $$(sel);
      tl.set(els, { opacity: 1 }, at);
      els.forEach((el, k) => {
        const ang = (k / els.length) * Math.PI * 2 + r() * 0.5, d = spread * (0.55 + r() * 0.6);
        tl.to(el, { x: Math.cos(ang) * d, y: Math.sin(ang) * d + 26, rotation: (r() - 0.5) * 540, duration: 1, ease: "power3.out" }, at)
          .to(el, { opacity: 0, duration: 0.45, ease: "power1.in" }, at + 0.55 + r() * 0.2);
      });
    };

    // ---- s0: headline, the phone with the card, the ladder at Found ----
    const split = SplitText.create(".pc-h", { type: "words", mask: "words" });
    tl.from(".pc-kicker", { y: 16, opacity: 0, duration: 0.5 }, 0)
      .from(split.words, { yPercent: 110, duration: 0.85, stagger: 0.055, ease: "power4.out" }, 0.05)
      .from(".pc-glow", { opacity: 0, duration: 1.2 }, 0.1)
      .from(".pc-in", { y: 160, rotateY: -38, rotateX: 14, opacity: 0, duration: 1, ease: "expo.out" }, 0.1)
      .from(".pc-tag0", { y: -14, opacity: 0, duration: 0.45 }, 0.5)
      .from(".front .pc-fi", { y: 22, opacity: 0, stagger: 0.05, duration: 0.5 }, 0.35)
      .from(".pc-link", { scaleY: 0, stagger: 0.15, duration: 0.4, ease: "power2.inOut" }, 0.6)
      .from(".pc-chip-in, .pc-you-a", { scale: 0.4, opacity: 0, stagger: 0.06, duration: 0.4, ease: "back.out(2.6)" }, 0.7)
      .from(".pc-rail", { scaleX: 0, transformOrigin: "0 50%", duration: 0.6, ease: "power2.inOut" }, 0.4)
      .from(".pc-rung", { y: 24, opacity: 0, stagger: 0.06, duration: 0.45 }, 0.4);
    rung(0, 0.75);
    tl.from(".pc-cap0 > *", { y: 26, opacity: 0, stagger: 0.07, duration: 0.5 }, 0.75)
      .addLabel("s0");

    // ---- s1: Jordan opens it and taps Intro → Confirmed ----
    let t = tl.duration();
    swap(".pc-tag0", ".pc-tag1", t);
    swap(".pc-cap0", ".pc-cap1", t);
    tl.to(".pc-you-a", { opacity: 0, scale: 0.4, duration: 0.3 }, t)
      .to(".pc-you-b", { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(3)" }, t + 0.15)
      .to(".pc-cursor-f", { opacity: 1, duration: 0.25 }, t + 0.1)
      .to(".pc-cursor-f", { x: intro.x, y: intro.y, duration: 0.6, ease: "power2.inOut" }, t + 0.1)
      .to(".pc-cursor-f", { scale: 0.72, duration: 0.12, ease: "power2.in" }, t + 0.72)
      .to(".pc-lv-intro", { scale: 0.95, duration: 0.12, ease: "power2.in" }, t + 0.72)
      .to(".pc-cursor-f", { scale: 1, duration: 0.25 }, t + 0.84)
      .to(".pc-lv-intro", { scale: 1, duration: 0.4, ease: "back.out(3)" }, t + 0.84)
      .to(".pc-lv-on", { opacity: 1, duration: 0.25 }, t + 0.84)
      .to(".pc-lv-x", { opacity: 0.35, duration: 0.3 }, t + 0.84);
    rung(1, t + 0.84);
    tl.addLabel("s1");

    // ---- s2: Jordan's voice note → Vouched ----
    t = tl.duration();
    swap(".pc-cap1", ".pc-cap2", t);
    tl.to(".pc-cursor-f", { opacity: 0, duration: 0.25 }, t)
      .to(".pc-levels", { opacity: 0, y: -14, duration: 0.35, ease: "power2.in" }, t)
      .to(".pc-voice", { opacity: 1, duration: 0.01 }, t + 0.3)
      .from(".pc-voice > *", { y: 18, opacity: 0, stagger: 0.08, duration: 0.5, immediateRender: false }, t + 0.3)
      .from(".front .pc-wave span", { scaleY: 0.05, stagger: { each: 0.012, from: "start" }, duration: 0.3, immediateRender: false }, t + 0.4)
      .to(".pc-sent", { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(2.5)" }, t + 1.0);
    rung(2, t + 0.95);
    tl.addLabel("s2");

    // ---- s3: flip to Maya's view; she books a call → Accepted ----
    t = tl.duration();
    swap(".pc-tag1", ".pc-tag2", t);
    tl.to(".pc-flip", { rotateY: 180, duration: 1, ease: "power3.inOut" }, t)
      .set(".pc-phone.front", { visibility: "hidden" }, t + 0.5)
      .set(".pc-phone.back", { visibility: "visible" }, t + 0.5)
      .to(".pc-in", { y: -36, scale: 0.97, duration: 0.5, ease: "power2.out" }, t)
      .to(".pc-in", { y: 0, scale: 1, duration: 0.6, ease: "power2.inOut" }, t + 0.5)
      .from(".back .pc-bi", { y: 20, opacity: 0, stagger: 0.06, duration: 0.45, immediateRender: false }, t + 0.45)
      .to(".pc-cursor-b", { opacity: 1, duration: 0.2 }, t + 0.95)
      .to(".pc-cursor-b", { x: book.x, y: book.y, duration: 0.45, ease: "power2.inOut" }, t + 0.95)
      .to(".pc-cursor-b", { scale: 0.72, duration: 0.1, ease: "power2.in" }, t + 1.4)
      .to(".pc-book", { scale: 0.95, duration: 0.1, ease: "power2.in" }, t + 1.4)
      .to(".pc-cursor-b", { scale: 1, opacity: 0, duration: 0.35 }, t + 1.5)
      .to(".pc-book", { scale: 1, duration: 0.45, ease: "back.out(3)" }, t + 1.5)
      .fromTo(".pc-ripple", { scale: 0, opacity: 1 }, { scale: 14, opacity: 0, duration: 0.7, ease: "power2.out", immediateRender: false }, t + 1.5)
      .to(".pc-book .todo", { y: -26, opacity: 0, duration: 0.25 }, t + 1.5)
      .fromTo(".pc-book .done", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, immediateRender: false }, t + 1.6)
      .to(".pc-mini-acc", { scale: 1, duration: 0.4, ease: "back.out(3)" }, t + 1.55);
    burst(".pc-bspark", t + 1.5, 150, 3);
    rung(3, t + 1.55);
    burst(".pc-lspark", t + 1.55, 190, 9);
    swap(".pc-cap2", ".pc-cap3", t + 1.2);
    tl.addLabel("s3");
  });

  return (
    <div ref={root} className="slide">
      <div className="pc-left">
        <div className="kicker pc-kicker">What travels</div>
        <h2 className="h2 pc-h">A friend vouches.<br />The brand books a call.</h2>

        <div className="pc-ladder">
          <div className="pc-rail" style={{ left: RX[0], width: RX[3] - RX[0] }}><b /></div>
          {RUNGS.map((r, i) => (
            <div key={r} className={`pc-rung pc-r${i}`} style={{ left: RX[i] }}>
              <div className="pc-dot">
                {i + 1}
                <i className="pc-dot-halo" />
                <span className="pc-dot-on"><Check /></span>
                {i === 3 && <div className="pc-burst"><Sparks n={26} cls="pc-lspark" seed={21} /></div>}
              </div>
              <div className="pc-rlabel"><span className="off">{r}</span><span className="on">{r}</span></div>
            </div>
          ))}
        </div>

        <div className="pc-cap-slot">
          <div className="pc-cap pc-cap0">
            <div className="pc-cap-k"><i />Found · the Path Card</div>
            <div className="pc-cap-t">{A.first} → {B.first} → {D.first}, with <em>a receipt on every hop.</em></div>
            <div className="pc-cap-s">One link {A.first} sends to a friend she already knows.</div>
          </div>
          <div className="pc-cap pc-cap1">
            <div className="pc-cap-k"><i />Confirmed · {B.first}'s side</div>
            <div className="pc-cap-t">{B.first} opened it, <em>tapped Intro.</em></div>
            <div className="pc-cap-s">{B.first} chooses: intro, mention, advice only, or not now. Nothing goes out without them.</div>
          </div>
          <div className="pc-cap pc-cap2">
            <div className="pc-cap-k"><i />Vouched</div>
            <div className="pc-cap-t">{B.first} vouches for {A.first} <em>in their own voice.</em></div>
            <div className="pc-cap-s mono" style={{ fontSize: 30 }}>{B.first}'s voice note · 0:08</div>
          </div>
          <div className="pc-cap pc-cap3">
            <div className="pc-cap-k"><i />Accepted · {D.first} at {D.org}</div>
            <div className="pc-cap-t">Her audience turns into income through <em>someone she already knows.</em></div>
            <div className="pc-cap-s">{D.first} opens {A.first}'s Stan page to book.</div>
          </div>
        </div>
      </div>

      <div className="pc-stage">
        <div className="pc-glow" />
        <div className="pc-shadow" />
        <div className="pc-tag-slot">
          <span className="pc-tag pc-tag0"><i />{A.first}'s Path Card</span>
          <span className="pc-tag pc-tag1"><i />{B.first}'s phone · the friend</span>
          <span className="pc-tag pc-tag2 maya"><i />{D.first}'s phone · {D.org}</span>
        </div>
        <div className="pc-float">
          <div className="pc-tilt">
            <div className="pc-in">
              <div className="pc-flip">
                <Front />
                <Back />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

const def: SlideDef = {
  id: "card",
  title: "Path Card",
  steps: 4,
  notes: [
    "What travels is the Path Card: one link Kay sends to a friend. It shows the path, Kay to Jordan to Maya at Glow Recipe, with a receipt on every hop. It starts at Found.",
    "Jordan opens it and chooses: intro, mention, advice only, or not now. Nothing goes out without them. Jordan taps Intro. Confirmed.",
    "Then Jordan vouches by voice, eight seconds. Vouched. That's the thing a brand can't get from a cold pitch.",
    "Flip it over: this is what Maya sees. The path, Jordan's voice, Kay's note, and one button that opens Kay's Stan page, where Maya books the call. Accepted. Her audience turns into income through someone she already knows.",
  ].join("\n\n"),
  Slide,
};
export default def;
