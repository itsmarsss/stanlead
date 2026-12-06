import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, SplitText, useStepTimeline } from "../deck/timeline";
import { lineRise, rise, clipWipe, focus } from "../deck/motion";
import { ASK_BODY, ASK_GREETING, MEASURED, OPENER } from "./voice/data";

// Slide 4, part 3 of the brief: the AI writes what she says, in her own voice, and code checks
// what it claims about her. Real output from the mock run (voice/data.ts).
// s0 a generic draft (signs off, she never does) · s1 signature: the generic draft fades as her own
// ask writes into a compose field and is sent · s2 an opener draft with an invented detail, flagged ·
// s3 rewritten by the AI, checked again; the measured before/after.

const L = 144;
const SLOT = { left: 896, top: 300, width: 880 };      // the message surface, right 7 columns
const DRAFT = { top: 330, width: 1180 };               // s2/s3 draft surface; s2 sits lower, s3 lifts
const DRAFT_DROP = 50;

const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
const H: CSSProperties = { fontSize: 104, fontWeight: 700, letterSpacing: "-.035em", lineHeight: 0.98, margin: 0 };
const label: CSSProperties = { fontSize: 24, fontWeight: 500, color: "var(--muted)" };
const body: CSSProperties = { fontSize: 34, fontWeight: 500, lineHeight: 1.35, color: "var(--navy)" };
const surface: CSSProperties = { background: "var(--paper)", borderRadius: 24, boxShadow: "var(--ui-shadow)" };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const typed = SplitText.create(".v-type", { type: "words" }).words;
    gsap.set(".v-s3, .v-mine, .v-text-final, .v-ok, .v-sent, .v-stats", { autoAlpha: 0 });
    gsap.set(".v-mid", { y: DRAFT_DROP });

    // s0: a generic draft of the ask to Jordan. It signs off; her own writing never does.
    lineRise(tl, ".v-h1", 0);
    clipWipe(tl, ".v-gen", ".v-gen-in", 0, { duration: 1.0 });
    tl.set(".v-gen", { clipPath: "inset(-120px -120px -120px -120px)" }, 1.0);
    tl.from(".v-strike", { scaleX: 0, transformOrigin: "0 50%", duration: 0.4, ease: "out" }, 0.7)
      .from(".v-lead", { scaleX: 0, transformOrigin: "100% 50%", duration: 0.5, ease: "out" }, 0.7)
      .from(".v-note", { opacity: 0, duration: 0.4, ease: "out" }, 0.9);
    focus(tl, ".v-gen-dim", 0.9, { opacity: 0.3, blur: 0 });
    tl.addLabel("s0");

    // s1: the generic draft fades as her own words write into the compose field, and she sends it.
    tl.to(".v-gen, .v-lead, .v-note", { autoAlpha: 0, duration: 0.45, ease: "power2.in" }, "s0")
      .to(".v-mine", { autoAlpha: 1, duration: 0.6, ease: "out" }, "s0+=0.15");
    tl.fromTo(".v-body2", { autoAlpha: 0, y: 16, filter: "blur(8px)" }, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.8, ease: "out" }, "s0+=1.3")
      .from(".v-greet", { opacity: 0, duration: 0.2, ease: "none" }, "s0+=0.4")
      .from(typed, { opacity: 0, duration: 0.05, stagger: 0.01, ease: "none" }, "s0+=0.5")
      // Sent: the field becomes her bubble.
      .to(".v-send", { autoAlpha: 0, duration: 0.25, ease: "power2.in" }, "s0+=1.15")
      .to(".v-field", { backgroundColor: "#6355FF", borderColor: "#6355FF", color: "#FFFFFF",
        borderBottomRightRadius: 8, duration: 0.45, ease: "inout" }, "s0+=1.15")
      .to(".v-sent", { autoAlpha: 1, duration: 0.35, ease: "out" }, "s0+=1.45")
      .addLabel("s1");

    // s2: an opener draft to Maya; code flags a detail that is on none of her pages.
    tl.to(".v-s1", { autoAlpha: 0, y: -16, duration: 0.4, ease: "power2.in" }, "s1")
      .set(".v-s3", { autoAlpha: 1 }, "s1+=0.4");
    lineRise(tl, ".v-h3", "s1+=0.4");
    clipWipe(tl, ".v-draft", ".v-draft-in", "s1+=0.4", { duration: 1.0 });
    tl.set(".v-draft", { clipPath: "inset(-120px -120px -120px -120px)" }, "s1+=1.4");
    tl.from(".v-bad", { backgroundSize: "0% 100%", duration: 0.5, ease: "inout" }, "s1+=1.1")
      .to(".v-bad", { color: "#D93636", duration: 0.3, ease: "out" }, "s1+=1.1")
      .from(".v-flag-lead", { scaleX: 0, transformOrigin: "0 50%", duration: 0.5, ease: "out" }, "s1+=1.2")
      .from(".v-flag", { opacity: 0, duration: 0.4, ease: "out" }, "s1+=1.35");
    focus(tl, ".v-ctx", "s1+=1.1", { opacity: 0.3, blur: 0 });
    tl.addLabel("s2");

    // s3: the AI rewrites it, code checks again; the draft lifts and the measured before/after arrives.
    tl.from(".v-line", { scaleX: 0, transformOrigin: "0 50%", duration: 0.3, ease: "out" }, "s2")
      .to(".v-bad", { maxWidth: 0, opacity: 0, duration: 0.5, ease: "inout" }, "s2+=0.3")
      .to(".v-flag, .v-flag-lead, .v-no", { autoAlpha: 0, duration: 0.3, ease: "power2.in" }, "s2+=0.3")
      .to(".v-ctx", { opacity: 1, filter: "blur(0px)", duration: 0.5, ease: "inout" }, "s2+=0.3")
      .set(".v-text-draft", { autoAlpha: 0 }, "s2+=0.8")
      .set(".v-text-final", { autoAlpha: 1 }, "s2+=0.8")
      .to(".v-mid", { y: 0, duration: 0.9, ease: "power2.inOut" }, "s2+=0.6")
      .to(".v-ok", { autoAlpha: 1, duration: 0.4, ease: "out" }, "s2+=0.8")
      .set(".v-stats", { autoAlpha: 1 }, "s2+=1.0");
    rise(tl, ".v-stat", "s2+=1.0", { stagger: 0.06 });
    focus(tl, ".v-draft-in", "s2+=1.1", { opacity: 0.45, blur: 0 });
    tl.addLabel("s3");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="example-tag">Example · names are illustrative</div>

      {/* s1 + s2: the ask to Jordan */}
      <div className="v-s1">
        <h2 className="v-h1" style={abs({ ...H, left: L, top: 150, width: 700 })}>
          The ask,<br />in <span className="hl">her voice.</span>
        </h2>
        <div className="v-body2" style={abs({ ...body, left: L, top: 430, width: 620, color: "var(--muted)" })}>
          She sends it herself.
        </div>

        {/* Generic draft */}
        <div className="v-gen" style={abs({ ...surface, ...SLOT, overflow: "hidden" })}>
          <div className="v-gen-in" style={{ padding: "36px 48px 44px", transformOrigin: "50% 0" }}>
            <div className="v-gen-dim" style={label}>Generic draft</div>
            <div className="v-gen-dim" style={{ ...body, fontSize: 32, marginTop: 28 }}>Hi Jordan,</div>
            <div className="v-gen-dim" style={{ display: "grid", gap: 20, margin: "30px 0 34px" }}>
              {[100, 94, 97, 88, 62].map((w, i) => (
                <div key={i} style={{ height: 16, width: `${w}%`, borderRadius: 8, background: "#EEF0F6" }} />
              ))}
            </div>
            <div style={{ ...body, fontSize: 32 }}>
              <span style={{ position: "relative", display: "inline-block", color: "var(--navy)", fontSize: 40, fontWeight: 600 }}>
                Thanks, Kay
                <span className="v-strike" style={{ position: "absolute", left: -4, right: -4, top: "54%", height: 3, background: "var(--no)", borderRadius: 2 }} />
              </span>
            </div>
          </div>
        </div>
        {/* Callout: hairline leader from the sign-off to a label in the left column */}
        <div className="v-lead" style={abs({ left: 500, top: 683, width: 420, height: 1.5, background: "var(--no)" })} />
        <div className="v-note" style={abs({ left: L, top: 658, width: 290, whiteSpace: "nowrap", fontSize: 36, fontWeight: 600, color: "#D93636" })}>
          She never signs off.
        </div>

        {/* Her voice: a compose field that writes, then sends */}
        <div className="v-mine" style={abs({ ...surface, ...SLOT, padding: "28px 40px 34px" })}>
          <div style={{ textAlign: "center", fontSize: 26, fontWeight: 600, color: "var(--navy)" }}>Jordan Park</div>
          <div style={{ height: 1, background: "rgb(19 31 96 / .1)", margin: "22px -40px 30px" }} />
          <div style={{ display: "flex", alignItems: "flex-end", gap: 14 }}>
            <p className="v-field" style={{ flex: 1, margin: 0, fontSize: 30, lineHeight: 1.4, fontWeight: 500, color: "var(--navy)",
              border: "1.5px solid #DCDFEA", borderRadius: 24, padding: "18px 26px", background: "var(--paper)" }}>
              <span className="v-greet">{ASK_GREETING}</span> <span className="v-type">{ASK_BODY}</span>
            </p>
            <svg className="v-send" width="52" height="52" viewBox="0 0 52 52" aria-hidden style={{ flex: "0 0 auto" }}>
              <circle cx="26" cy="26" r="26" fill="#6355FF" />
              <path d="M26 36V17M18 24.5l8-8 8 8" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <div className="v-sent" style={{ ...label, fontSize: 22, textAlign: "right", marginTop: 10, marginRight: 66 }}>Delivered</div>
        </div>
      </div>

      {/* s3 + s4: the opener to Maya */}
      <div className="v-s3">
        <h2 className="v-h3" style={abs({ ...H, left: L, top: 150, whiteSpace: "nowrap" })}>
          <span className="hl">Checked</span> before she sees it.
        </h2>
        <div className="v-mid" style={abs({ left: 0, top: 0, width: 1920, height: 0 })}>
          <div className="v-draft" style={abs({ ...surface, left: L, top: DRAFT.top, width: DRAFT.width, overflow: "hidden" })}>
            <div className="v-draft-in" style={{ padding: "32px 48px 40px", transformOrigin: "50% 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", ...label }}>
                <span>Opener to Maya · example draft</span>
                <span style={{ position: "relative" }}>
                  <span className="v-no" style={{ color: "#D93636", fontWeight: 600 }}>1 problem</span>
                  <span className="v-ok" style={{ position: "absolute", right: 0, top: 0, whiteSpace: "nowrap", color: "var(--ok)", fontWeight: 600 }}>Passes the checks</span>
                </span>
              </div>
              <div style={{ position: "relative", marginTop: 20 }}>
                <p className="v-text-draft" style={para}>
                  <span className="v-ctx">{OPENER.before}</span>
                  <span className="v-bad" style={{ position: "relative", display: "inline-block", verticalAlign: "top", whiteSpace: "pre",
                    maxWidth: 800, overflow: "hidden", fontWeight: 600, color: "var(--navy)",
                    backgroundImage: "linear-gradient(rgb(255 80 80 / .14), rgb(255 80 80 / .14))", backgroundRepeat: "no-repeat",
                    backgroundSize: "100% 100%", borderRadius: 6 }}>
                    {OPENER.invented}
                    <span className="v-line" style={{ position: "absolute", left: 8, right: 4, top: "54%", height: 3, background: "var(--no)", borderRadius: 2 }} />
                  </span>
                  <span className="v-ctx">{OPENER.after}</span>
                </p>
                <p className="v-text-final" style={{ ...para, position: "absolute", left: 0, top: 0, right: 0 }}>{OPENER.before + OPENER.after}</p>
              </div>
            </div>
          </div>
          {/* Callout to the right of the draft */}
          <div className="v-flag-lead" style={abs({ left: L + DRAFT.width, top: DRAFT.top + 150, width: 56, height: 1, background: "var(--no)" })} />
          <div className="v-flag" style={abs({ left: L + DRAFT.width + 72, top: DRAFT.top + 128, width: 1776 - (L + DRAFT.width + 72),
            fontSize: 36, fontWeight: 600, lineHeight: 1.25, color: "#D93636" })}>
            Invented. On none of her pages.
          </div>
        </div>
        <div className="v-stats" style={abs({ left: L, top: 750, width: 1632 })}>
          <Stat left={0} big={<>{MEASURED.openersBefore} <Arrow /> <span className="hl">{MEASURED.openersAfter}</span></>} sub="words per opener" />
          <Stat left={760} big={<>0 <Arrow /> <span className="hl">4</span></>} sub="of 4 drafts pass the checks" />
          <div className="v-stat" style={abs({ ...label, left: 1180, top: 14, width: 452 })}>4 drafts, 2 test creators, before → after the checks.</div>
        </div>
      </div>
    </div>
  );
}

