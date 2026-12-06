import { useRef, type CSSProperties, type ReactNode } from "react";
import type { SlideDef, SlideProps } from "../deck/types";
import { useStepTimeline } from "../deck/timeline";
import { clipWipe, lineRise, rise } from "../deck/motion";
import { LINK_CHECKS, PAGE_CHECK, PAGE_OK, PAGE_BAD, PROPOSAL_OK, PROPOSAL_BAD, REASON_BAD, TARGET } from "./gate/example";

// The honesty gate, on one worked example (illustrative names). Left: the claim and the checks,
// as the code runs them (a page check from lib/steps/extract.ts, then lib/verify.ts acceptEdge).
// Right: the proposed link (foreground) over the page it cites (background surface).
// s0 a proposal · s1 its page; a highlighter sweeps the quote; checks fill; Verified ·
// s2 a second proposal fails on a bare surname; Rejected · s3 what she sees.
// Signature: the highlighter mask sweeping across the quote.

const CARD = { left: 1000, top: 330, w: 600, h: 184 };
const PAGE = { left: 1100, top: 470, w: 676, h: 430 };
const LEFT_W = 760;

function Slide({ step }: SlideProps) {
  const root = useRef<HTMLDivElement>(null);
  useStepTimeline(root, step, tl => {
    const tick = { scale: 0.6, opacity: 0, duration: 0.3, ease: "power3.out" };

    // s0: the claim, and one link the AI proposed.
    lineRise(tl, ".g-h", 0);
    clipWipe(tl, ".g-card", ".g-card1", 0, { from: "left", duration: 1.1 });
    tl.set(".g-card", { clipPath: "none" }, 1.1);
    tl.addLabel("s0");

    // s1: the cited page opens; the highlighter sweeps the quote; the checks fill; Verified.
    tl.set(".g-page", { visibility: "visible" }, "s0");
    clipWipe(tl, ".g-page", ".g-p1", "s0", { from: "bottom", duration: 1.0 });
    tl.set(".g-page", { clipPath: "none" }, "s0+=1.0");
    rise(tl, ".g-k1 .g-row", "s0", { stagger: 0.06 });
    tl.from(".g-p1 .g-org", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.6, ease: "out" }, "s0+=0.45")
      .from(".g-k1 .g-okg", tick, "s0+=0.7")
      .from(".g-p1 .g-mark", { backgroundSize: "0% 100%", duration: 1.0, ease: "wipe" }, "s0+=0.5")
      .from(".g-k1 .g-ok1", tick, "s0+=1.2")
      .from(".g-p1 .g-name", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.5, ease: "out" }, "s0+=1.15")
      .from(".g-k1 .g-ok2", tick, "s0+=1.4")
      .from(".g-card1 .g-status", { opacity: 0, y: 8, duration: 0.5, ease: "out" }, "s0+=1.4")
      .addLabel("s1");

    // s2: a second proposal. Same page check, quote found, but the page only says "Chen".
    tl.to(".g-card1, .g-p1, .g-k1", { opacity: 0, duration: 0.35, ease: "power2.in" }, "s1");
    rise(tl, ".g-card2, .g-p2", "s1+=0.25", { duration: 0.6 });
    rise(tl, ".g-k2 .g-row", "s1+=0.25", { stagger: 0.06, duration: 0.6 });
    tl.from(".g-k2 .g-okg", tick, "s1+=0.6")
      .from(".g-p2 .g-mark", { backgroundSize: "0% 100%", duration: 1.0, ease: "wipe" }, "s1+=0.55")
      .from(".g-k2 .g-ok1", tick, "s1+=1.1")
      .from(".g-p2 .g-chen", { scale: 0.8, opacity: 0, duration: 0.6, ease: "expo.out" }, "s1+=1.2")
      .from(".g-k2 .g-no2", tick, "s1+=1.3")
      .from(".g-k2 .g-why", { opacity: 0, y: 8, duration: 0.5, ease: "out" }, "s1+=1.3")
      .from(".g-card2 .g-strike", { scaleX: 0, transformOrigin: "0% 50%", duration: 0.5, ease: "out" }, "s1+=1.4")
      .from(".g-card2 .g-status", { opacity: 0, y: 8, duration: 0.5, ease: "out" }, "s1+=1.4")
      .addLabel("s2");

    // s3: what she sees. Verified links are drawn; rejects are only listed, with the reason.
    tl.to(".g-card, .g-page, .g-k2", { opacity: 0, duration: 0.45, ease: "power2.in" }, "s2");
    tl.set(".g-sum", { visibility: "visible" }, "s2+=0.3");
    clipWipe(tl, ".g-sum", ".g-sum-in", "s2+=0.3", { from: "bottom", duration: 1.0 });
    tl.set(".g-sum", { clipPath: "none" }, "s2+=1.3");
    rise(tl, ".g-out, .g-priv, .g-li", "s2+=0.3", { duration: 0.9 });
    tl.addLabel("s3");
  });

  return (
    <div ref={root} className="slide" style={{ padding: 0 }}>
      <h2 className="g-h" style={{ position: "absolute", left: 144, top: 150, fontSize: 104, fontWeight: 700, letterSpacing: "-.035em",
        lineHeight: 0.98, color: "var(--navy)" }}>
        The model proposes.<br /><span className="hl">Code decides.</span>
      </h2>
      <Checks cls="g-k1" fail={false} />
      <Checks cls="g-k2" fail />

      {/* Background surface: the page the link cites. */}
      <div className="g-page" style={{ ...surface, visibility: "hidden", left: PAGE.left, top: PAGE.top, width: PAGE.w, height: PAGE.h }}>
        <Page cls="g-p1" page={PAGE_OK}>
          Panel: Building brand-creator trust, with <Name>Maya Lee</Name>{" "}
          <span style={{ whiteSpace: "nowrap" }}>(<Name org>Glow Recipe</Name>)</span> and <Name>Jordan Park</Name>
        </Page>
        <Page cls="g-p2" page={PAGE_BAD}>
          Maya Lee (<Name org>Glow Recipe</Name>) thanked{" "}
          <span style={{ position: "relative", display: "inline-block" }}>Chen
            <span className="g-chen" style={{ position: "absolute", left: -10, right: -10, top: -4, bottom: -4, border: "2px solid var(--no)", borderRadius: 999 }} />
          </span>{" "}and the crew for a packed launch night
        </Page>
      </div>

      {/* Foreground detail: the proposed link, overlapping the page's corner. */}
      <div className="g-card" style={{ ...surface, left: CARD.left, top: CARD.top, width: CARD.w, height: CARD.h }}>
        <Proposal cls="g-card1" p={PROPOSAL_OK} ok />
        <Proposal cls="g-card2" p={PROPOSAL_BAD} ok={false} />
      </div>

      {/* s3: what she sees. */}
      <p className="g-out" style={{ position: "absolute", left: 144, top: 440, width: 720, fontSize: 56, fontWeight: 700, letterSpacing: "-.025em", lineHeight: 1.1, color: "var(--navy)" }}>
        Rejects are listed,<br />never drawn.
      </p>
      <p className="g-priv" style={{ ...caption, position: "absolute", left: 144, top: 600, width: 700 }}>
        We never look up or show anyone's email or phone number.
      </p>
      <p className="g-li" style={{ ...caption, position: "absolute", left: 144, top: 644, width: 720 }}>
        Her own LinkedIn is labelled as hers, never as proof.
      </p>
      <div className="g-sum" style={{ ...surface, visibility: "hidden", left: 1000, top: 400, width: 776, height: 360 }}>
        <div className="g-sum-in" style={{ padding: "40px 48px" }}>
          <div style={caption}>What she sees</div>
          <Outcome a={PROPOSAL_OK.a} b={PROPOSAL_OK.b} ok note="Verified · shown as a connection" />
          <div style={{ height: 1, background: "rgb(19 31 96 / .08)", margin: "28px 0" }} />
          <Outcome a={PROPOSAL_BAD.a} b={PROPOSAL_BAD.b} ok={false} note={`Rejected · ${REASON_BAD} · listed, never drawn`} />
        </div>
      </div>

      <div className="example-tag">Example · names are illustrative</div>
    </div>
  );
}

