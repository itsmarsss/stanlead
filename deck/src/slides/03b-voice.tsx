import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { gsap, reducedMotion, SplitText, useGSAP, useStepTimeline } from "../deck/timeline";
import { ASK_BODY, ASK_GREETING, MEASURED, OPENER, POINTS } from "./voice/data";

// Slide 4, part 3 of the brief: what StanLead gives her to say, in her own voice, and how code
// keeps the writing honest. Real output from the mock run (voice/data.ts).
// s0 things to talk about, each with its page · s1 the ask to Jordan, Generic vs her voice ·
// s2 an invented detail is flagged · s3 rewritten, checked again; the measured before/after.

const L = 144, W = 1632;
// s2: the draft card and its flag, centred under the headline; s3 lifts them to make room for the stats.
const MID_Y = 164;
const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", ...s });
const mono: CSSProperties = { fontFamily: "var(--mono)", fontSize: 22, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase" };

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);

  useStepTimeline(root, step, tl => {
    const h0 = SplitText.create(".v-h0", { type: "words", mask: "words" }).words;
    const h1 = SplitText.create(".v-h1", { type: "words", mask: "words" }).words;
    const h2 = SplitText.create(".v-h2", { type: "words", mask: "words" }).words;
    const typed = SplitText.create(".v-type", { type: "words" }).words;
    gsap.set(".v-s1, .v-s2", { autoAlpha: 0 });
    gsap.set(".v-caret", { opacity: 0 });
    gsap.set(".v-text-final", { autoAlpha: 0 });
    gsap.set(".v-mid", { y: MID_Y });

    // s0: the claim, then two things to talk about with Maya, each with the page it came from.
    tl.from(".v-kicker", { y: 16, opacity: 0, duration: 0.4 })
      .from(h0, { yPercent: 115, duration: 0.6, stagger: 0.04, ease: "power4.out" }, 0.05)
      .from(".v-route", { y: 14, opacity: 0, duration: 0.35 }, 0.55)
      .from(".v-point", { y: 40, opacity: 0, stagger: 0.1, duration: 0.5, ease: "expo.out" }, 0.65)
      .from(".v-chip", { scale: 0.6, opacity: 0, stagger: 0.1, duration: 0.35, ease: "back.out(2.2)", transformOrigin: "0% 50%" }, 0.85)
      .from(".v-quote", { opacity: 0, x: -10, stagger: 0.1, duration: 0.3 }, 0.95)
      .from(".v-cap0", { y: 14, opacity: 0, duration: 0.35 }, 1.1)
      .addLabel("s0");

    // s1: the ask to Jordan. Generic on the left (its greeting and sign-off marked), her voice types out.
    tl.to(".v-s0", { autoAlpha: 0, y: -24, duration: 0.3, ease: "power2.in" })
      .set(".v-s1", { autoAlpha: 1 })
      .from(h1, { yPercent: 115, duration: 0.6, stagger: 0.04, ease: "power4.out" })
      .from(".v-gen", { x: -40, opacity: 0, duration: 0.45 }, "<0.05")
      .from(".v-mine", { x: 40, opacity: 0, duration: 0.45 }, "<0.06")
      .from(".v-greet", { opacity: 0, duration: 0.15 }, "-=0.1")
      .from(typed, { opacity: 0, duration: 0.04, stagger: 0.014, ease: "none" }, "<0.1")
      .to(".v-caret", { opacity: 1, duration: 0.01 }, "<")
      .from(".v-gen .v-strike", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.22 }, "<0.15")
      .from(".v-gen .v-not", { scale: 0.5, opacity: 0, duration: 0.3, ease: "back.out(2.4)", transformOrigin: "0% 50%" }, "<0.08")
      .to(".v-gen .v-x", { color: "#808EB6", duration: 0.2 }, "<")
      .from(".v-learned", { y: 10, opacity: 0, duration: 0.3 }, "-=0.25")
      .from(".v-cap1", { y: 14, opacity: 0, duration: 0.35 }, "-=0.1")
      .addLabel("s1");

    // s2: an opener draft arrives; code flags an invented detail about her audience.
    tl.to(".v-s1", { autoAlpha: 0, y: -24, duration: 0.3, ease: "power2.in" })
      .set(".v-s2", { autoAlpha: 1 })
      .from(h2, { yPercent: 115, duration: 0.55, stagger: 0.04, ease: "power4.out" })
      .from(".v-draft", { y: 30, opacity: 0, duration: 0.4 }, "<0.05")
      .from(".v-bad", { backgroundSize: "0% 100%", duration: 0.35, ease: "power2.inOut" }, "+=0.1")
      .to(".v-bad", { color: "#D93636", duration: 0.2 }, "<0.1")
      .from(".v-badge-draft", { scale: 0.4, autoAlpha: 0, duration: 0.3, ease: "back.out(2.4)" }, "<")
      .from(".v-flag", { y: -10, opacity: 0, duration: 0.3 }, "<0.05")
      .addLabel("s2");

    // s3: the AI rewrites it, code checks again; the rule and the measured before/after.
    tl.from(".v-bad .v-line", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.22 })
      .to(".v-mid", { y: 0, duration: 0.55, ease: "power3.inOut" }, "+=0.05")
      .to(".v-bad", { maxWidth: 0, opacity: 0, duration: 0.4, ease: "power2.inOut" }, "<0.1")
      .to(".v-flag", { autoAlpha: 0, duration: 0.15 }, "<")
      .set(".v-text-draft", { autoAlpha: 0 })
      .set(".v-text-final", { autoAlpha: 1 })
      .from(".v-pass", { y: 10, autoAlpha: 0, duration: 0.25 }, "-=0.1")
      .to(".v-badge-draft", { autoAlpha: 0, duration: 0.15 }, "<")
      .from(".v-badge-ok", { scale: 0.4, autoAlpha: 0, duration: 0.3, ease: "back.out(2.4)" }, "<")
      .from(".v-cap2, .v-small", { y: 12, opacity: 0, stagger: 0.06, duration: 0.3 }, "-=0.1")
      .from(".v-rule", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.4 }, "<")
      .from(".v-stat", { y: 20, opacity: 0, stagger: 0.08, duration: 0.35 }, "-=0.2")
      .addLabel("s3");
  });

  // Idle life, separate from the build: the caret blinks, the source dots pulse.
  useGSAP(() => {
    if (reducedMotion()) return;
    gsap.to(".v-caret-blink", { opacity: 0, duration: 0.5, ease: "steps(1)", repeat: -1, yoyo: true });
    gsap.to(".v-dot", { scale: 1.6, opacity: 0, duration: 1.6, ease: "power1.out", repeat: -1, stagger: 0.5, transformOrigin: "50% 50%" });
  }, { scope: root });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="example-tag">Example · names are illustrative</div>
      <div className="kicker v-kicker" style={abs({ left: L, top: 72 })}>Things to talk about</div>

      {/* s0 */}
      <div className="v-s0">
        <h2 className="h2 v-h0" style={abs({ left: L, top: 116, fontSize: 92, lineHeight: 1.06 })}>
          Something real to say.<br /><span className="hl">In her own voice.</span>
        </h2>
        <div className="v-route" style={abs({ left: L, top: 346, fontSize: 32, fontWeight: 600, color: "var(--muted)" })}>
          Kay → Jordan → <b style={{ color: "var(--navy)" }}>Maya Lee</b>, Glow Recipe · to bring up with Maya
        </div>
        {POINTS.map((p, i) => (
          <div key={p.url} className="v-point" style={abs({ left: L, top: 408 + i * 226, width: W })}>
            <div className="card" style={{ padding: "28px 40px", display: "flex", gap: 28, alignItems: "flex-start" }}>
              <div style={{ flex: "0 0 auto", width: 52, height: 52, borderRadius: 999, background: "var(--grad)", color: "#fff",
                display: "grid", placeItems: "center", fontWeight: 800, fontSize: 28, marginTop: 2 }}>{i + 1}</div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 42, fontWeight: 800, letterSpacing: "-.015em" }}>{p.point}</div>
                <div style={{ marginTop: 14 }}>
                  <span className="v-chip" style={{ display: "inline-flex", alignItems: "center", gap: 12, flex: "0 0 auto",
                    fontFamily: "var(--mono)", fontSize: 23, fontWeight: 600, color: "var(--purple-dark)", background: "var(--lavender)",
                    borderRadius: 999, padding: "8px 18px" }}>
                    <span style={{ position: "relative", width: 12, height: 12 }}>
                      <span style={{ position: "absolute", inset: 0, borderRadius: 99, background: "var(--ok)" }} />
                      <span className="v-dot" style={{ position: "absolute", inset: 0, borderRadius: 99, background: "var(--ok)" }} />
                    </span>
                    found on {p.url}
                  </span>
                  <div className="v-quote" style={{ fontSize: 26, color: "var(--muted)", fontStyle: "italic", whiteSpace: "nowrap", marginTop: 12 }}>“{p.quote}”</div>
                </div>
              </div>
            </div>
          </div>
        ))}
        <div className="v-cap0" style={abs({ left: L, top: 880, width: W, fontSize: 36, fontWeight: 700 })}>
          Every point links to the page it came from, so <span className="hl">she can open it before she says it.</span>
        </div>
      </div>

      {/* s1 */}
      <div className="v-s1">
        <h2 className="h2 v-h1" style={abs({ left: L, top: 116, fontSize: 88, whiteSpace: "nowrap" })}>
          The ask, <span className="hl">in her voice.</span>
        </h2>
        <div className="v-gen" style={abs({ left: L, top: 270, width: 620, height: 530 })}>
          <Panel label="Generic" sub="how a template writes it" tone="grey">
            <div style={{ fontSize: 32, fontWeight: 600, color: "var(--navy)", display: "flex", alignItems: "center", gap: 16 }}>
              Hi Jordan,
            </div>
            <div style={{ display: "grid", gap: 18, margin: "30px 0 32px" }}>
              {[100, 92, 97, 88, 95, 60].map((w, i) => (
                <div key={i} style={{ height: 18, width: `${w}%`, borderRadius: 9, background: "var(--mist)" }} />
              ))}
            </div>
            <div style={{ fontSize: 32, fontWeight: 600, color: "var(--navy)", display: "flex", alignItems: "center", gap: 16 }}>
              <Marked>Thanks, Kay</Marked>
              <Not>she never signs off</Not>
            </div>
          </Panel>
        </div>
        <div className="v-mine" style={abs({ left: 800, top: 270, width: 976, height: 530 })}>
          <Panel label="Her voice" sub="learned from her own writing" tone="purple">
            <p style={{ fontSize: 32, lineHeight: 1.42, fontWeight: 500, color: "var(--navy)", margin: 0 }}>
              <b className="v-greet" style={{ fontWeight: 700 }}>{ASK_GREETING}</b>{" "}
              <span className="v-type">{ASK_BODY}</span>
              <span className="v-caret" style={{ display: "inline-block", verticalAlign: "-4px", marginLeft: 4 }}>
                <span className="v-caret-blink" style={{ display: "block", width: 3, height: 34, background: "var(--purple)" }} />
              </span>
            </p>
            <div className="v-learned" style={{ display: "flex", gap: 12, marginTop: 26, flexWrap: "wrap" }}>
              {["her Stan bio", "her product blurbs", "her posts"].map(s => (
                <span key={s} style={{ fontFamily: "var(--mono)", fontSize: 22, fontWeight: 600, color: "var(--purple-dark)",
                  background: "var(--lavender)", borderRadius: 999, padding: "6px 16px" }}>{s}</span>
              ))}
            </div>
          </Panel>
        </div>
        <div className="v-cap1" style={abs({ left: L, top: 850, width: W, fontSize: 36, fontWeight: 700 })}>
          Learned from her own Stan page. <span className="hl">She sends it herself; StanLead never sends anything.</span>
        </div>
      </div>

      {/* s2 */}
      <div className="v-s2">
        <h2 className="h2 v-h2" style={abs({ left: L, top: 116, fontSize: 88, whiteSpace: "nowrap" })}>
          Code keeps the AI <span className="hl">honest.</span>
        </h2>
        <div className="v-mid" style={abs({ left: 0, top: 0, width: 1920, height: 0 })}>
        <div className="v-draft card" style={abs({ left: L, top: 262, width: W, padding: "30px 48px 36px" })}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 44 }}>
            <span style={{ ...mono, color: "var(--muted)" }}>Opener to Maya · example draft</span>
            <span style={{ position: "relative", width: 300, height: 44 }}>
              <span className="v-badge-draft" style={{ ...badge, color: "#D93636", background: "#FFF1F1" }}>✕ 1 problem</span>
              <span className="v-badge-ok" style={{ ...badge, color: "#fff", background: "var(--ok)" }}>✓ passes every check</span>
            </span>
          </div>
          <div style={{ position: "relative", marginTop: 18 }}>
          <p className="v-text-draft" style={para}>
            {OPENER.before}
            <span className="v-bad" style={{ position: "relative", display: "inline-block", verticalAlign: "top", whiteSpace: "pre",
              maxWidth: 800, overflow: "hidden", fontWeight: 700, color: "var(--navy)",
              backgroundImage: "linear-gradient(rgb(255 80 80 / .16), rgb(255 80 80 / .16))", backgroundRepeat: "no-repeat",
              backgroundSize: "100% 100%", backgroundPosition: "0 0", borderRadius: 6 }}>
              {OPENER.invented}
              <span className="v-line" style={{ position: "absolute", left: 8, right: 4, top: "54%", height: 4, background: "var(--no)", borderRadius: 4 }} />
            </span>
            {OPENER.after}
          </p>
          <p className="v-text-final" style={{ ...para, position: "absolute", left: 0, top: 0, right: 0 }}>{OPENER.before + OPENER.after}</p>
          </div>
        </div>
        <div style={abs({ left: L, top: 608, width: W, height: 48 })}>
          <div className="v-flag" style={abs({ left: 0, top: 0, fontSize: 32, fontWeight: 800, color: "#D93636", whiteSpace: "nowrap" })}>
            ✕ Invented fact: “mostly college students in Toronto” is on none of her pages
          </div>
          <div className="v-pass" style={abs({ left: 0, top: 0, fontSize: 32, fontWeight: 800, color: "var(--ok)", whiteSpace: "nowrap" })}>
            ✓ Rewritten by the AI, then checked again by code
          </div>
        </div>
        </div>
        <div className="v-cap2" style={abs({ left: L, top: 680, width: W, fontSize: 36, fontWeight: 700 })}>
          Every message is checked: <span className="hl">no invented facts, only her real offers and prices.</span>
        </div>
        <div className="v-small" style={abs({ left: L, top: 736, width: W, fontSize: 27, color: "var(--muted)" })}>
          Linted in code. If a rewrite still invents something, code cuts the sentence before she sees it.
        </div>
        <div className="v-rule" style={abs({ left: L, top: 812, width: W, height: 2, background: "var(--mist)" })} />
        <Stat cls="v-stat" left={L} big={<>{MEASURED.openersBefore} <Arrow /> <span className="hl">{MEASURED.openersAfter}</span></>} sub="words in the opener" />
        <Stat cls="v-stat" left={L + 620} big={<>{MEASURED.passBefore} <Arrow /> <span className="hl">{MEASURED.passAfter}</span></>} sub="drafts pass every check" />
        <div className="v-stat mono" style={abs({ left: 1340, top: 872, width: 436, fontSize: 22, color: "var(--muted)", lineHeight: 1.4, textAlign: "right" })}>
          before → after the checks<br />measured on test creators
        </div>
      </div>
    </div>
  );
}

