// Beat 11, "Text it, too": a generic messages thread with StanLead. StanLead's lines follow the
// real reply copy in lib/messaging/text.ts on main (listText: "Best person to say yes: … People
// around them: 1. name: label (domain) … Reply with the numbers of anyone you know…";
// resultTexts: the path "You → B → D", the why, and "Path Card (send it to B to vouch for
// you): <link>"), filled with the example world and trimmed ("…" marks a cut).
import React from "react";
import { useCurrentFrame } from "remotion";
import { PATH, RUN } from "./data";
import { APP, Camera, FILM, FILM_FONT, Float, Glow, Mark, SHADOW, Sweep, UI_FONT, useSpring } from "./kit";

type Msg = { who: "me" | "lead"; at: number; text?: string; link?: boolean; typing?: number };

// The title "No app? Text it." leads; the panel rises at +16 and the first bubble lands at +32.
const T0 = 26;
export const textThreadMessages = (at0 = 0): Msg[] => { const at = at0 + T0; return [
  { who: "me", at: at + 6, text: RUN.goalTyped },
  { who: "lead", at: at + 38, typing: 20, text: "Best person to say yes: Maya Lee, Creator Partnerships Manager.\n\nPeople around them:\n1. Jordan Park: collab (creatorweek.example)\n2. Aisha Khan: hosted Maya (skindeep.example)\n3. Nina Cho: collab (creatorweek.example)\n\nReply with the numbers of anyone you know…" },
  { who: "me", at: at + 88, text: "1 know well" },
  { who: "lead", at: at + 116, typing: 18, text: `You → Jordan Park → Maya Lee\n\n${PATH.why}` },
  { who: "lead", at: at + 140, text: "Path Card (send it to Jordan to vouch for you):", link: true },
]; };

/** Event frames: title, panel, each bubble, and `doneAt` once the final reply has landed (start any dissolve after it). */
export const textThreadEvents = (at = 0) => {
  const m = textThreadMessages(at);
  return { title: at, panelIn: at + 16, firstBubble: m[0].at, replies: m.filter(x => x.who === "lead").map(x => x.at), doneAt: m[m.length - 1].at + 24 };
};

const ME = FILM.purple;

/** "No app? Text it." — kinetic title, per-word mask rise. */
const Title: React.FC<{ at: number }> = ({ at }) => {
  const sp = useSpring();
  const lines = [["No", "app?"], ["Text", "it."]];
  let k = 0;
  return (
    <div style={{ position: "absolute", left: 130, top: 0, bottom: 0, width: 700, display: "flex", flexDirection: "column", justifyContent: "center", fontFamily: FILM_FONT, fontSize: 112, fontWeight: 800, lineHeight: 1.04, letterSpacing: "-0.03em", color: "#fff" }}>
      {lines.map((ln, li) => (
        <div key={li} style={{ display: "flex", gap: "0.24em" }}>
          {ln.map(w => {
            const p = sp(at + (k++) * 4 + li * 6, { damping: 18, stiffness: 140 });
            return <span key={w} style={{ display: "inline-block", overflow: "hidden", paddingBottom: 8 }}>
              <span style={{ display: "inline-block", transform: `translateY(${(1 - Math.min(1, p)) * 110}%)`, color: li === 1 ? FILM.mint : "#fff" }}>{w}</span>
            </span>;
          })}
        </div>
      ))}
    </div>
  );
};

