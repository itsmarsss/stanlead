import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, SplitText, useStepTimeline } from "../deck/timeline";
import { lineRise, rise, clipWipe } from "../deck/motion";
import { ASK_BODY, ASK_GREETING, MEASURED, OPENER, POINTS } from "./voice/data";

// Slide 4, part 3 of the brief: what StanLead gives her to say, in her own voice, and how code
// keeps the writing honest. Real output from the mock run (voice/data.ts).
// s0 two things to talk about, each from a page · s1 a generic draft (signs off, she never does) ·
// s2 signature: the generic draft fades as her own ask writes into a compose field and is sent ·
// s3 an opener draft with an invented detail, flagged · s4 rewritten, checked again; the measured before/after.

const L = 144;
const SLOT = { left: 896, top: 300, width: 880 };      // the message surface, right 7 columns
const DRAFT = { top: 330, width: 1180 };               // s3/s4 draft surface; s3 sits lower, s4 lifts
const DRAFT_DROP = 70;

const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
const H: CSSProperties = { fontSize: 104, fontWeight: 700, letterSpacing: "-.035em", lineHeight: 0.98, margin: 0 };
const label: CSSProperties = { fontSize: 24, fontWeight: 500, color: "var(--muted)" };
const body: CSSProperties = { fontSize: 34, fontWeight: 500, lineHeight: 1.35, color: "var(--navy)" };
const surface: CSSProperties = { background: "var(--paper)", borderRadius: 24, boxShadow: "var(--ui-shadow)" };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const typed = SplitText.create(".v-type", { type: "words" }).words;
    gsap.set(".v-s1, .v-s3, .v-mine, .v-text-final, .v-pass, .v-ok, .v-sent, .v-stats", { autoAlpha: 0 });
    gsap.set(".v-mid", { y: DRAFT_DROP });

    // s0: the claim, and two things to bring up with Maya, each from a page she can open.
    lineRise(tl, ".v-h0", 0);
    rise(tl, ".v-item, .v-cap0", 0.1, { stagger: 0.06 });
    tl.from(".v-rule0", { scaleX: 0, transformOrigin: "0 50%", duration: 0.9, ease: "out", stagger: 0.06 }, 0.1)
      .addLabel("s0");

    // s1: a generic draft of the ask to Jordan. It signs off; her own writing never does.
    tl.to(".v-s0", { autoAlpha: 0, y: -16, duration: 0.4, ease: "power2.in" }, "s0")
      .set(".v-s1", { autoAlpha: 1 }, "s0+=0.4");
    lineRise(tl, ".v-h1", "s0+=0.4");
    clipWipe(tl, ".v-gen", ".v-gen-in", "s0+=0.4", { duration: 1.0 });
    tl.set(".v-gen", { clipPath: "inset(-120px -120px -120px -120px)" }, "s0+=1.4");
    rise(tl, ".v-body1", "s0+=0.4");
    tl.from(".v-strike", { scaleX: 0, transformOrigin: "0 50%", duration: 0.4, ease: "out" }, "s0+=1.1")
      .from(".v-lead", { scaleX: 0, transformOrigin: "100% 50%", duration: 0.5, ease: "out" }, "s0+=1.1")
      .from(".v-note", { opacity: 0, duration: 0.4, ease: "out" }, "s0+=1.3")
      .addLabel("s1");

    // s2: the generic draft fades as her own words write into the compose field, and she sends it.
    tl.to(".v-gen, .v-lead, .v-note, .v-body1", { autoAlpha: 0, duration: 0.45, ease: "power2.in" }, "s1")
      .to(".v-mine", { autoAlpha: 1, duration: 0.6, ease: "out" }, "s1+=0.15");
    tl.fromTo(".v-body2", { autoAlpha: 0, y: 16, filter: "blur(8px)" }, { autoAlpha: 1, y: 0, filter: "blur(0px)", duration: 0.8, ease: "out" }, "s1+=0.35")
      .from(".v-greet", { opacity: 0, duration: 0.2, ease: "none" }, "s1+=0.4")
      .from(typed, { opacity: 0, duration: 0.05, stagger: 0.01, ease: "none" }, "s1+=0.5")
      // Sent: the field becomes her bubble.
      .to(".v-send", { autoAlpha: 0, duration: 0.25, ease: "power2.in" }, "s1+=1.15")
      .to(".v-field", { backgroundColor: "#6355FF", borderColor: "#6355FF", color: "#FFFFFF",
        borderBottomRightRadius: 8, duration: 0.45, ease: "inout" }, "s1+=1.15")
      .to(".v-sent", { autoAlpha: 1, duration: 0.35, ease: "out" }, "s1+=1.45")
      .addLabel("s2");

    // s3: an opener draft to Maya; code flags a detail that is on none of her pages.
    tl.to(".v-s1", { autoAlpha: 0, y: -16, duration: 0.4, ease: "power2.in" }, "s2")
      .set(".v-s3", { autoAlpha: 1 }, "s2+=0.4");
    lineRise(tl, ".v-h3", "s2+=0.4");
    clipWipe(tl, ".v-draft", ".v-draft-in", "s2+=0.4", { duration: 1.0 });
    tl.set(".v-draft", { clipPath: "inset(-120px -120px -120px -120px)" }, "s2+=1.4");
    tl.from(".v-bad", { backgroundSize: "0% 100%", duration: 0.5, ease: "inout" }, "s2+=1.1")
      .to(".v-bad", { color: "#D93636", duration: 0.3, ease: "out" }, "s2+=1.1")
      .from(".v-flag-lead", { scaleX: 0, transformOrigin: "0 50%", duration: 0.5, ease: "out" }, "s2+=1.2")
      .from(".v-flag", { opacity: 0, duration: 0.4, ease: "out" }, "s2+=1.35")
      .addLabel("s3");

    // s4: the AI rewrites it, code checks again; the draft lifts and the measured before/after arrives.
    tl.from(".v-line", { scaleX: 0, transformOrigin: "0 50%", duration: 0.3, ease: "out" }, "s3")
      .to(".v-bad", { maxWidth: 0, opacity: 0, duration: 0.5, ease: "inout" }, "s3+=0.3")
      .to(".v-flag, .v-flag-lead, .v-no", { autoAlpha: 0, duration: 0.3, ease: "power2.in" }, "s3+=0.3")
      .set(".v-text-draft", { autoAlpha: 0 }, "s3+=0.8")
      .set(".v-text-final", { autoAlpha: 1 }, "s3+=0.8")
      .to(".v-mid", { y: 0, duration: 0.9, ease: "power2.inOut" }, "s3+=0.6")
      .to(".v-ok, .v-pass", { autoAlpha: 1, duration: 0.4, ease: "out" }, "s3+=0.8")
      .set(".v-stats", { autoAlpha: 1 }, "s3+=0.9");
    rise(tl, ".v-stat", "s3+=0.9", { stagger: 0.06 });
    tl.addLabel("s4");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="example-tag">Example · names are illustrative</div>

      {/* s0 */}
      <div className="v-s0">
        <h2 className="v-h0" style={abs({ ...H, left: L, top: 150 })}>
          Something <span className="hl">real</span> to say.
        </h2>
        <div style={abs({ left: L, top: 340, width: 1200 })}>
          <div className="v-item" style={{ ...label, marginBottom: 20 }}>To bring up with Maya Lee, at Glow Recipe</div>
          {POINTS.map(p => (
            <div key={p.url} style={{ position: "relative", padding: "34px 0 36px" }}>
              <div className="v-rule0" style={{ position: "absolute", left: 0, right: 0, top: 0, height: 1, background: "rgb(19 31 96 / .14)" }} />
              <div className="v-item" style={{ fontSize: 44, fontWeight: 600, letterSpacing: "-.015em", lineHeight: 1.15 }}>{p.point}</div>
              <div className="v-item" style={{ ...label, marginTop: 12 }}>Quoted on {p.url.split("/")[0]}</div>
            </div>
          ))}
        </div>
        <div className="v-cap0" style={abs({ ...body, left: L, top: 760, width: 900, color: "var(--muted)" })}>
          Each one links to the page it came from.
        </div>
      </div>

      {/* s1 + s2: the ask to Jordan */}
      <div className="v-s1">
        <h2 className="v-h1" style={abs({ ...H, left: L, top: 150, width: 700 })}>
          The ask,<br />in <span className="hl">her voice.</span>
        </h2>
        <div className="v-body1" style={abs({ ...body, left: L, top: 420, width: 600 })}>
          A template writes the same note for everyone.
        </div>
        <div className="v-body2" style={abs({ ...body, left: L, top: 420, width: 620 })}>
          Learned from her own Stan page and posts.
          <div style={{ marginTop: 24, color: "var(--muted)" }}>She sends it herself. StanLead never sends anything.</div>
        </div>

        {/* Generic draft */}
        <div className="v-gen" style={abs({ ...surface, ...SLOT, overflow: "hidden" })}>
          <div className="v-gen-in" style={{ padding: "36px 48px 44px", transformOrigin: "50% 0" }}>
            <div style={label}>Generic draft</div>
            <div style={{ ...body, fontSize: 32, marginTop: 28 }}>Hi Jordan,</div>
            <div style={{ display: "grid", gap: 20, margin: "30px 0 34px" }}>
              {[100, 94, 97, 88, 62].map((w, i) => (
                <div key={i} style={{ height: 16, width: `${w}%`, borderRadius: 8, background: "#EEF0F6" }} />
              ))}
            </div>
            <div style={{ ...body, fontSize: 32 }}>
              <span style={{ position: "relative", display: "inline-block", color: "var(--muted)" }}>
                Thanks, Kay
                <span className="v-strike" style={{ position: "absolute", left: -4, right: -4, top: "54%", height: 3, background: "var(--no)", borderRadius: 2 }} />
              </span>
            </div>
          </div>
        </div>
        {/* Callout: hairline leader from the sign-off to a label in the left column */}
        <div className="v-lead" style={abs({ left: 450, top: 683, width: 470, height: 1, background: "var(--no)" })} />
        <div className="v-note" style={abs({ left: L, top: 663, width: 290, whiteSpace: "nowrap", fontSize: 30, fontWeight: 600, color: "#D93636" })}>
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
          Code keeps the AI <span className="hl">honest.</span>
        </h2>
        <div className="v-mid" style={abs({ left: 0, top: 0, width: 1920, height: 0 })}>
          <div className="v-draft" style={abs({ ...surface, left: L, top: DRAFT.top, width: DRAFT.width, overflow: "hidden" })}>
            <div className="v-draft-in" style={{ padding: "32px 48px 40px", transformOrigin: "50% 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", ...label }}>
                <span>Opener to Maya · example draft</span>
                <span style={{ position: "relative" }}>
                  <span className="v-no" style={{ color: "#D93636", fontWeight: 600 }}>1 problem</span>
                  <span className="v-ok" style={{ position: "absolute", right: 0, top: 0, whiteSpace: "nowrap", color: "var(--ok)", fontWeight: 600 }}>Passes every check</span>
                </span>
              </div>
              <div style={{ position: "relative", marginTop: 20 }}>
                <p className="v-text-draft" style={para}>
                  {OPENER.before}
                  <span className="v-bad" style={{ position: "relative", display: "inline-block", verticalAlign: "top", whiteSpace: "pre",
                    maxWidth: 800, overflow: "hidden", fontWeight: 600, color: "var(--navy)",
                    backgroundImage: "linear-gradient(rgb(255 80 80 / .14), rgb(255 80 80 / .14))", backgroundRepeat: "no-repeat",
                    backgroundSize: "100% 100%", borderRadius: 6 }}>
                    {OPENER.invented}
                    <span className="v-line" style={{ position: "absolute", left: 8, right: 4, top: "54%", height: 3, background: "var(--no)", borderRadius: 2 }} />
                  </span>
                  {OPENER.after}
                </p>
                <p className="v-text-final" style={{ ...para, position: "absolute", left: 0, top: 0, right: 0 }}>{OPENER.before + OPENER.after}</p>
              </div>
            </div>
          </div>
          {/* Callout to the right of the draft */}
          <div className="v-flag-lead" style={abs({ left: L + DRAFT.width, top: DRAFT.top + 150, width: 56, height: 1, background: "var(--no)" })} />
          <div className="v-flag" style={abs({ left: L + DRAFT.width + 72, top: DRAFT.top + 128, width: 1776 - (L + DRAFT.width + 72),
            fontSize: 30, fontWeight: 600, lineHeight: 1.3, color: "#D93636" })}>
            Invented. It's on none of her pages.
          </div>
          <div className="v-pass" style={abs({ left: L + DRAFT.width + 72, top: DRAFT.top + 128, width: 1776 - (L + DRAFT.width + 72),
            ...body, fontSize: 30, lineHeight: 1.3 })}>
            Rewritten by the AI, then checked again.
          </div>
        </div>
        <div className="v-stats" style={abs({ left: L, top: 750, width: 1632 })}>
          <Stat left={0} big={<>{MEASURED.openersBefore} <Arrow /> <span className="hl">{MEASURED.openersAfter}</span></>} sub="words per opener" />
          <Stat left={720} big={<>{MEASURED.passBefore} <Arrow /> <span className="hl">{MEASURED.passAfter}</span></>} sub="drafts pass every check" />
          <div className="v-stat" style={abs({ ...label, left: 1252, top: 14, width: 380 })}>Before and after the checks, measured on test creators.</div>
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
  steps: 5,
  notes:
    "Part three of the brief: something to talk about. For Maya, StanLead gives Kay two real things to bring up, and each one links to the page it came from. " +
    "→ Here's the ask to her friend Jordan, the way a generic tool writes it. It signs off 'Thanks, Kay'. Her own writing never does. " +
    "→ StanLead learns from her own Stan page and posts, so the ask sounds like her. She sends it herself; StanLead never sends anything. " +
    "→ And code keeps the AI honest. This draft invents who her audience is, and code flags it: that phrase is on none of her pages. " +
    "→ The AI rewrites it once and code checks again; if it still invents, code cuts the sentence. Offers and prices must be her real ones too. On our test creators, openers went from 91–114 words to 49–58, and every draft passed.",
  Slide,
};
export default def;