const body: CSSProperties = { fontSize: 32, fontWeight: 500, lineHeight: 1.35 };
const caption: CSSProperties = { fontSize: 24, fontWeight: 500, lineHeight: 1.35, color: "var(--muted)" };
const surface: CSSProperties = { position: "absolute", background: "var(--paper)", borderRadius: 24, boxShadow: "var(--ui-shadow)", overflow: "hidden" };

function Proposal({ cls, p, ok }: { cls: string; p: typeof PROPOSAL_OK; ok: boolean }) {
  return (
    <div className={cls} style={{ position: "absolute", inset: 0, padding: "30px 36px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", ...caption }}>
        <span>Proposed by AI · {p.rel}</span>
        <span className="g-status" style={{ fontWeight: 600, color: ok ? "var(--purple)" : "var(--no)" }}>{ok ? "✓ Verified" : "✕ Rejected"}</span>
      </div>
      <div style={{ position: "relative", display: "inline-block", marginTop: 14, fontSize: 42, fontWeight: 700, letterSpacing: "-.02em", color: "var(--navy)" }}>
        {p.a} <span style={{ color: "var(--muted)", fontWeight: 500 }}>→</span> {p.b}
        {!ok && <span className="g-strike" style={{ position: "absolute", left: -4, right: -4, top: "54%", height: 3, background: "var(--no)" }} />}
      </div>
      <div style={{ ...caption, marginTop: 10, whiteSpace: "nowrap" }}>
        <span style={{ fontFamily: "var(--mono)", fontSize: 24 }}>{p.url}</span>
      </div>
    </div>
  );
}

