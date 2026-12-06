import { useRef } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, useStepTimeline } from "../deck/timeline";
import { clipWipe, lineRise, rise } from "../deck/motion";
import { Mark } from "../ui/Mark";
import { ask, calls, initials, leads } from "./chat/data";
import "./chat/chat.css";

type El = HTMLElement;
// Offset of `el` inside `anc`, summed up the offsetParent chain (frame px, transforms ignored).
const off = (el: El, anc: El) => {
  let x = 0, y = 0;
  for (let e: El | null = el; e && e !== anc; e = e.offsetParent as El | null) { x += e.offsetLeft; y += e.offsetTop; }
  return { x, y };
};

const PLACEHOLDER = "Ask StanLead…";

// s0: Kay asks the chat panel a question.
// s1: the agent picks its tools, one chip per call (real tool names).
// s2: the calls fold into "Done · 4 steps" and the lead cards land, each with its source.
// s3: Save: the lead lands in her People page, under Leads.
function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const q = gsap.utils.selector(root);
    const one = (s: string) => q(s)[0] as El;
    const r = root.current!;
    const work = one(".ch-work"), field = one(".ch-field"), send = one(".ch-send");
    const chips = q(".ch-step") as El[], dots = q(".ch-step i") as El[], cards = q(".ch-card") as El[];
    const card0 = cards[0], prow = one(".ch-prow");

    // ---- measure: each chip's bottom with the list open, then the cards with it folded ----
    const stepsTop = one(".ch-steps").offsetTop;
    const chipBottom = chips.map(c => stepsTop + c.offsetTop + c.offsetHeight);
    const sumH = one(".ch-sum").offsetHeight;
    work.style.height = `${sumH}px`;
    const c0 = off(card0, r), p0 = off(prow, r);
    const k = card0.offsetWidth / prow.offsetWidth;

    // ---- initial states ----
    gsap.set(work, { height: 0 });
    gsap.set([...chips, ".ch-sum", ".ch-bubble", ...cards, ".ch-k1", ".ch-k2", ".ch-done", ".ch-people", prow], { autoAlpha: 0 });
    gsap.set(send, { opacity: 0.35 });

    // ---- entrance: the headline, the panel, then Kay types and sends ----
    lineRise(tl, one(".ch-h"), 0);
    tl.fromTo(".ch-panel", { y: 44, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, ease: "expo.out" }, 0.1);
    rise(tl, ".ch-k0", 0.3);
    const typed = { v: 0 };
    const draw = () => {
      const n = Math.round(typed.v * ask.length);
      field.textContent = n ? ask.slice(0, n) : PLACEHOLDER;
      field.classList.toggle("empty", !n);
    };
    const T = 0.8, TD = 0.9;
    tl.to(send, { opacity: 1, duration: 0.2, ease: "out" }, T)
      .to(typed, { v: 1, duration: TD, ease: "none", onUpdate: draw }, T)
      .to(typed, { v: 0, duration: 0.01, ease: "none", onUpdate: draw }, T + TD + 0.2)
      .to(send, { opacity: 0.35, duration: 0.2, ease: "out" }, T + TD + 0.2)
      .fromTo(".ch-bubble", { autoAlpha: 0, y: 64 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: "out", immediateRender: false }, T + TD + 0.2);
    tl.addLabel("s0", T + TD + 0.9);

    // Swap the left key line: the old one lifts away as the new one rises.
    const swap = (from: string, to: string | null, at: number) => {
      tl.to(from, { autoAlpha: 0, y: -12, filter: "blur(6px)", duration: 0.45, ease: "out" }, at);
      if (to) tl.fromTo(to, { autoAlpha: 0, y: 16, filter: "blur(8px)" },
        { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.8, ease: "out", immediateRender: false }, at + 0.1);
    };

    // ---- s1: one chip per tool call, in the order the agent made them ----
    const S1 = tl.labels.s0;
    swap(".ch-k0", ".ch-k1", S1);
    const GAP = 0.36;
    chips.forEach((c, i) => {
      const at = S1 + 0.1 + i * GAP;
      tl.to(work, { height: chipBottom[i], duration: 0.4, ease: "inout" }, at)
        .fromTo(c, { autoAlpha: 0, y: 12, filter: "blur(6px)" },
          { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.5, ease: "out", immediateRender: false }, at);
      if (i > 0) tl.to(dots[i - 1], { backgroundColor: "#C9CEDD", duration: 0.3, ease: "out" }, at);
    });
    tl.addLabel("s1", S1 + 0.1 + (chips.length - 1) * GAP + 0.7);

    // ---- s2: the calls fold into one line; the cards, built from their results, land ----
    const S2 = tl.labels.s1;
    swap(".ch-k1", ".ch-k2", S2);
    tl.to(chips, { autoAlpha: 0, duration: 0.25, ease: "out" }, S2)
      .to(work, { height: sumH, duration: 0.5, ease: "inout" }, S2)
      .fromTo(".ch-sum", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4, ease: "out", immediateRender: false }, S2 + 0.2);
    cards.forEach((c, i) => {
      tl.set(c, { autoAlpha: 1 }, S2 + 0.45 + i * 0.12);
      clipWipe(tl, c, null, S2 + 0.45 + i * 0.12, { from: "top", duration: 1.0 });
    });
    tl.addLabel("s2", S2 + 1.7);

    // ---- s3: Save. The card says so, and a copy of it lands in People, under Leads ----
    const S3 = tl.labels.s2;
    tl.to(".ch-k2", { autoAlpha: 0, y: -12, filter: "blur(6px)", duration: 0.45, ease: "out" }, S3)
      .to(".ch-card:first-child .ch-acts", { autoAlpha: 0, duration: 0.25, ease: "out" }, S3)
      .fromTo(".ch-done", { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: "out", immediateRender: false }, S3 + 0.15)
      .to([".ch-me", ".ch-work", cards[1]], { opacity: 0.3, duration: 0.6, ease: "inout" }, S3 + 0.2)
      .fromTo(".ch-people", { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.9, ease: "out", immediateRender: false }, S3 + 0.2)
      .set(prow, { autoAlpha: 1 }, S3 + 0.45)
      .fromTo(prow, { x: c0.x - p0.x, y: c0.y - p0.y, scale: k, opacity: 0 },
        { x: 0, y: 0, scale: 1, opacity: 1, duration: 1.1, ease: "inout", immediateRender: false }, S3 + 0.45)
      .fromTo(".ch-tab.on i", { scaleX: 0 }, { scaleX: 1, duration: 0.6, ease: "inout", immediateRender: false }, S3 + 0.9);
    tl.addLabel("s3", S3 + 1.8);
  });

  return (
    <div ref={root} className="slide ch">
      <h2 className="ch-h">Just <span className="hl">ask.</span></h2>

      <div className="ch-keys">
        <p className="ch-key ch-k0">In Chrome’s side panel, and at /chat.</p>
        <p className="ch-key ch-k1">It picks the tools.</p>
        <p className="ch-key ch-k2">Every card is built from a tool result,<br />never the model’s words.</p>
      </div>

      <div className="ch-panel">
        <header className="ch-top">
          <Mark width={34} />
          <span>StanLead</span>
        </header>
        <div className="ch-thread">
          <div className="ch-me"><div className="ch-bubble">{ask}</div></div>
          <div className="ch-work">
            <div className="ch-sum"><i aria-hidden><svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.3 2.3 4.7-5" /></svg></i>Done · {calls.length} steps<Chev /></div>
            <ol className="ch-steps">
              {calls.map((c, i) => <li key={i} className="ch-step"><i /><b>{c.tool}</b><span>{c.say}</span></li>)}
            </ol>
          </div>
          <div className="ch-cards">
            {leads.map((l, i) => (
              <article key={l.name} className="ch-card">
                <div className="ch-ctop">
                  <span className="ch-av">{initials(l.name)}</span>
                  <div><h3>{l.name}</h3><p>{l.role} · {l.org}</p></div>
                </div>
                <blockquote>“{l.quote}”</blockquote>
                <span className="ch-src"><LinkIcon />{l.host}</span>
                <div className="ch-foot">
                  <div className="ch-acts">
                    <span className="ch-btn pri">Save</span><span className="ch-btn">Know well</span><span className="ch-btn ghost">Dismiss</span>
                  </div>
                  {i === 0 && (
                    <p className="ch-done"><em aria-hidden><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4L18 8" /></svg></em>Saved as someone you want to meet</p>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
        <div className="ch-compose">
          <span className="ch-field empty">{PLACEHOLDER}</span>
          <span className="ch-send" aria-hidden><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6" /></svg></span>
        </div>
      </div>

      <div className="ch-people">
        <h3 className="ch-ph">Your people</h3>
        <nav className="ch-tabs">
          <span className="ch-tab">Goals</span><span className="ch-tab on">Leads<i /></span>
          <span className="ch-tab">Network</span><span className="ch-tab">Add from extension</span>
        </nav>
        <div className="ch-slot">
          <div className="ch-prow">
            <div className="ch-ctop">
              <span className="ch-av">{initials(leads[0].name)}</span>
              <div><h3>{leads[0].name}<span className="ch-pill">Want to meet</span></h3><p>{leads[0].role} · {leads[0].org}</p></div>
            </div>
            <p className="ch-rcpt"><q>{leads[0].quote}</q><span>{leads[0].host} · StanLead found</span></p>
          </div>
        </div>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="ch-ico">
      <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" />
    </svg>
  );
}

function Chev() {
  return <svg viewBox="0 0 24 24" className="ch-chev" aria-hidden><path d="m6 9 6 6 6-6" /></svg>;
}

const def: SlideDef = {
  id: "chat", title: "Just ask", section: "Chat", steps: 4, Slide,
  notes:
    "[s0] Or she just asks. StanLead is a chat in her browser: it lives in the Chrome extension's side panel, and at slash chat in the web app. Kay types one question: who runs creator partnerships at Glow Recipe?\n\n" +
    "[s1] Now it's an agent. On every move the strong model picks one tool and runs it, up to eight a turn. Here it checks the people she's already saved first, finds nobody at Glow Recipe, so it calls web_leads, which searches the web and reads the pages it finds.\n\n" +
    "[s2] Back come people, and each card carries the page that names them in that role. The model never writes a card; the server builds every card from a tool result, so if no page said it, there's no card. Live, one turn asking for casting producers at MrBeast came back with sourced leads in about thirty seconds.\n\n" +
    "[s3] She taps Save, and Maya lands in her People page, under Leads, with the page as her receipt. That's her own CRM: her goals, her leads, and everyone she knows, in one place.\n\n" +
    "[→ next] So the model chooses the moves, and code decides what she gets to see. That split is the whole system.",
};
export default def;