const para: CSSProperties = { fontSize: 36, lineHeight: 1.42, fontWeight: 500, margin: 0, color: "var(--navy)" };

function Arrow() {
  return <span style={{ color: "var(--muted)", fontWeight: 500 }}>→</span>;
}

function Stat({ left, big, sub }: { left: number; big: ReactNode; sub: string }) {
  return (
    <div className="v-stat" style={abs({ left, top: 0 })}>
      <div style={{ fontSize: 80, fontWeight: 700, letterSpacing: "-.035em", lineHeight: 1, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{big}</div>
      <div style={{ ...label, marginTop: 16 }}>{sub}</div>
    </div>
  );
}

const def: SlideDef = {
  id: "voice",
  title: "In her voice",
  section: "In her voice",
  steps: 4,
  notes: [
    "[s0] Part three of the brief: what she actually says. Here's her ask to her friend Jordan the way a template writes it: same note for everyone, and it signs off \"Thanks, Kay.\" Kay never signs off.",
    "[s1] So the AI learns her voice from her own Stan page and posts, and writes the ask the way she'd write it. This is the real output from our example run. She sends it herself; StanLead never sends anything.",
    "[s2] The AI writes; code checks what it says about her. In this example draft the AI added that her audience is mostly college students in Toronto. That's on none of her pages, so code flags it.",
    "[s3] The AI rewrites it once and code checks again. If an invented claim about her audience or history survives, code cuts that sentence before she sees it, and offers and prices are checked against her store. Across 4 drafts on 2 test creators, openers went from 91 to 114 words down to 49 to 58, and all 4 now pass the checks, up from none.",
    "[→ next] Same rule for the people we put on her map: the model proposes, and code decides.",
  ].join("\n\n"),
  Slide,
};
export default def;
