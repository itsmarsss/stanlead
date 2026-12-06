// How StanLead's LinkedIn tab is scrolled and pressed (D59), with the page script and CDP injected
// so it's tested with fakes in Node. With the debugger attached (cdp.ts):
// - scroll: real mouse-wheel steps at the centre of the list's own scroll container, a frame after
//   each so the background tab renders and LinkedIn's lazy loading runs, until the list grows (a
//   new last card or more cards) or it is at the bottom and nothing came for GROW_MS. "to bottom"
//   keeps going until the bottom stays the bottom (a search page's last cards and Next render late).
// - click: the page script finds the allowed control (findControl's rules), scrolls it into view
//   and checks nothing covers it; then a real click at that point.
// - read: one frame first, so what is read is what LinkedIn rendered.
// Without the debugger (refused, or she pressed Cancel) it falls back to the page script alone,
// as before D59: scroll by script and press with element.click().
import type { CdpTab } from "./cdp";
import type { Control, Measure, PageCmd, PageReply } from "./li-read";

/** How long the list may take to grow after a scroll at the bottom (LinkedIn's fetch). */
export const GROW_MS = 6_000;
/** How long a scroll in the middle of the list waits for late cards before moving on. */
export const QUIET_MS = 900;
/** "To bottom": how long the bottom must stay the bottom (late cards, the Next button). */
export const BOTTOM_MS = 2_000;
export const POLL_MS = 300;
/** Wheel steps one scroll may take looking for more (a long list already loaded). */
export const MAX_WHEELS = 40;

export interface DriveDeps {
  /** Runs one command in the tab's page script (li-read.ts pageCommand). */
  script(cmd: PageCmd): Promise<PageReply>;
  /** The attached debugger session, or null (never attached, refused, or detached). */
  cdp(): CdpTab | null;
  sleep(ms: number): Promise<void>;
  now(): number;
}

const measured = async (d: DriveDeps): Promise<Measure | { why: string }> => {
  const r = await d.script({ op: "measure" });
  return r.ok && "measure" in r ? r.measure : { why: r.ok ? "the page didn't say where its list is" : r.why };
};

const grew = (a: Measure, b: Measure) => b.count > a.count || (b.last !== a.last && b.last !== "");

/**
 * Scrolls for more: wheel steps until the list grows, or until it sits at the bottom with nothing
 * new for GROW_MS. toBottom: until the bottom stays the bottom (growth along the way is fine).
 */
async function wheelFor(d: DriveDeps, cdp: CdpTab, toBottom: boolean): Promise<PageReply> {
  const first = await measured(d);
  if (!("x" in first)) return { ok: false, why: first.why };
  let m = first, any = false;
  for (let i = 0; i < MAX_WHEELS; i++) {
    const before = m;
    await cdp.wheel(m.x, m.y, m.step);
    const start = d.now();
    for (;;) {
      await d.sleep(POLL_MS);
      await cdp.frame();
      const now = await measured(d);
      if (!("x" in now)) return { ok: false, why: now.why };
      m = now;
      if (grew(before, m)) { any = true; if (!toBottom) return { ok: true, scrolled: true, grew: true, atBottom: m.atBottom }; break; }
      const waited = d.now() - start;
      if (!m.atBottom && waited >= QUIET_MS) break;          // moved down; nothing new yet: wheel again
      if (m.atBottom && waited >= (toBottom ? BOTTOM_MS : GROW_MS)) return { ok: true, scrolled: true, grew: any, atBottom: true };
      if (cdp.detached()) return { ok: false, why: "the debugger detached" };
    }
    if (m.top === before.top && !m.atBottom && !grew(before, m)) {
      // The wheel didn't move it (the point isn't over the list): the script scrolls instead.
      await d.script({ op: "scroll" });
      await cdp.frame();
    }
  }
  return { ok: true, scrolled: true, grew: any, atBottom: m.atBottom };
}

/** Presses the allowed control with a real click where the page says it is. */
async function clickAt(d: DriveDeps, cdp: CdpTab, control: Control): Promise<PageReply> {
  let at = await d.script({ op: "locate", control });
  if (!at.ok || !("at" in at)) return at.ok ? { ok: false, why: "the page didn't say where the button is" } : at;
  await cdp.frame();                                         // render the scroll into view, then look again
  at = await d.script({ op: "locate", control });
  if (!at.ok || !("at" in at)) return at.ok ? { ok: false, why: "the page didn't say where the button is" } : at;
  await cdp.click(at.at.x, at.at.y);
  await cdp.frame();
  return { ok: true, clicked: control };
}

/** One page command, the CDP way when attached, else the page script's. */
export async function drive(d: DriveDeps, cmd: PageCmd): Promise<PageReply> {
  const cdp = d.cdp();
  if (!cdp || cdp.detached()) return d.script(cmd);
  if (cmd.op === "read") { await cdp.frame(); return d.script(cmd); }
  if (cmd.op === "scroll") return wheelFor(d, cdp, cmd.to === "bottom");
  if (cmd.op === "click") return clickAt(d, cdp, cmd.control);
  return d.script(cmd);
}