function Checks({ cls, fail }: { cls: string; fail: boolean }) {
  const pc = PAGE_CHECK(TARGET.name, TARGET.org);
  const row: CSSProperties = { display: "grid", gridTemplateColumns: "40px 1fr", gap: 20, alignItems: "start" };
  return (
    <div className={cls} style={{ position: "absolute", left: 144, top: 440, width: LEFT_W, display: "grid", gap: 18 }}>
      <div className="g-row" style={row}>
        <Mark cls="g-okg" />
        <div style={{ ...body, color: "var(--navy)" }}>{pc.q}<div style={{ ...caption }}>{pc.a}, her company</div></div>
      </div>
      <div className="g-row" style={{ ...caption, paddingTop: 6 }}>Then, for each link</div>
      {LINK_CHECKS.map((c, i) => {
        const bad = fail && i === 1;
        return (
          <div key={i} className="g-row" style={row}>
            <Mark cls={bad ? "g-no2" : `g-ok${i + 1}`} bad={bad} />
            <div style={{ ...body, color: "var(--navy)" }}>
              {c}
              {bad && <div className="g-why" style={{ ...caption, color: "var(--no)" }}>Only “Chen”. A surname never counts.</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Mark({ cls, bad }: { cls: string; bad?: boolean }) {
  return (
    <span style={{ position: "relative", width: 40, height: 40, marginTop: 2, borderRadius: 99, border: "1.5px solid rgb(19 31 96 / .18)" }}>
      <span className={cls} style={{ position: "absolute", inset: -1.5, borderRadius: 99, background: bad ? "var(--no)" : "var(--purple)", color: "#fff",
        display: "grid", placeItems: "center", fontSize: 20, fontWeight: 700 }}>{bad ? "✕" : "✓"}</span>
    </span>
  );
}

const markStyle: CSSProperties = { backgroundImage: "linear-gradient(#E4E0FF, #E4E0FF)", backgroundRepeat: "no-repeat",
  backgroundSize: "100% 100%", backgroundPosition: "0 0", padding: "2px 4px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" };

function Page({ cls, page, children }: { cls: string; page: typeof PAGE_OK; children: ReactNode }) {
  return (
    <div className={cls} style={{ position: "absolute", inset: 0, padding: "70px 44px 0 44px" }}>
      <div style={caption}>{page.site}</div>
      <div style={{ fontSize: 24, fontFamily: "var(--mono)", color: "var(--muted)", marginTop: 4, whiteSpace: "nowrap" }}>{page.url.split("/")[0]}</div>
      <div style={{ fontSize: 32, fontWeight: 700, color: "var(--navy)", marginTop: 30, letterSpacing: "-.01em" }}>{page.title}</div>
      <div style={{ ...body, fontSize: 31, color: "var(--navy)", marginTop: 18 }}>
        <span className="g-mark" style={markStyle}>{children}</span>
      </div>
      <div style={{ ...caption, marginTop: 16 }}>{page.before}</div>
    </div>
  );
}

function Name({ org, children }: { org?: boolean; children: ReactNode }) {
  return (
    <span style={{ position: "relative", display: "inline-block" }}>{children}
      <span className={org ? "g-org" : "g-name"} style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: "var(--purple)" }} />
    </span>
  );
}

function Outcome({ a, b, ok, note }: { a: string; b: string; ok: boolean; note: string }) {
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ position: "relative", display: "inline-block", fontSize: 36, fontWeight: 700, letterSpacing: "-.02em", color: ok ? "var(--navy)" : "var(--muted)" }}>
        {a} <span style={{ fontWeight: 500, color: "var(--muted)" }}>→</span> {b}
        {!ok && <span style={{ position: "absolute", left: -4, right: -4, top: "54%", height: 3, background: "var(--no)" }} />}
      </div>
      <div style={{ ...caption, fontWeight: 600, color: ok ? "var(--purple)" : "var(--no)", marginTop: 4 }}>{note}</div>
    </div>
  );
}

const def: SlideDef = {
  id: "gate",
  title: "The honesty gate",
  section: "The honesty gate",
  steps: 4,
  notes: [
    "[s0] The AI does the research: it reads public pages, finds the people, and proposes every link between two people. Here's one it proposed, with illustrative names: Jordan Park collaborated with Maya Lee. Before she ever sees it, code checks it against the page it cites.",
    "[s1] Code opens the page it cites. First, is this page about our Maya Lee? It names Glow Recipe, her company, so yes. Then the link: the quote is really on the page, and both full names sit within 600 characters of it. Verified.",
    "[s2] Now a second proposal: Alex Chen and Maya Lee. The page passes, the quote's there, but the page only ever says 'Chen'. A surname alone never counts. Rejected: full name not near the quote.",
    "[s3] So she sees the verified link drawn, and the reject listed with its reason, never drawn as a connection. Every public link goes through this. If she opts in to her own LinkedIn, those links are labelled as hers, never counted as proof. That's not hypothetical: in a live run, our AI once tied a Marcus Chen to a public figure through a quote that never named him. The gate now rejects exactly that. And we never look up or show anyone's email or phone number.",
    "[→ next] That's one link. Here's what the gate did across four real runs.",
  ].join("\n\n"),
  Slide,
};
export default def;
