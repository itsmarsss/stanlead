import { useEffect, useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, SplitText, useGSAP, useStepTimeline } from "../deck/timeline";
import { live } from "../content/numbers";
import { thread, rows, type Msg } from "./text/thread";
import "./text/text.css";

const TYP_H = 66;            // open height of a typing-dots row
const fmt = (v: number) => v.toFixed(1);

// s0: the thread plays (≈8 s of animation for the first 30 real seconds), the clock running.
// s1: the result lands and the 43.3 s hero stat counts up (shown once, with its caveat under it).
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef({ v: 0 }).current, num = useRef({ v: 0 }).current;

  // The clock and the counter are drawn from their proxies every frame, not from onUpdate:
  // a reduced-motion jump (tl.pause(label)) suppresses callbacks but still sets the values.
  useEffect(() => {
    let a = "", b = "";
    const draw = () => {
      const el = root.current;
      if (!el) return;
      const x = fmt(clock.v), y = fmt(num.v);
      if (x !== a) { a = x; el.querySelector(".tx-clock .v")!.textContent = x; }
      if (y !== b) { b = y; el.querySelector(".tx-num .n")!.textContent = y; }
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [clock, num]);

  // Idle float, in its own context so step changes never touch it.
  useGSAP(() => {
    if (!reducedMotion()) gsap.to(".tx-float", { y: -14, duration: 3.2, ease: "sine.inOut", yoyo: true, repeat: -1 });
  }, { scope: root });

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const el = <T extends Element = HTMLElement>(s: string) => q(s)[0] as unknown as T;
    const inner = el(".tx-inner"), view = el(".tx-view"), field = el(".tx-field");
    const bubbles = q(".tx-b") as HTMLElement[];
    const typs = q(".tx-typ") as HTMLElement[];
    const stamps = q(".tx-t") as HTMLElement[];
    const rowEls = q(".tx-rowin") as HTMLElement[];

    // Entrance.
    const split = SplitText.create(q(".tx-h"), { type: "lines,words", mask: "lines" });
    tl.from(q(".tx-k"), { y: 20, autoAlpha: 0, duration: 0.5 }, 0)
      .from(split.words, { yPercent: 115, duration: 0.8, stagger: 0.06, ease: "power4.out" }, 0.05)
      .from(q(".tx-rows-k, .tx-row"), { y: 26, autoAlpha: 0, stagger: 0.06, duration: 0.6 }, 0.35)
      .from(q(".tx-tilt"), { y: 120, rotateY: -38, rotateX: 14, autoAlpha: 0, duration: 1.1, ease: "power4.out" }, 0.1)
      .from(q(".tx-glow"), { autoAlpha: 0, scale: 0.6, duration: 1.2 }, 0.1)
      .from(q(".tx-clock"), { autoAlpha: 0, duration: 0.5 }, 0.8);

    // Hidden until they land.
    tl.set(stamps, { autoAlpha: 0 }, 0);

    // Scroll so `bottom` (px in the thread, dots rows closed) sits above the compose bar. Anything
    // that would be cut off at the top fades out instead, so no line is ever half-clipped.
    const viewH = view.clientHeight;
    const stampOf = new Map<HTMLElement, HTMLElement>();
    const shown = new Map<HTMLElement, number>([[el(".tx-day"), 0]]);   // element → when its pop-in ends
    const scroll = (bottom: number, at: number) => {
      const y = Math.min(0, viewH - bottom - 12);
      tl.to(inner, { y, duration: 0.45, ease: "power3.out" }, at);
      for (const [e, ready] of [...shown]) if (e.offsetTop + y < -1) {
        const st = stampOf.get(e);                                     // a time label goes with its bubble
        const both = st && shown.has(st) ? [e, st] : [e];
        tl.to(both, { autoAlpha: 0, duration: 0.25, ease: "power1.out" }, Math.max(at, ready));
        both.forEach(x => shown.delete(x));
      }
    };

    clock.v = 0; num.v = 0;
    let lastAnim = 0, lastReal = 0;
    const clockTo = (real: number, at: number) => {
      if (real > lastReal) tl.to(clock, { v: real, duration: Math.max(0.05, at - lastAnim), ease: "none" }, lastAnim);
      lastAnim = at; lastReal = real;
    };

    let at = 0.9, ti = 0, si = 0;
    const play = (m: Msg, i: number, s1: boolean) => {
      const b = bubbles[i];
      if (m.who === "me") {
        const p = { n: 0 }, dur = Math.min(0.36, 0.1 + m.text.length * 0.006);
        const draw = () => { field.textContent = m.text.slice(0, Math.round(p.n)); };
        tl.to(p, { n: m.text.length, duration: dur, ease: "none", onUpdate: draw }, at);
        at += dur + 0.08;
        tl.to(p, { n: 0, duration: 0.01, onUpdate: draw }, at);
        if (lastAnim === 0) lastAnim = at;                                  // the clock starts on the first send
        if (m.row !== undefined) {
          const r = rowEls[m.row];
          tl.to(r, { opacity: 1, duration: 0.4 }, at)
            .to(r.querySelector(".tx-chip"), { backgroundColor: "#30FFB4", borderColor: "#30FFB4", color: "#10092F", duration: 0.3 }, at)
            .from(r.querySelector(".tx-chip"), { scale: 0.6, duration: 0.6, ease: "elastic.out(1, .5)", immediateRender: false }, at);
        }
      } else if (m.typing) {
        const t = typs[ti++];
        tl.to(t, { height: TYP_H, duration: 0.22, ease: "power2.out" }, at);
        scroll(t.offsetTop + TYP_H, at);
        const gap = m.at !== undefined ? m.at - lastReal : 0;
        const wait = s1 ? 0.75 : Math.min(1.3, 0.32 + gap * 0.05);
        if (m.at !== undefined) clockTo(m.at, at + wait);
        at += wait;
        tl.to(t, { height: 0, duration: 0.15, ease: "power2.in" }, at);
      } else if (m.at !== undefined) {
        clockTo(m.at, at);
      }
      tl.from(b, { scale: 0.55, autoAlpha: 0, y: 18, duration: 0.55, ease: "back.out(1.9)" }, at);
      shown.set(b, at + 0.56);
      const stamped = m.at !== undefined && !m.noStamp;
      let bottom = b.offsetTop + b.offsetHeight;
      if (stamped) {
        const st = stamps[si++];
        tl.to(st, { autoAlpha: 1, duration: 0.3 }, at + 0.2);
        shown.set(st, at + 0.5);
        stampOf.set(b, st);
        bottom = st.offsetTop + st.offsetHeight;
      }
      scroll(bottom, at);
      at += m.who === "me" ? 0.26 : s1 ? 0.2 : 0.3;
    };

    thread.forEach((m, i) => { if (m.step === 0) play(m, i, false); });
    tl.addLabel("s0", Math.max(at + 0.25, tl.duration()));

    // s1: the result lands; the left side swaps to the 43.3 s stat.
    at = tl.labels.s0 + 0.05;
    const s1Start = at;
    lastAnim = s1Start;
    thread.forEach((m, i) => { if (m.step === 1) play(m, i, true); });
    tl.to(q(".tx-rows"), { autoAlpha: 0, y: -30, duration: 0.4, ease: "power2.in" }, s1Start)
      .from(q(".tx-stat"), { autoAlpha: 0, duration: 0.01 }, s1Start + 0.35)
      .from(q(".tx-num"), { y: 50, scale: 0.9, autoAlpha: 0, duration: 0.7, ease: "power4.out" }, s1Start + 0.35)
      .to(num, { v: live.textBridgeSecs, duration: lastAnim - s1Start - 0.35, ease: "power2.out" }, s1Start + 0.35)
      .from(q(".tx-statl, .tx-statf"), { y: 20, autoAlpha: 0, stagger: 0.08, duration: 0.5 }, s1Start + 0.6);
    tl.addLabel("s1", Math.max(at, lastAnim + 0.4, tl.duration()));
  });

  return (
    <div ref={root} className="slide dark">
      <div className="tx-left">
        <div className="kicker tx-k">Text StanLead</div>
        <h2 className="tx-h">No app. <span className="hl">Text it a goal, get a path back.</span></h2>

        <div className="tx-rows">
          <div className="tx-rows-k">You text StanLead</div>
          {rows.map((r, i) => (
            <div key={r} className="tx-row">
              <div className="tx-rowin"><div className="tx-chip">{i + 1}</div><div className="tx-rowt">{r}</div></div>
            </div>
          ))}
        </div>

        <div className="tx-stat">
          <div>
            <div className="tx-num"><span className="n">0.0</span><span className="u">s</span></div>
            <div className="tx-statl">first text <span className="arr">→</span> Path Card link</div>
            <div className="tx-statf">simulated phone · cached run</div>
          </div>
        </div>
      </div>

      <div className="tx-stage">
        <div className="tx-glow" />
        <div className="tx-float" style={{ position: "absolute", inset: 0 }}>
          <div className="tx-tilt">
            <Phone />
          </div>
        </div>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

function Phone() {
  return (
    <div className="tx-phone">
      <div className="tx-screen">
        <div className="tx-island" />
        <div className="tx-status">
          <span>9:41</span>
          <span className="tx-bars">{[8, 11, 14, 17].map(h => <i key={h} style={{ height: h }} />)}
            <i style={{ width: 28, height: 13, borderRadius: 4, marginLeft: 8, background: "transparent", border: "2px solid #fff" }} /></span>
        </div>
        <div className="tx-head"><div className="tx-ava">S</div><div className="tx-name">StanLead ›</div>
          <div className="tx-clock"><span className="v">0.0</span> s elapsed</div></div>
        <div className="tx-view">
          <div className="tx-inner">
            <div className="tx-day">iMessage · Today</div>
            {thread.map((m, i) => (
              <Bubble key={i} m={m} />
            ))}
          </div>
        </div>
        <div className="tx-compose"><div className="tx-plus">+</div><div className="tx-field" /></div>
      </div>
    </div>
  );
}

function Bubble({ m }: { m: Msg }) {
  return (
    <>
      {m.typing && <div className="tx-typ"><div className="tx-dots"><i /><i /><i /></div></div>}
      <div className={`tx-b ${m.who}`}>
        {m.text.startsWith("Prefer tapping?")
          ? <>Prefer tapping? <span className="tx-link">…/?run=r_…</span></>
          : m.text}
        {m.card && <>
          <div><span className="tx-link">…/card/…</span></div>
          {/* StanLead's reply also says the card shows what she sells; the card view doesn't render offers yet, so the deck leaves that line out. */}
          <div className="tx-card">
            <div className="tx-card-top"><b>Path Card</b><span>You → Jordan → Maya</span><em>vouch by voice</em></div>
            <div className="tx-card-bot">Kay Brooks · Beauty creator</div>
          </div>
        </>}
      </div>
      {m.at !== undefined && !m.noStamp && <div className="tx-t">{m.approx ? `~${Math.round(m.at)}` : fmt(m.at)} s</div>}
    </>
  );
}

const def: SlideDef = {
  id: "text", title: "Text StanLead", steps: 2, dark: true, Slide,
  notes: "No app, no login. Hand a judge the phone: they text StanLead a goal, their link or name, who they know or 'skip', then reply with the numbers of people they know. Watch the clock: the people list comes back at 23.5 seconds.\n\n(click) The path, things to talk about, the forward-ready ask and the Path Card link land at 43.3 seconds from the first text, measured on our test phone with a cached run. Hand over the phone with the StanLead number and say: text it your own goal.",
};
export default def;
