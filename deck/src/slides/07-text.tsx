import { useEffect, useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { lineRise } from "../deck/motion";
import { live } from "../content/numbers";
import { Bubble, LinkPreview, Messages, Phone, Receipt, Stamp } from "../ui/Phone";
import { A, B, D, initials, receipts } from "./card/data";
import { marks, thread } from "./text/thread";
import "./text/text.css";

const PW = 430;                 // phone width on the slide (the shared phone's reference size)
const TW = 86, TH = 58;         // the typing bubble (matches .ph-dots)
const ROW = 80;                 // timeline row pitch
const SHEET_TOP = 64, BAND = 206;
const LAST_ME = thread.reduce((n, m, i) => (m.who === "me" && m.step === 0 ? i : n), -1);   // "Delivered" goes under it

type El = HTMLElement;
// Offset of `el` inside `anc`, summed up the offsetParent chain (layout px, transforms ignored).
const off = (el: El, anc: El) => {
  let x = 0, y = 0;
  for (let e: El | null = el; e && e !== anc; e = e.offsetParent as El | null) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y };
};

// s0: the thread plays like real iMessage; the timeline on the left lights each measured reply.
// s1: the Path Card link lands at 43.3 s and opens into the card; the left resolves to the stat.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  const sent = thread.filter(m => m.who === "me");
  const typed = useRef(sent.map(() => ({ v: 0 }))).current;   // 0–1 typing in the field, 2 = sent

  // The compose field is drawn from its proxies every frame (a reduced-motion jump skips callbacks).
  useEffect(() => {
    let last = "";
    const draw = () => {
      const f = root.current?.querySelector(".ph-field-t");
      if (!f) return;
      let s = "";
      typed.forEach((p, i) => { if (p.v > 0 && p.v <= 1) s = sent[i].text.slice(0, Math.round(p.v * sent[i].text.length)); });
      if (s === last) return;
      last = s;
      // Like a real field, the start scrolls away once the text is wider than the field.
      f.textContent = s;
      for (let t = s; f.scrollWidth > f.clientWidth && t.length > 1; ) { t = t.slice(1); f.textContent = "…" + t; }
    };
    gsap.ticker.add(draw);
    return () => gsap.ticker.remove(draw);
  }, [typed, sent]);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const one = (s: string) => q(s)[0] as El;
    const screen = one(".ph-screen"), view = one(".ph-msgs-view"), inner = one(".ph-msgs-inner");
    const items = q(".tx-item") as El[];
    const preview = one(".tx-link"), left = one(".tx-left");
    const dots = q(".tx-dot") as El[], times = q(".tx-time") as El[], labels = q(".tx-lab") as El[];

    // ---- measure the final layout before anything is hidden or shrunk ----
    const viewH = view.clientHeight;
    const geo = items.map(e => ({ top: e.offsetTop, h: e.offsetHeight, w: e.offsetWidth }));
    const pv = { top: preview.offsetTop, h: preview.offsetHeight };
    const receipt = one(".tx-receipt");
    const rc = { top: receipt.offsetTop, h: receipt.offsetHeight };
    const small = one(".tx-row:last-child .tx-tv"), hero = one(".tx-hero");
    const sOff = off(small, left), hOff = off(hero, left);
    const k = parseFloat(getComputedStyle(small).fontSize) / parseFloat(getComputedStyle(hero.querySelector(".n")!).fontSize);
    const scrW = screen.clientWidth, scrH = screen.clientHeight;

    // ---- initial states ----
    items.forEach((e, i) => {
      if (thread[i].who === "lead") {
        gsap.set(e.querySelector(".ph-b-txt"), { width: geo[i].w, opacity: 0 });
        gsap.set(e, { width: TW, height: TH });
      }
    });
    gsap.set([...items, preview, receipt, ".tx-sheet", ".tx-hero", ".tx-hero-l"], { autoAlpha: 0 });

    // ---- scrolling: keep `bottom` (px in the thread) just above the compose bar ----
    let y = 0;
    const shown: { e: El; top: number }[] = [{ e: one(".ph-stamp"), top: 0 }];
    const scroll = (bottom: number, at: number, dur: number, ease: string) => {
      const to = Math.min(0, viewH - bottom - 14);
      if (to !== y) tl.to(inner, { y: to, duration: dur, ease }, at);
      // Anything whose top would be cut off fades out, so no line rests half-clipped.
      for (let i = shown.length - 1; i >= 0; i--) if (shown[i].top + to < 0) {
        tl.to(shown[i].e, { autoAlpha: 0, duration: 0.3, ease: "power1.out" }, at);
        shown.splice(i, 1);
      }
      const from = y; y = to;
      return from;
    };

    // ---- the timeline on the left ----
    let filled = 0;
    const fillTo = (mark: number, at: number, dur: number) => {
      if (mark * ROW === filled) return;
      tl.to(".tx-fill", { height: mark * ROW, duration: dur, ease: "inout" }, at);
      filled = mark * ROW;
    };
    const light = (mark: number, at: number) => {
      tl.to(dots[mark], { backgroundColor: "#6355FF", borderColor: "#6355FF", duration: 0.45, ease: "out" }, at)
        .to([times[mark], labels[mark]], { color: "#131F60", duration: 0.45, ease: "out" }, at);
    };

    // ---- entrance ----
    lineRise(tl, q(".tx-h")[0], 0);
    tl.fromTo(".tx-phonewrap", { y: 44, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, ease: "expo.out" }, 0)
      .fromTo(".tx-axis", { scaleY: 0 }, { scaleY: 1, duration: 1.0, ease: "inout" }, 0.3)
      .fromTo(".tx-row", { y: 16, opacity: 0, filter: "blur(8px)" },
        { y: 0, opacity: 1, filter: "blur(0px)", duration: 0.8, stagger: 0.06, ease: "out" }, 0.3)
      .fromTo(".tx-cav", { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.8, ease: "out" }, 0.3);

    // ---- the thread ----
    let at = 1.0, si = 0;
    const WAIT = [0.4, 0.4, 0.75, 0.4, 0.5];       // typing time per mark: longer where real time was longer

    const sendMe = (i: number) => {
      const g = geo[i], e = items[i], p = typed[si++];
      const dur = Math.min(0.42, 0.2 + sent[si - 1].text.length * 0.005);
      tl.to(p, { v: 1, duration: dur, ease: "none" }, at);
      at += dur + 0.1;
      tl.set(p, { v: 2 }, at);
      // iOS send: the bubble rises out of the compose bar and settles as the thread scrolls.
      const bottom = i === LAST_ME ? rc.top + rc.h : g.top + g.h;
      const from = scroll(bottom, at, 0.6, "out");
      tl.set(e, { autoAlpha: 1 }, at)
        .fromTo(e, { y: viewH + 6 - (g.top + from) }, { y: 0, duration: 0.6, ease: "out", immediateRender: false }, at);
      shown.push({ e, top: g.top });
      if (i === LAST_ME) {
        tl.to(receipt, { autoAlpha: 1, duration: 0.4 }, at + 0.4);
        shown.push({ e: receipt, top: rc.top });
      }
      at += 0.5;
    };

    const reply = (i: number) => {
      const g = geo[i], e = items[i], m = thread[i].mark;
      const wait = m === undefined ? 0.4 : WAIT[m];
      // The typing bubble slides in at the bottom, its dots pulsing while StanLead "types".
      tl.fromTo(e, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.4, immediateRender: false }, at)
        .fromTo(e.querySelectorAll(".ph-dots i"), { opacity: 0.35 },
          { opacity: 0.9, duration: 0.2, stagger: 0.1, repeat: 1, yoyo: true, ease: "inout", immediateRender: false }, at + 0.05);
      scroll(g.top + TH, at, 0.4, "out");
      if (m !== undefined && m > 0) fillTo(m, at, wait + 0.1);
      at += wait;
      // …and grows into the message, the thread scrolling with it so its bottom stays put.
      const G = g.h > 120 ? 0.65 : 0.55;
      tl.to(e, { width: g.w, height: g.h, duration: G, ease: "inout" }, at)
        .to(e.querySelector(".ph-dots"), { opacity: 0, duration: 0.18, ease: "power1.out" }, at)
        .fromTo(e.querySelector(".ph-b-txt"), { opacity: 0, filter: "blur(6px)" },
          { opacity: 1, filter: "blur(0px)", duration: 0.45, ease: "out", immediateRender: false }, at + 0.18);
      scroll(g.top + g.h, at, G, "inout");
      shown.push({ e, top: g.top });
      if (m !== undefined) light(m, at + 0.15);
      at += G + 0.3;
    };

    thread.forEach((m, i) => { if (m.step === 0) (m.who === "me" ? sendMe : reply)(i); });
    tl.addLabel("s0", at);

    // ---- s1: the Path Card link lands at 43.3 s and opens ----
    const S = at;
    thread.forEach((m, i) => { if (m.step === 1) reply(i); });
    const pAt = S + 0.85;
    scroll(pv.top + pv.h, pAt, 0.6, "out");
    tl.fromTo(preview, { autoAlpha: 0, y: 22, filter: "blur(6px)" },
      { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.6, ease: "out", immediateRender: false }, pAt);

    // The link preview opens into the card: one surface, its frame tweened from the preview's
    // rect to a sheet; the band grows, the preview's caption fades, the card's body arrives.
    const O = S + 1.4, OD = 0.9;
    const vOff = off(view, screen);
    const start = { top: vOff.y + pv.top + y, left: vOff.x + preview.offsetLeft, width: preview.offsetWidth, height: pv.h };
    tl.set(".tx-sheet", { autoAlpha: 1, ...start, borderRadius: 20 }, O)
      .set(preview, { autoAlpha: 0 }, O)
      .to(".tx-sheet", { top: SHEET_TOP, left: 0, width: scrW, height: scrH - SHEET_TOP + 40, borderRadius: 30,
        backgroundColor: "#FFFFFF", duration: OD, ease: "drawer" }, O)
      .to(".tx-sheet-band", { height: BAND, duration: OD, ease: "drawer" }, O)
      .to(".tx-sheet .tx-art", { scale: 1.22, duration: OD, ease: "drawer" }, O)
      .to(".tx-sheet-meta", { opacity: 0, duration: 0.25, ease: "power1.out" }, O)
      .to(".tx-under", { scale: 0.92, borderRadius: 34, opacity: 0.3, duration: OD, ease: "drawer" }, O)
      .to(".tx .ph-status", { color: "#FFFFFF", duration: 0.4, ease: "inout" }, O + 0.25)
      .fromTo(".tx-grab", { opacity: 0 }, { opacity: 1, duration: 0.4, immediateRender: false }, O + 0.5)
      .fromTo(".tx-sheet-body > *", { y: 18, opacity: 0, filter: "blur(6px)" },
        { y: 0, opacity: 1, filter: "blur(0px)", duration: 0.7, stagger: 0.06, ease: "out", immediateRender: false }, O + 0.5);

    // The left side resolves: the timeline clears and its 43.3 s grows into the stat.
    const L = S + 1.2;
    tl.to([".tx-axis", ".tx-dot", ".tx-lab", ...times.slice(0, -1)], { autoAlpha: 0, y: -8, filter: "blur(6px)", duration: 0.45, stagger: 0.02, ease: "out" }, L)
      .to(small, { opacity: 0, duration: 0.2, ease: "power1.out" }, L + 0.1)
      .set(hero, { autoAlpha: 1 }, L + 0.1)
      .fromTo(hero, { x: sOff.x - hOff.x, y: sOff.y - hOff.y, scale: k, opacity: 0 },
        { x: 0, y: 0, scale: 1, opacity: 1, duration: 1.0, ease: "inout", immediateRender: false }, L + 0.1)
      .to(".tx-cav", { y: -92, duration: 1.0, ease: "inout" }, L + 0.1)
      .fromTo(".tx-hero-l", { autoAlpha: 0, y: 16, filter: "blur(6px)" },
        { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.7, immediateRender: false }, L + 0.75);
    tl.addLabel("s1", Math.max(tl.duration(), O + OD + 0.4));
  });

  return (
    <div ref={root} className="slide tx">
      <div className="tx-left">
        <h2 className="tx-h">No app. Text it a goal,<br /><span className="hl">get a path back.</span></h2>

        <div className="tx-tl">
          <div className="tx-axis"><i className="tx-fill" /></div>
          {marks.map((m, i) => (
            <div key={i} className="tx-row" style={{ top: i * ROW }}>
              <span className="tx-time"><span className="tx-tv">{m.time}</span></span>
              <i className="tx-dot" />
              <span className="tx-lab">{m.label}</span>
            </div>
          ))}
        </div>

        <div className="tx-hero"><span className="n">{live.textBridgeSecs}</span><span className="u">s</span></div>
        <div className="tx-hero-l">first text <span>→</span> Path Card link</div>
        <div className="tx-cav">Measured on a test run · simulated phone, cached</div>
      </div>

      <div className="tx-phonewrap">
        <Phone width={PW}>
          <div className="tx-under">
            <Messages name="StanLead" initials="SL">
              <Stamp />
              {thread.map((m, i) => (
                <Item key={i} i={i} />
              ))}
              <LinkPreview className="tx-link" image={<Art />} title={<>Path Card · You → {B.first} → {D.first}</>} site="StanLead" />
            </Messages>
          </div>
          <div className="tx-sheet">
            <div className="tx-sheet-band"><i className="tx-grab" /><Art /></div>
            <div className="tx-sheet-meta">
              <div className="ph-link-title">Path Card · You → {B.first} → {D.first}</div>
              <div className="ph-link-site">StanLead</div>
            </div>
            <CardBody />
          </div>
        </Phone>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

function Item({ i }: { i: number }) {
  const m = thread[i];
  return (
    <>
      <Bubble from={m.who === "me" ? "me" : "them"} typing={m.who === "lead"} className="tx-item">
        {m.text}
      </Bubble>
      {i === LAST_ME && <Receipt className="tx-receipt" />}
    </>
  );
}

// The preview image: You → Jordan → Maya on a flat Stan purple band.
function Art() {
  return (
    <div className="tx-art">
      <i className="k">{initials(A.name)}</i><b /><i>{initials(B.name)}</i><b /><i className="d">{initials(D.name)}</i>
    </div>
  );
}

// The opened card, echoing slide 8's Path Card: who's asking, and how you're connected.
function CardBody() {
  return (
    <div className="tx-sheet-body">
      <div className="tx-c-title">{`${A.first} is asking for an intro to ${D.name} `}<span>({D.org})</span></div>
      <div className="tx-c-sec">How you're connected</div>
      <div className="tx-c-chain">
        <div className="tx-c-node">
          <div className="tx-c-rail"><i className="tx-c-av k">{initials(A.name)}</i><b /></div>
          <div><div className="tx-c-nm">{A.name}</div><div className="tx-c-sub">She knows {B.first}</div></div>
        </div>
        <div className="tx-c-node">
          <div className="tx-c-rail"><i className="tx-c-av">{initials(B.name)}</i><b /></div>
          <div><div className="tx-c-nm">{B.name}</div>
            <div className="tx-c-src"><em aria-hidden><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4L18 8" /></svg></em>
              <span>{receipts.map(r => <span key={r}>{r}</span>)}</span></div></div>
        </div>
        <div className="tx-c-node">
          <div className="tx-c-rail"><i className="tx-c-av d">{initials(D.name)}</i></div>
          <div><div className="tx-c-nm">{D.name}</div><div className="tx-c-sub">{D.org}</div></div>
        </div>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "text", title: "Text StanLead", section: "Text StanLead", steps: 2, Slide,
  notes: "No app, no login: you text StanLead a goal and who you are, it asks who you already know, and it texts back. The times on the left were measured on one test run (simulated phone, cached; the names are our example): the people around the brand contact came back at 23.5 seconds, and she replies with the number of the one she knows.\n\n(click) At 43.3 seconds from her first text, the path, things to talk about, the ask and the Path Card link have all landed; she taps the link and the card opens, ready to send to Jordan. That time is from our simulated phone on a cached run; a judge's own cold run takes about a minute, so set that expectation before handing it over. Hand over the phone with the StanLead number and say: text it your own goal.",
};
export default def;