const para: CSSProperties = { fontSize: 36, lineHeight: 1.45, fontWeight: 500, margin: 0, color: "var(--navy)" };

const badge: CSSProperties = { position: "absolute", right: 0, top: 0, height: 44, display: "inline-flex", alignItems: "center",
  borderRadius: 999, padding: "0 20px", fontSize: 24, fontWeight: 800, whiteSpace: "nowrap" };

function Arrow() {
  return <span style={{ color: "var(--purple-soft)", fontWeight: 600 }}>→</span>;
}

function Stat({ cls, left, big, sub }: { cls: string; left: number; big: ReactNode; sub: string }) {
  return (
    <div className={cls} style={abs({ left, top: 846 })}>
      <div style={{ fontSize: 64, fontWeight: 800, letterSpacing: "-.03em", lineHeight: 1, whiteSpace: "nowrap" }}>{big}</div>
      <div style={{ fontSize: 28, fontWeight: 600, color: "var(--muted)", marginTop: 12 }}>{sub}</div>
    </div>
  );
}

function Panel({ label, sub, tone, children }: { label: string; sub: string; tone: "grey" | "purple"; children: ReactNode }) {
  const purple = tone === "purple";
  return (
    <div className="card" style={{ height: "100%", padding: "30px 40px", border: `2.5px solid ${purple ? "var(--purple)" : "var(--mist)"}`,
      background: purple ? "var(--paper)" : "#FBFBFD", boxShadow: purple ? "0 2px 6px rgb(99 85 255 / .08), 0 24px 60px rgb(99 85 255 / .18)" : "none" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 16, marginBottom: 26 }}>
        <span style={{ ...mono, color: purple ? "var(--purple)" : "var(--muted)" }}>{label}</span>
        <span style={{ fontSize: 24, color: "var(--muted)" }}>{sub}</span>
      </div>
      {children}
    </div>
  );
}

