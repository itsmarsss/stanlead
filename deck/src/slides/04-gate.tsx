import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";
import { LINK_CHECKS, PAGE_CHECK, PAGE_OK, PAGE_BAD, PROPOSAL_OK, PROPOSAL_BAD, REASON_BAD, TARGET } from "./gate/example";

// Slide 4, the honesty gate, shown on one concrete example (illustrative names): a proposed link, the page
// it cites, the three checks from lib/verify.ts. One passes, one fails. Light, between dark slides.
// s0 a proposal · s1 its page, three ticks, VERIFIED · s2 a second proposal fails, REJECTED ·
// s3 both land in their trays: verified is shown as a connection, rejected is only listed.

const CARD = { left: 144, top: 300, w: 700, h: 206 };
const TRAY_TOP = 850;
const MINI = 0.45;
const TRAY_L = 144, TRAY_R = 990, TRAY_W = 786;
// s0: the first card, big and centred.
const BIG = 1.6, BIG_X = (1920 - CARD.w * BIG) / 2 - CARD.left, BIG_Y = 470 - CARD.top;
// s3: trays risen; cards full size inside them, a one-line note under each.
const T3 = 300, T3_H = 380, IN_X = (TRAY_W - CARD.w) / 2, IN_Y = 80;
const NOTE_TOP = T3 + IN_Y + CARD.h + 28;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const pop = { duration: 0.22, ease: "back.out(2.5)" };
    // s0: headline, the first proposal, big and centred.
    tl.from(".g-kicker, .g-mock", { y: 14, opacity: 0, duration: 0.5 })
      .from(".g-h > span", { yPercent: 60, opacity: 0, filter: "blur(10px)", stagger: 0.1, duration: 0.7, ease: "power4.out" }, 0.05)
      .from(".g-sub", { y: 14, opacity: 0, duration: 0.45 }, 0.4)
      .fromTo(".g-card1", { x: BIG_X, y: BIG_Y + 50, scale: BIG, opacity: 0 }, { x: BIG_X, y: BIG_Y, scale: BIG, opacity: 1, duration: 0.6 }, 0.55)
      .from(".g-card1 .g-arrow", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.4 }, 0.9)
      .addLabel("s0");

    // s1: the card moves to its column as the page opens; quote found, three ticks, VERIFIED.
    tl.to(".g-card1", { x: 0, y: 0, scale: 1, duration: 0.6, ease: "power3.inOut" })
      .from(".g-browser", { x: 60, opacity: 0, duration: 0.45 }, "<0.15")
      .from(".g-p1 .g-line", { opacity: 0, y: 8, stagger: 0.02, duration: 0.25 }, "-=0.2")
      .from(".g-checks1 .g-row", { opacity: 0, x: -16, stagger: 0.04, duration: 0.25 }, "<")
      .from(".g-p1 .g-org", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.2 }, "-=0.05")
      .from(".g-checks1 .g-okg", { scale: 0, ...pop }, "<0.06")
      .from(".g-p1 .g-mark", { backgroundSize: "0% 100%", duration: 0.35, ease: "power2.inOut" })
      .from(".g-checks1 .g-ok1", { scale: 0, ...pop }, "-=0.05")
      .from(".g-p1 .g-name", { scaleX: 0, transformOrigin: "0% 50%", stagger: 0.05, duration: 0.18 })
      .from(".g-checks1 .g-ok2", { scale: 0, ...pop }, "<0.08")
      .to(".g-card1", { backgroundColor: "#6355FF", borderColor: "#6355FF", color: "#FFFFFF", duration: 0.3 })
      .to(".g-card1 .g-tag, .g-card1 .g-src, .g-card1 .g-rel", { color: "rgb(255 255 255 / .8)", duration: 0.3 }, "<")
      .to(".g-card1 .g-arrow", { backgroundColor: "#FFFFFF", duration: 0.3 }, "<")
      .from(".g-card1 .g-stamp", { scale: 2.2, opacity: 0, rotate: -24, duration: 0.35, ease: "back.out(1.6)" }, "<0.05")
      .addLabel("s1");

    // s2: the verified card goes to its tray; a second proposal fails check 2.
    tl.from(".g-tray", { opacity: 0, y: 30, stagger: 0.06, duration: 0.4 })
      .to(".g-card1", { x: TRAY_L + TRAY_W - CARD.w * MINI - 28 - CARD.left, y: TRAY_TOP + 44 - CARD.top, scale: MINI, duration: 0.55, ease: "power3.inOut" }, "<")
      .to(".g-checks1, .g-p1, .g-url1", { opacity: 0, duration: 0.25 }, "<")
      .from(".g-p2, .g-url2", { opacity: 0, duration: 0.3 }, ">-0.05")
      .from(".g-card2", { y: 40, opacity: 0, duration: 0.45 }, "<")
      .from(".g-checks2 .g-row", { opacity: 0, x: -16, stagger: 0.04, duration: 0.25 }, "<0.1")
      .from(".g-checks2 .g-okg", { scale: 0, ...pop }, "-=0.05")
      .from(".g-p2 .g-mark", { backgroundSize: "0% 100%", duration: 0.35, ease: "power2.inOut" }, "-=0.1")
      .from(".g-checks2 .g-ok1", { scale: 0, ...pop }, "-=0.05")
      .from(".g-p2 .g-chen", { scale: 0.4, opacity: 0, duration: 0.3, ease: "back.out(2)" })
      .from(".g-checks2 .g-no2", { scale: 0, ...pop }, "<0.05")
      .from(".g-checks2 .g-why", { opacity: 0, y: -8, duration: 0.25 }, "<0.05")
      .to(".g-card2", { backgroundColor: "#FFF1F1", borderColor: "#FF5050", duration: 0.25 })
      .to(".g-card2 .g-arrow", { backgroundColor: "#FF5050", duration: 0.25 }, "<")
      .from(".g-card2 .g-strike", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.25 }, "<")
      .from(".g-card2 .g-stamp", { scale: 2.2, opacity: 0, rotate: 20, duration: 0.35, ease: "back.out(1.6)" }, "<0.05")
      .addLabel("s2");

    // s3: page and checks clear; both trays rise to the centre, side by side, with the cards full size.
    tl.to(".g-checks2, .g-browser", { opacity: 0, duration: 0.35 })
      .to(".g-tray", { top: T3, height: T3_H, duration: 0.7, ease: "power3.inOut" }, "<0.1")
      .to(".g-card1", { x: TRAY_L + IN_X - CARD.left, y: T3 + IN_Y - CARD.top, scale: 1, duration: 0.7, ease: "power3.inOut" }, "<")
      .to(".g-card2", { x: TRAY_R + IN_X - CARD.left, y: T3 + IN_Y - CARD.top, scale: 1, duration: 0.7, ease: "power3.inOut" }, "<")
      .from(".g-note", { opacity: 0, y: 12, stagger: 0.08, duration: 0.4 }, "-=0.2")
      .from(".g-live", { opacity: 0, y: 24, duration: 0.5 }, "<0.1")
      .from(".g-privacy", { opacity: 0, duration: 0.4 }, "<0.15")
      .addLabel("s3");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <div className="kicker g-kicker" style={{ position: "absolute", left: 144, top: 72 }}>Proof, not plausibility</div>
      <div className="example-tag g-mock">Example · names are illustrative</div>
      <h2 className="h2 g-h" style={{ position: "absolute", left: 144, top: 112, fontSize: 92, whiteSpace: "nowrap" }}>
        <span style={{ display: "inline-block" }}>The model proposes.</span>{" "}
        <span className="hl" style={{ display: "inline-block" }}>Code decides.</span>
      </h2>
      <p className="g-sub" style={{ position: "absolute", left: 144, top: 222, fontSize: 32, fontWeight: 600, color: "var(--muted)" }}>
        AI finds the people and drafts every link. <span style={{ color: "var(--navy)" }}>Code checks each one before you see it.</span>
      </p>

      <Checks cls="g-checks1" fail={false} />
      <Checks cls="g-checks2" fail />

      <Browser />

      {/* Trays */}
      <Tray cls="g-tray" left={TRAY_L} color="var(--purple)" bg="var(--lavender-2)" icon="✓"
        title="Verified" sub="shown as a connection" />
      <Tray cls="g-tray" left={TRAY_R} color="var(--no)" bg="#FFF5F5" icon="✕"
        title="Rejected" sub="listed on screen, never shown as a connection" />
      <div className="g-note" style={{ position: "absolute", left: TRAY_L + IN_X, top: NOTE_TOP, width: CARD.w, fontSize: 32, fontWeight: 700, color: "var(--purple)" }}>
        ✓ Every check passed
      </div>
      <div className="g-note" style={{ position: "absolute", left: TRAY_R + IN_X, top: NOTE_TOP, width: CARD.w, fontSize: 32, fontWeight: 700, color: "#D93636" }}>
        ✕ {REASON_BAD}
      </div>

      <Card cls="g-card1" p={PROPOSAL_OK} stamp="Verified" stampColor="#FFFFFF" />
      <Card cls="g-card2" p={PROPOSAL_BAD} stamp="Rejected" stampColor="var(--no)" />

      {/* A real catch from the live runs (dev/DECISIONS.md D35, dev/DEVLOG.md). Not part of the example. */}
      <div className="g-live" style={{ position: "absolute", left: 144, right: 144, top: 716, borderRadius: 24, background: "var(--navy)",
        color: "#fff", padding: "26px 40px", display: "grid", gridTemplateColumns: "220px 1fr", gap: 32, alignItems: "center" }}>
        <div className="mono" style={{ fontSize: 22, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--mint)", lineHeight: 1.35 }}>
          From a<br />live run
        </div>
        <div style={{ fontSize: 30, fontWeight: 600, lineHeight: 1.35 }}>
          A run linked “Marcus Chen” to a public figure from a quote that never named him. Only a stray “Chen” sat nearby.{" "}
          <span style={{ color: "var(--mint)", fontWeight: 800 }}>Now rejected: a surname alone never counts.</span>
        </div>
      </div>
      <div className="g-privacy" style={{ position: "absolute", left: 144, right: 144, top: 900, fontSize: 24, fontWeight: 600, color: "var(--muted)", textAlign: "center" }}>
        No emails or phone numbers. Only who worked with whom, with the quote.
      </div>
    </div>
  );
}

