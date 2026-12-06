import { useCallback, useEffect, useRef, useState } from "react";
import type { Pos, SlideDef } from "./types";

// Deck position, kept in the URL hash (#/slide/step, 1-based slide) so a reload stays put, and
// mirrored over a BroadcastChannel so the presenter window and the audience window move together.
const CHANNEL = "bridge-deck";

const read = (n: number): Pos => {
  const m = location.hash.match(/^#\/(\d+)(?:\/(\d+))?/);
  if (!m) return { slide: 0, step: 0 };
  return { slide: Math.min(Math.max(+m[1] - 1, 0), n - 1), step: +(m[2] ?? 0) };
};

export function useDeck(slides: SlideDef[]) {
  const [pos, setPos] = useState<Pos>(() => read(slides.length));
  const chan = useRef<BroadcastChannel | null>(null);
  const remote = useRef(false);

  useEffect(() => {
    const c = new BroadcastChannel(CHANNEL);
    c.onmessage = (e: MessageEvent<Pos>) => { remote.current = true; setPos(e.data); };
    chan.current = c;
    return () => c.close();
  }, []);

  useEffect(() => {
    const h = `#/${pos.slide + 1}/${pos.step}`;
    if (location.hash !== h) history.replaceState(null, "", h);
    if (remote.current) { remote.current = false; return; }
    chan.current?.postMessage(pos);
  }, [pos]);

  const next = useCallback(() => setPos(p => {
    if (p.step < slides[p.slide].steps - 1) return { slide: p.slide, step: p.step + 1 };
    return p.slide < slides.length - 1 ? { slide: p.slide + 1, step: 0 } : p;
  }), [slides]);

  const prev = useCallback(() => setPos(p => {
    if (p.step > 0) return { slide: p.slide, step: p.step - 1 };
    return p.slide > 0 ? { slide: p.slide - 1, step: slides[p.slide - 1].steps - 1 } : p;
  }), [slides]);

  const goto = useCallback((slide: number, step = 0) =>
    setPos({ slide: Math.min(Math.max(slide, 0), slides.length - 1), step }), [slides]);

  // Keys: → space PageDown click = next; ← PageUp = back; Home/End; 1-9 jump to a slide;
  // F full screen; B blank to night; P opens the presenter window.
  const [blank, setBlank] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (["ArrowRight", " ", "PageDown", "ArrowDown", "Enter"].includes(k)) { e.preventDefault(); next(); }
      else if (["ArrowLeft", "PageUp", "ArrowUp", "Backspace"].includes(k)) { e.preventDefault(); prev(); }
      else if (k === "Home") goto(0);
      else if (k === "End") goto(slides.length - 1);
      else if (/^[1-9]$/.test(k)) goto(+k - 1);
      else if (k === "f" || k === "F") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      else if (k === "b" || k === "B" || k === ".") setBlank(b => !b);
      else if (k === "p" || k === "P") window.open(`${location.pathname}?present${location.hash}`, "bridge-presenter", "width=1280,height=800");
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [next, prev, goto, slides.length]);

  return { pos, next, prev, goto, blank };
}
