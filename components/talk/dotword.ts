// The talk scene's "shout" word (D36): a word drawn as a hex grid of halftone dots behind the
// guide, sampled from an offscreen canvas. Dots hop from one word to the next with an arc,
// bob while idle, and fall away on drain(). Ported from the user's own NPC dialogue
// (bcfm shop, pebble-bay/js/dialogue.js) and sized to its canvas instead of the window.

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutBack = (k: number) => { const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };

type Dot = { sx: number; sy: number; sr: number; x: number; y: number; r: number; tx: number; ty: number; tr: number; start: number; dur: number; fall?: number; vy?: number };
export type ShoutOpts = { y?: number; maxH?: number; maxW?: number; x?: number };

export class DotWord {
  private g: CanvasRenderingContext2D;
  private parts: Dot[] = [];
  private dying: Dot[] = [];
  private word: string | null = null;
  private opts: ShoutOpts = {};
  private step = 10;
  private W = 0; private H = 0; private dpr = 1;
  color = "#000";
  font = "system-ui, sans-serif";
  still = false;                               // reduced motion: no hops, no bob

  constructor(private cv: HTMLCanvasElement) {
    this.g = cv.getContext("2d")!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = this.cv.getBoundingClientRect();
    this.W = Math.max(1, Math.round(r.width)); this.H = Math.max(1, Math.round(r.height));
    this.cv.width = this.W * this.dpr; this.cv.height = this.H * this.dpr;
    if (this.word) this.set(this.word, this.opts, true);
  }

  private sample(word: string, { y = 0.42, maxH = 0.4, maxW = 0.92, x = 0.5 }: ShoutOpts) {
    const { W, H } = this;
    const step = Math.max(7, Math.round(Math.max(W, 700) / 118));
    const oc = document.createElement("canvas");
    oc.width = W; oc.height = H;
    const g = oc.getContext("2d", { willReadFrequently: true })!;
    let size = H * maxH;
    const font = (s: number) => `800 ${s}px ${this.font}`;
    g.font = font(size);
    const m = g.measureText(word).width;
    if (m > W * maxW) size *= (W * maxW) / m;
    g.font = font(size);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "#000";
    g.fillText(word, W * x, H * y + size * 0.08);
    const data = g.getImageData(0, 0, W, H).data;
    const pts: { x: number; y: number }[] = [];
    let row = 0;
    for (let yy = step / 2; yy < H; yy += step * 0.87, row++) {
      for (let xx = (row % 2 ? step / 2 : 0) + step / 2; xx < W; xx += step) {
        if (data[((yy | 0) * W + (xx | 0)) * 4 + 3] > 120) pts.push({ x: xx, y: yy });
      }
    }
    return { pts, step };
  }

  set(word: string, opts: ShoutOpts = {}, instant = false) {
    this.word = word; this.opts = opts;
    const { pts, step } = this.sample(word, opts);
    this.step = step;
    const now = performance.now() / 1000;
    const snap = instant || this.still;
    const old = this.parts.filter(p => !p.fall).sort((a, b) => a.x - b.x);
    pts.sort((a, b) => a.x - b.x);
    const used = new Set<number>();
    this.parts = pts.map((p, i) => {
      const si = old.length ? Math.floor((i * old.length) / pts.length) : -1;
      const src = si >= 0 ? old[si] : null;
      if (src) used.add(si);
      const sx = snap ? p.x : src ? src.x : p.x + (Math.random() - 0.5) * 60;
      const sy = snap ? p.y : src ? src.y : p.y + 80 + Math.random() * 60;
      const tr = step * 0.44 * (0.85 + Math.random() * 0.3);
      return { sx, sy, sr: snap ? tr : src ? src.r : 0, x: sx, y: sy, r: snap ? tr : 0, tx: p.x, ty: p.y, tr,
        start: snap ? -1e9 : now + (p.x / this.W) * 0.32 + Math.random() * 0.06, dur: 0.6 };
    });
    if (!snap) old.forEach((o, i) => {
      if (!used.has(i)) this.dying.push({ ...o, sx: o.x, sy: o.y, sr: o.r, tx: o.x, ty: o.y + 40, tr: 0, start: now + Math.random() * 0.12, dur: 0.35 });
    });
    if (this.still) this.draw();
  }

  drain() {
    const now = performance.now() / 1000;
    for (const p of this.parts) { p.fall = now + (p.x / this.W) * 0.3 + Math.random() * 0.05; p.vy = -120 - Math.random() * 120; }
    this.word = null;
  }