type P = typeof PROPOSAL_OK;

function Card({ cls, p, stamp, stampColor }: { cls: string; p: P; stamp: string; stampColor: string }) {
  return (
    <div className={cls} style={{ position: "absolute", left: CARD.left, top: CARD.top, width: CARD.w, height: CARD.h, transformOrigin: "0 0",
      background: "var(--paper)", border: "2.5px dashed var(--purple-soft)", borderRadius: 24, padding: "24px 30px",
      boxShadow: "var(--shadow)", color: "var(--navy)" }}>
      <div className="mono g-tag" style={{ fontSize: 22, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--muted)" }}>
        Proposed by AI
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 18, marginTop: 18, fontSize: 40, fontWeight: 800, letterSpacing: "-.02em" }}>
        <span>{p.a}</span>
        <span style={{ position: "relative", width: 190, flex: "none", display: "grid", placeItems: "center" }}>
          <span className="g-rel" style={{ fontSize: 22, fontWeight: 600, color: "var(--muted)", letterSpacing: 0, position: "absolute", top: -30, whiteSpace: "nowrap" }}>{p.rel}</span>
          <span className="g-arrow" style={{ display: "block", width: "100%", height: 4, borderRadius: 4, background: "var(--purple)",
            clipPath: "polygon(0 0, 92% 0, 92% -300%, 100% 50%, 92% 400%, 92% 100%, 0 100%)" }} />
        </span>
        <span>{p.b}</span>
        {cls === "g-card2" && <span className="g-strike" style={{ position: "absolute", left: -6, right: -6, top: "52%", height: 4, background: "var(--no)", borderRadius: 4 }} />}
      </div>
      <div className="mono g-src" style={{ fontSize: 22, color: "var(--muted)", marginTop: 22 }}>source ↗ {p.url}</div>
      <div className="g-stamp" style={{ position: "absolute", right: -22, top: -26, transform: "rotate(-8deg)", background: stampColor === "var(--no)" ? "var(--paper)" : "var(--ok)", boxShadow: "0 8px 20px rgb(19 31 96 / .18)", border: `4px solid ${stampColor}`,
        color: stampColor, borderRadius: 12, padding: "4px 14px", fontSize: 30, fontWeight: 900, letterSpacing: ".08em", textTransform: "uppercase" }}>
        {stamp}
      </div>
    </div>
  );
}