export const TextThread: React.FC<{ at?: number; scale?: number }> = ({ at = 0, scale = 1.85 }) => {
  const frame = useCurrentFrame();
  const sp = useSpring();
  const msgs = textThreadMessages(at);
  const panel = sp(at + 16, { damping: 20, stiffness: 90 });
  const W = 470, H = 520;
  const PX = 1330; // panel centre x (stage); the title sits to its left

  return (
    <div style={{ position: "absolute", inset: 0, fontFamily: UI_FONT }}>
      {/* the whole thread stays in frame: only a gentle push */}
      <Camera keys={[{ f: at, cx: 960, cy: 540, s: 1.0 }, { f: at + 240, cx: 990, cy: 548, s: 1.04 }]}>
      <Glow x={PX} y={560} r={720} opacity={0.34} />
      <Glow x={480} y={540} r={520} color="48,255,180" opacity={0.12} />
      <Title at={at} />
      <Float scale={scale} seed={9} ry={-4} style={{
        position: "absolute", left: PX - W / 2, top: 540 - H / 2, width: W, height: H,
        opacity: Math.min(1, panel * 1.4), transform: `translateY(${(1 - panel) * 80}px)`,
      }}>
        <div style={{ position: "relative", width: W, height: H, borderRadius: 30, background: "#FFFFFF", boxShadow: SHADOW(1.4), overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {/* header */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "14px 0 10px", borderBottom: `1px solid ${APP.line}`, background: "rgba(250,250,252,.96)", zIndex: 2 }}>
            <Mark size={40} />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: APP.ink }}>Text StanLead</span>
          </div>
          {/* thread */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "flex-end", padding: "10px 14px 14px", gap: 0, overflow: "hidden" }}>
            {msgs.map((m, i) => {
              const typingFrom = m.typing ? m.at - m.typing : m.at;
              if (frame < typingFrom) return null;
              const typingNow = m.typing && frame < m.at;
              const grow = sp(typingNow ? typingFrom : m.at, { damping: 20, stiffness: 160 });
              const pop = sp(m.at, { damping: 13, stiffness: 210 });
              const mine = m.who === "me";
              const tail = mine ? { borderBottomRightRadius: 6 } : { borderBottomLeftRadius: 6 };
              return (
                <div key={i} style={{ display: "grid", gridTemplateRows: `${Math.min(1, grow)}fr`, marginTop: 8 * Math.min(1, grow) }}>
                  <div style={{ overflow: "hidden", display: "flex", justifyContent: mine ? "flex-end" : "flex-start" }}>
                    {typingNow ? (
                      <div style={{ background: "#ECECEF", borderRadius: 18, ...tail, padding: "12px 14px", display: "flex", gap: 5, transform: `scale(${0.7 + 0.3 * grow})`, transformOrigin: "0 100%" }}>
                        {[0, 1, 2].map(d => <i key={d} style={{ width: 7, height: 7, borderRadius: 7, background: "#8E8E93", opacity: 0.35 + 0.65 * Math.max(0, Math.sin((frame - d * 4) / 4)) }} />)}
                      </div>
                    ) : (
                      <div style={{
                        maxWidth: mine ? "78%" : "90%", whiteSpace: "pre-line", fontSize: 15.5, lineHeight: 1.36, padding: "8px 13px", borderRadius: 18, ...tail,
                        background: mine ? ME : "#ECECEF", color: mine ? "#fff" : "#111",
                        transform: `scale(${0.6 + 0.4 * pop})`, transformOrigin: mine ? "100% 100%" : "0 100%", opacity: Math.min(1, pop * 2),
                      }}>
                        {m.text}
                        {m.link && (
                          <div style={{ marginTop: 8, borderRadius: 12, overflow: "hidden", background: "#fff", boxShadow: `0 0 0 1px ${APP.line}` }}>
                            <div style={{ height: 64, background: `linear-gradient(135deg, ${APP.accentSoft}, #fff)`, display: "flex", alignItems: "center", gap: 10, padding: "0 12px" }}>
                              <Mark size={34} />
                              <div style={{ lineHeight: 1.25 }}>
                                <div style={{ fontSize: 14, fontWeight: 600 }}>Path Card</div>
                                <div style={{ fontSize: 12.5, color: APP.muted }}>You → Jordan → Maya</div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
</div>
          <Sweep at={at + 28} dur={40} radius={30} />
        </div>
      </Float>
      </Camera>
    </div>
  );
};
