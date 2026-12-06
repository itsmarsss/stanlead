// Burned-in captions: bottom-centre (16:9) or above the bottom third (9:16), two lines max,
// white on a soft navy pill. Pages switch on word timings (timing.json when present).
import React, { useMemo } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { FONT } from "../theme";
import { FPS, Segment, Word } from "../timeline";

interface Page { lines: string[]; start: number; end: number }

function wrap(words: string[], max: number): string[] {
  const text = words.join(" ");
  if (text.length <= max) return [text];
  // balanced two-line split: the break nearest the middle that keeps both lines ≤ max
  let best = -1, bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    const score = Math.max(a.length, b.length) + (a.length > max || b.length > max ? 1000 : 0);
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

export function paginate(words: Word[], perLine: number): Page[] {
  const pages: Page[] = [];
  let cur: Word[] = [];
  const len = (ws: Word[]) => ws.map((w) => w.text).join(" ").length;
  const flush = () => { if (cur.length) pages.push({ lines: wrap(cur.map((w) => w.text), perLine), start: cur[0].start, end: cur[cur.length - 1].end }); cur = []; };
  words.forEach((w, i) => {
    if (cur.length && len([...cur, w]) > perLine * 2) flush();
    cur.push(w);
    const L = len(cur);
    const next = words[i + 1];
    const sentenceEnd = /[.!?]$/.test(w.text);
    const clause = /[,:;]$/.test(w.text);
    // break at sentence ends; at clause breaks once the page is reasonably full;
    // and before a long pause in the speech
    if ((sentenceEnd && L > perLine * 0.5) || (clause && L > perLine * 1.1) || (next && next.start - w.end > 0.45 && L > perLine * 0.6)) flush();
  });
  flush();
  // a page stays until the next one starts (or 0.5 s after its last word)
  return pages.map((p, i) => ({ ...p, start: p.start - 0.08, end: pages[i + 1] ? Math.min(pages[i + 1].start - 0.08, p.end + 1.2) : p.end + 0.5 }));
}

export function Captions({ seg }: { seg: Segment }) {
  const f = useCurrentFrame();
  const v = seg.layout === "v";
  const perLine = v ? 30 : !v && seg.shot.visual.kind === "phone" ? 30 : 50;
  const pages = useMemo(() => paginate(seg.words, perLine), [seg.words, perLine]);
  const t = f / FPS;
  const page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  const fin = interpolate(f, [Math.round(page.start * FPS), Math.round(page.start * FPS) + 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const fs = v ? 46 : 40;
  // 16:9 phone shots: the phone sits right of centre, so captions go in the left column.
  const side = !v && seg.shot.visual.kind === "phone";
  const pos: React.CSSProperties = v
    ? { left: 72, right: 150, top: 1132, height: 148, alignItems: "flex-start", justifyContent: "center" } // under the window, above the bottom third (y < 1280), off the right edge
    : side
      ? { left: 180, width: 720, top: 560, alignItems: "flex-start", justifyContent: "flex-start" }
      : { left: 0, right: 0, bottom: 26, alignItems: "flex-end", justifyContent: "center" };
  return (
    <div style={{ position: "absolute", display: "flex", ...pos, pointerEvents: "none" }}>
      <div style={{
        maxWidth: v ? 858 : 1360, fontFamily: FONT, fontWeight: 600, fontSize: fs, lineHeight: 1.28, color: "#fff", textAlign: side ? "left" : "center",
        background: "rgb(19,28,88)", padding: v ? "16px 28px" : "13px 30px", borderRadius: v ? 26 : 22,
        boxShadow: "0 10px 30px rgba(5,10,40,.25)", opacity: 0.35 + 0.65 * fin, transform: `translateY(${(1 - fin) * 4}px)`,
        alignSelf: v ? "center" : undefined, marginInline: v || side ? 0 : "auto",
      }}>
        {page.lines.map((l, i) => <div key={i} style={{ opacity: fin }}>{l}</div>)}
      </div>
    </div>
  );
}
