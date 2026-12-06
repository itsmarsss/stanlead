import { useEffect, useRef, useState } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, SplitText, useStepTimeline } from "../deck/timeline";
import { live } from "../content/numbers";
import { thread, rows, type Msg } from "./text/thread";
import { QrPlaceholder } from "./text/QrPlaceholder";
import "./text/text.css";

const TYP_H = 66;            // open height of a typing-dots row
const fmt = (v: number) => v.toFixed(1);

// s0: the thread plays (≈8 s of animation for the first 30 real seconds), the clock running.
// s1: the result lands, the clock hits 43.3 s, the big counter and the QR placeholder come in.
function Slide({ step }: SlideProps) {
  // The thread's scroll targets are measured from bubble sizes, so if the slide mounts before the
  // web fonts load (a cold reload straight onto this slide), rebuild once they have.
  const [fontsOk, setFontsOk] = useState(() => document.fonts.status === "loaded");
  useEffect(() => { if (!fontsOk) document.fonts.ready.then(() => setFontsOk(true)); }, [fontsOk]);
  return <Thread key={fontsOk ? "f" : "x"} step={step} />;
}

function Thread({ step }: SlideProps) {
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

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const el = <T extends Element = HTMLElement>(s: string) => q(s)[0] as unknown as T;
    const inner = el(".tx-inner"), view = el(".tx-view"), field = el(".tx-field");
    const bubbles = q(".tx-b") as HTMLElement[];
    const typs = q(".tx-typ") as HTMLElement[];
    const stamps = q(".tx-t") as HTMLElement[];
    const rowEls = q(".tx-rowin") as HTMLElement[];

    // Idle float + entrance.
    if (!reducedMotion()) gsap.to(q(".tx-float"), { y: -14, duration: 3.2, ease: "sine.inOut", yoyo: true, repeat: -1 });
    const split = SplitText.create(q(".tx-h"), { type: "lines,words", mask: "lines" });
    tl.from(q(".tx-k"), { y: 20, autoAlpha: 0, duration: 0.5 }, 0)
      .from(split.words, { yPercent: 115, duration: 0.8, stagger: 0.06, ease: "power4.out" }, 0.05)
      .from(q(".tx-rows-k, .tx-row"), { y: 26, autoAlpha: 0, stagger: 0.06, duration: 0.6 }, 0.35)
      .from(q(".tx-tilt"), { y: 120, rotateY: -38, rotateX: 14, autoAlpha: 0, duration: 1.1, ease: "power4.out" }, 0.1)
      .from(q(".tx-glow"), { autoAlpha: 0, scale: 0.6, duration: 1.2 }, 0.1)
      .from(q(".tx-clock"), { autoAlpha: 0, x: 30, duration: 0.5, ease: "back.out(2)" }, 0.8)
      .from(q(".tx-foot"), { autoAlpha: 0, duration: 0.6 }, 0.8);

    // Hidden until they land.
    tl.set(stamps, { autoAlpha: 0 }, 0);

    // Targets are read when each tween first renders (after the fonts settle), not at build.
    const scroll = (bottom: () => number, at: number) =>
      tl.to(inner, { y: () => Math.min(0, view.clientHeight - bottom() - 20), duration: 0.45, ease: "power3.out" }, at);

    clock.v = 0; num.v = 0;
    let lastAnim = 0, lastReal = 0;
    const clockTo = (real: number, at: number) => {
      if (real > lastReal) tl.to(clock, { v: real, duration: Math.max(0.05, at - lastAnim), ease: "none" }, lastAnim);
      lastAnim = at; lastReal = real;
    };

    let at = 0.9, ti = 0, si = 0;
    const play = (m: Msg, i: number, s1: boolean) => {
      const b = bubbles[i];
      let typ: HTMLElement | undefined;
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
        const t = typ = typs[ti++];
        tl.to(t, { height: TYP_H, duration: 0.22, ease: "power2.out" }, at);
        scroll(() => t.offsetTop + TYP_H, at);
        const gap = m.at !== undefined ? m.at - lastReal : 0;
        const wait = s1 ? 0.75 : Math.min(1.3, 0.32 + gap * 0.05);
        if (m.at !== undefined) clockTo(m.at, at + wait);
        at += wait;
        tl.to(t, { height: 0, duration: 0.15, ease: "power2.in" }, at);
      } else if (m.at !== undefined) {
        clockTo(m.at, at);
      }
      tl.from(b, { scale: 0.55, autoAlpha: 0, y: 18, duration: 0.55, ease: "back.out(1.9)" }, at);
      if (m.at !== undefined) tl.to(stamps[si++], { autoAlpha: 1, duration: 0.3 }, at + 0.2);
      const stamp = m.at !== undefined ? 28 : 0;
      // Measured from the dots row (whose own height is animating): a bubble sits 6px below it.
      scroll(() => (typ ? typ.offsetTop + 6 : b.offsetTop) + b.offsetHeight + stamp, at);
      at += m.who === "me" ? 0.26 : s1 ? 0.2 : 0.3;
    };

    thread.forEach((m, i) => { if (m.step === 0) play(m, i, false); });
    tl.addLabel("s0", at + 0.25);

    // s1: the result lands; the left side swaps to the 43.3 s stat.
    at = tl.labels.s0 + 0.05;
    const s1Start = at;
    lastAnim = s1Start;
    thread.forEach((m, i) => { if (m.step === 1) play(m, i, true); });
    tl.to(q(".tx-rows"), { autoAlpha: 0, y: -30, duration: 0.4, ease: "power2.in" }, s1Start)
      .from(q(".tx-stat"), { autoAlpha: 0, duration: 0.01 }, s1Start + 0.35)
      .from(q(".tx-num"), { y: 50, scale: 0.9, autoAlpha: 0, duration: 0.7, ease: "power4.out" }, s1Start + 0.35)
      .to(num, { v: live.textBridgeSecs, duration: lastAnim - s1Start - 0.35, ease: "power2.out" }, s1Start + 0.35)
      .from(q(".tx-statl, .tx-statf"), { y: 20, autoAlpha: 0, stagger: 0.08, duration: 0.5 }, s1Start + 0.6)
      .from(q(".tx-qrwrap"), { scale: 0.7, rotate: -6, autoAlpha: 0, duration: 0.8, ease: "back.out(1.7)" }, s1Start + 0.8)
      .fromTo(q(".tx-clock"), { scale: 1 }, { scale: 1.12, duration: 0.18, yoyo: true, repeat: 1, ease: "power2.out" }, lastAnim)
      .to(q(".tx-clock"), { borderColor: "#30FFB4", boxShadow: "0 12px 40px rgb(0 0 0 / .45), 0 0 50px rgb(48 255 180 / .55)", duration: 0.3 }, lastAnim);
    tl.addLabel("s1", Math.max(at, lastAnim + 0.4));
  });

  return (
    <div ref={root} className="slide dark">
      <div className="tx-left">
        <div className="kicker tx-k">The judge participates</div>
        <h2 className="h1 tx-h">No app.<br /><span className="hl">Just text it.</span></h2>

        <div className="tx-rows">
          <div className="tx-rows-k">You text Bridge</div>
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
            <div className="tx-statf">measured: sim, warm cache</div>
          </div>
          <div className="tx-qrwrap">
            <QrPlaceholder size={250} />
            <div className="tx-qrcap">try it now</div>
          </div>
        </div>
      </div>

      <div className="tx-stage">
        <div className="tx-glow" />
        <div className="tx-float" style={{ position: "absolute", inset: 0 }}>
          <div className="tx-tilt">
            <Phone />
            <div className="tx-clock">
              <span className="l">since first text</span>
              <span className="dot" /><span className="v">0.0</span><span className="s">s</span>
            </div>
          </div>
        </div>
      </div>

      <div className="tx-foot">
        Example thread: goal and names are fictional; Bridge's replies are its real copy.
        Times are the measured sim run (warm cache); the “who you know” question was added after it.
      </div>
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
        <div className="tx-head"><div className="tx-ava">B</div><div className="tx-name">Bridge ›</div></div>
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
          {" "}<span className="tx-link">…/card/…</span>
          <div className="tx-card">
            <div className="tx-card-top"><b>Path Card</b><span>You → Lena → Dana</span><em>vouch by voice</em></div>
            <div className="tx-card-bot">Riley Moss · The Latecomers</div>
          </div>
        </>}
      </div>
      {m.at !== undefined && <div className="tx-t">{m.approx ? `~${Math.round(m.at)}` : fmt(m.at)} s</div>}
    </>
  );
}

const def: SlideDef = {
  id: "text", title: "Text Bridge", steps: 2, dark: true, Slide,
  notes: "No app, no login. Hand a judge the phone: they text Bridge a goal, their link or name, who they know or 'skip', then reply with the numbers of people they know. Watch the clock: the people list comes back at 23.5 seconds.\n\n(click) The path, things to talk about, the forward-ready ask and the Path Card link land at 43.3 seconds from the first text, measured on the sim with a warm cache. Go ahead, try it: scan the code and text it your own goal.",
};
export default def;