  render(dt: number) {
    const now = performance.now() / 1000;
    const step = this.step;
    const move = (p: Dot) => {
      if (p.fall && now > p.fall) {
        p.vy = (p.vy ?? 0) + 2200 * dt; p.y += p.vy * dt; p.r *= 1 - dt * 1.5;
        return p.y < this.H + 40;
      }
      const k = clamp01((now - p.start) / p.dur);
      const e = easeOutBack(k);
      p.x = p.sx + (p.tx - p.sx) * e;
      p.y = p.sy + (p.ty - p.sy) * e - Math.sin(Math.PI * k) * step * 2.2;
      p.r = (p.sr + (p.tr - p.sr) * k) * (1 - 0.45 * Math.sin(Math.PI * k));
      if (k >= 1) {
        p.y += Math.sin(now * 2.2 + p.tx * 0.012) * step * 0.14;
        p.r *= 1 + 0.08 * Math.sin(now * 3 + p.tx * 0.02 + p.ty * 0.03);
        p.sx = p.x; p.sy = p.y; p.sr = p.r;
        p.start = -1e9;
      }
      return k < 1 || p.tr > 0;
    };
    this.parts = this.parts.filter(move);
    this.dying = this.dying.filter(p => { move(p); return now < p.start + p.dur; });
    this.draw();
  }

  draw() {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    g.fillStyle = this.color;
    g.beginPath();
    for (const list of [this.parts, this.dying]) {
      for (const p of list) {
        const r = this.still ? p.tr : p.r;
        if (r <= 0.3) continue;
        g.moveTo(p.x + r, p.y);
        g.arc(this.still ? p.tx : p.x, this.still ? p.ty : p.y, r, 0, Math.PI * 2);
      }
    }
    g.fill();
  }
}

// A seeded random, so a speaker's bubble always boils the same way.
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The speech bubble's outline: a jittered rounded rect with a tail, as an SVG path. Three seeds
// swapped every 0.13 s make the hand-drawn "boil". The tail points left (at the guide beside
// the bubble) or up (at the guide above it, on phones).
export function bubblePath(w: number, h: number, seed: number, tail: "left" | "up" = "left") {
  const rnd = rng(seed);
  const r = Math.min(30, h / 2 - 2, w / 2 - 2), pts: [number, number, boolean][] = [];
  const add = (x: number, y: number, sharp = false) => pts.push([x, y, sharp]);
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 38));
    for (let i = 0; i < n; i++) add(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n);
  };
  const arc = (cx: number, cy: number, a0: number, a1: number) => { for (let i = 0; i < 3; i++) { const a = a0 + ((a1 - a0) * i) / 3; add(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } };
  arc(r, r, Math.PI, Math.PI * 1.5);
  if (tail === "up") {
    const x0 = Math.min(w - r - 60, 44);
    seg(r, 0, x0, 0);
    add(x0, 0); add(x0 - 6, -34, true); add(x0 + 30, 0);
    seg(x0 + 30, 0, w - r, 0);
  } else seg(r, 0, w - r, 0);
  arc(w - r, r, -Math.PI / 2, 0);
  seg(w, r, w, h - r);
  arc(w - r, h - r, 0, Math.PI / 2);
  seg(w - r, h, r, h);
  arc(r, h - r, Math.PI / 2, Math.PI);
  if (tail === "left") {
    seg(0, h - r, 0, h * 0.74);
    add(0, h * 0.74);
    add(-44, h * 0.7, true);
    add(0, h * 0.5);
    seg(0, h * 0.5, 0, r);
  } else seg(0, h - r, 0, r);
  const j = pts.map(([x, y, s]) => [x + (rnd() - 0.5) * 6, y + (rnd() - 0.5) * 6, s] as const);
  const mid = (a: readonly [number, number, ...unknown[]], b: readonly [number, number, ...unknown[]]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = j.length;
  const m0 = mid(j[n - 1], j[0]);
  let d = `M${m0[0].toFixed(1)},${m0[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p = j[i], q = j[(i + 1) % n], m = mid(p, q);
    if (p[2]) d += `L${p[0].toFixed(1)},${p[1].toFixed(1)}L${m[0].toFixed(1)},${m[1].toFixed(1)}`;
    else d += `Q${p[0].toFixed(1)},${p[1].toFixed(1)} ${m[0].toFixed(1)},${m[1].toFixed(1)}`;
  }
  return d + "Z";
}

// The line split into characters with their reveal times: 30 ms a character, a beat after
// . ! ? and a shorter one after a comma (not inside numbers like 3,000 or 1.5). "**x**" marks
// stressed words.
export type Glyph = { ch: string; at: number; b: boolean };
export function glyphs(text: string, perChar = 0.03): { words: Glyph[][]; total: number } {
  const words: Glyph[][] = [];
  let t = 0.12, bold = false, cur: Glyph[] | null = null;
  const plain = text;
  for (let i = 0; i < plain.length; i++) {
    if (plain.startsWith("**", i)) { bold = !bold; i++; continue; }
    const c = plain[i];
    if (c === " ") { cur = null; words.push([{ ch: " ", at: t, b: false }]); continue; }
    if (!cur) { cur = []; words.push(cur); }
    cur.push({ ch: c, at: t, b: bold });
    const prev = plain[i - 1] ?? "", next = plain[i + 1] ?? "";
    const inNumber = /[,.]/.test(c) && /\d/.test(prev) && /\d/.test(next);
    t += perChar + (!inNumber && ".!?".includes(c) ? 0.18 : !inNumber && c === "," ? 0.08 : 0);
  }
  return { words, total: t };
}