function Marked({ children }: { children: ReactNode }) {
  return (
    <span className="v-x" style={{ position: "relative", display: "inline-block" }}>
      {children}
      <span className="v-strike" style={{ position: "absolute", left: -4, right: -4, top: "52%", height: 4, background: "var(--no)", borderRadius: 4 }} />
    </span>
  );
}

function Not({ children }: { children: ReactNode }) {
  return (
    <span className="v-not" style={{ fontSize: 22, fontWeight: 700, color: "#D93636", background: "#FFF1F1", borderRadius: 999,
      padding: "5px 14px", whiteSpace: "nowrap" }}>✕ {children}</span>
  );
}

const def: SlideDef = {
  id: "voice",
  title: "In her voice",
  steps: 4,
  notes:
    "Part three of the brief: something to talk about. For Maya, StanLead gives Kay two real things to bring up, and each one links to the page it came from. " +
    "→ This is the ask to her friend Jordan. A generic tool signs off 'Thanks, Kay'. StanLead learns from her own Stan page and posts, so it writes the way she does and skips the sign-off she never uses. She sends it herself; StanLead never sends anything. " +
    "→ And code keeps the AI honest. Here a draft invents who her audience is, and code flags it: that phrase is on none of her pages. " +
    "→ The AI rewrites it once and code checks again; if it still invents, code cuts the sentence. Offers and prices must be her real ones. On our test creators, openers went from 91–114 words to 49–58, and every draft passed.",
  Slide,
};
export default def;