function Checks({ cls, fail }: { cls: string; fail: boolean }) {
  const pc = PAGE_CHECK(TARGET.name, TARGET.org);
  const row: CSSProperties = { display: "grid", gridTemplateColumns: "48px 1fr", gap: 18, alignItems: "start" };
  const txt: CSSProperties = { fontSize: 32, fontWeight: 650, lineHeight: 1.25, color: "var(--navy)", paddingTop: 2 };
  return (
    <div className={cls} style={{ position: "absolute", left: CARD.left, top: 524, width: 720, display: "grid", gap: 10 }}>
      <div className="g-row" style={row}>
        <Ring><Icon cls="g-okg" bg="var(--ok)">✓</Icon></Ring>
        <div style={txt}>{pc.q}<div style={{ color: "var(--ok)", fontWeight: 750 }}>{pc.a}</div></div>
      </div>
      <div className="g-row mono" style={{ fontSize: 22, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--muted)",
        borderTop: "2px solid var(--mist)", paddingTop: 10, marginTop: 4 }}>Then, for each link</div>
      {LINK_CHECKS.map((c, i) => {
        const bad = fail && i === 1;
        return (
          <div key={i} className="g-row" style={row}>
            <Ring>{bad ? <Icon cls="g-no2" bg="var(--no)">✕</Icon> : <Icon cls={`g-ok${i + 1}`} bg="var(--purple)">✓</Icon>}</Ring>
            <div style={txt}>
              {c}
              {bad && <div className="g-why" style={{ fontSize: 26, fontWeight: 700, color: "#D93636", marginTop: 4 }}>
                Only “Chen”. A surname alone never counts.</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Ring({ children }: { children: ReactNode }) {
  return <span style={{ position: "relative", width: 44, height: 44, borderRadius: 99, border: "3px solid var(--purple-soft)" }}>{children}</span>;
}

function Icon({ cls, bg, children }: { cls: string; bg: string; children: ReactNode }) {
  return <span className={cls} style={{ position: "absolute", inset: -3, borderRadius: 99, background: bg, color: "#fff", display: "grid",
    placeItems: "center", fontSize: 24, fontWeight: 900 }}>{children}</span>;
}

const BR = { left: 900, top: 300, w: 876, h: 470 };
const markStyle: CSSProperties = { backgroundImage: "linear-gradient(transparent 8%, #DCD8FF 8%, #DCD8FF 92%, transparent 92%)",
  backgroundRepeat: "no-repeat", backgroundSize: "100% 100%", backgroundPosition: "0 0", color: "var(--navy)", fontWeight: 700,
  padding: "0 4px", borderRadius: 4, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" };

function Browser() {
  return (
    <div className="g-browser" style={{ position: "absolute", left: BR.left, top: BR.top, width: BR.w, height: BR.h, borderRadius: 22,
      background: "var(--paper)", boxShadow: "var(--shadow)", outline: "1.5px solid var(--mist)", overflow: "hidden" }}>
      <div style={{ height: 58, background: "var(--mist)", display: "flex", alignItems: "center", gap: 10, padding: "0 22px" }}>
        {["#FF5F57", "#FEBC2E", "#28C840"].map(c => <span key={c} style={{ width: 14, height: 14, borderRadius: 99, background: c, opacity: 0.8 }} />)}
        <div className="mono" style={{ position: "relative", marginLeft: 18, flex: 1, height: 36, borderRadius: 10, background: "var(--paper)", fontSize: 22, color: "var(--muted)" }}>
          <span className="g-url1" style={{ position: "absolute", left: 16, top: 4 }}>{PAGE_OK.url}</span>
          <span className="g-url2" style={{ position: "absolute", left: 16, top: 4 }}>{PAGE_BAD.url}</span>
        </div>
      </div>
      <Page cls="g-p1" page={PAGE_OK}>
        <span className="g-mark" style={markStyle}>
          Panel: Building brand-creator trust, with <Name cls="g-name">Maya Lee</Name>{" "}<span style={{ whiteSpace: "nowrap" }}>(<Name cls="g-org" org>Glow Recipe</Name>)</span> and <Name cls="g-name">Jordan Park</Name>
        </span>
      </Page>
      <Page cls="g-p2" page={PAGE_BAD}>
        <span className="g-mark" style={markStyle}>
          Maya Lee (Glow Recipe) thanked{" "}
          <span style={{ position: "relative", display: "inline-block" }}>Chen
            <span className="g-chen" style={{ position: "absolute", left: -12, right: -12, top: -6, bottom: -6, border: "3.5px solid var(--no)", borderRadius: 999 }} />
          </span>{" "}and the crew for a packed launch night
        </span>
      </Page>
    </div>
  );
}

function Name({ cls, org, children }: { cls: string; org?: boolean; children: ReactNode }) {
  return (
    <span style={{ position: "relative", display: "inline-block" }}>{children}
      <span className={cls} style={{ position: "absolute", left: 0, right: 0, bottom: 1, height: 4, borderRadius: 3,
        background: org ? "var(--ok)" : "var(--purple)" }} />
    </span>
  );
}

function Page({ cls, page, children }: { cls: string; page: typeof PAGE_OK; children: ReactNode }) {
  const bar = (w: number) => <div className="g-line" style={{ height: 14, width: w, borderRadius: 7, background: "var(--mist)" }} />;
  return (
    <div className={cls} style={{ position: "absolute", left: 0, right: 0, top: 58, padding: "34px 48px", display: "grid", gap: 16 }}>
      <div className="mono g-line" style={{ fontSize: 22, fontWeight: 700, letterSpacing: ".14em", color: "var(--purple)", textTransform: "uppercase" }}>{page.site}</div>
      <div className="g-line" style={{ fontSize: 36, fontWeight: 800, color: "var(--navy)", letterSpacing: "-.02em" }}>{page.title}</div>
      <div className="g-line" style={{ fontSize: 28, color: "var(--muted)" }}>{page.before}</div>
      <div className="g-line" style={{ fontSize: 31, lineHeight: 1.45, color: "var(--navy)" }}>{children}</div>
      {bar(720)}{bar(640)}{bar(500)}
    </div>
  );
}

function Tray({ cls, left, color, bg, icon, title, sub }: { cls: string; left: number; color: string; bg: string; icon: string; title: string; sub: string }) {
  return (
    <div className={cls} style={{ position: "absolute", left, top: TRAY_TOP, width: TRAY_W, height: 150, overflow: "hidden", borderRadius: 24, background: bg,
      border: `2px solid ${color}`, borderColor: `color-mix(in srgb, ${color} 35%, transparent)` }}>
      <div style={{ position: "absolute", left: 28, top: 18, display: "flex", alignItems: "baseline", gap: 12 }}>
        <span style={{ fontSize: 28, fontWeight: 800, color }}>{icon} {title}</span>
        <span style={{ fontSize: 24, fontWeight: 600, color: "var(--muted)" }}>{sub}</span>
      </div>
    </div>
  );
}

const def: SlideDef = {
  id: "gate",
  title: "The honesty gate",
  steps: 4,
  notes: [
    "AI does the finding: it reads public pages and drafts every link between two people. Code decides what you see. Here's one link the AI proposed (illustrative names): Jordan Park collaborated with Maya Lee, with the page it cites.",
    "First, is this page even about our Maya Lee? It names Glow Recipe, her company, so yes. Then the link: is the quote really on the page? Yes. Are both full names within 600 characters of it? Yes. Verified.",
    "A second proposal: Alex Chen and Maya Lee. The page check passes and the quote is on the page, but the page only says 'Chen'. A surname alone never counts. Rejected: full name not near the quote.",
    "Verified links go on her map. Rejects are listed with the reason, never drawn as a connection. And this isn't hypothetical: a live run once tied a Marcus Chen to a public figure through a stray surname. The gate now rejects that. We keep no emails or phone numbers, only who worked with whom and the quote.",
  ].join("\n\n"),
  Slide,
};
export default def;
