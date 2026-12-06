import { useEffect, type RefObject } from "react";

// Plus Jakarta Sans gives "." and "," about 0.13 em of left bearing and no kerning pair, which
// at headline sizes with the deck's tight tracking reads as "proposes ." So on big, bold text,
// each stop that follows a letter is pulled in. It watches the slide DOM, so it also catches
// text that SplitText splits after mount (a stop split into its own element gets the margin
// itself). Mono and SVG text are left alone.
const MIN_PX = 44, MIN_WEIGHT = 600, PULL = "-0.07em";
const STOP = /(?<=\S)([.,])/;

export function useTightPunctuation(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0;
    const run = () => { raf = 0; tighten(el); };
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(run); });
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    run();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [root]);
}

function tighten(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text, p = t.parentElement;
    if (!p || p.dataset.tp || p instanceof SVGElement || !/[.,]/.test(t.data)) continue;
    hits.push(t);
  }
  for (const t of hits) {
    const p = t.parentElement!;
    const cs = getComputedStyle(p);
    if (parseFloat(cs.fontSize) < MIN_PX || +cs.fontWeight < MIN_WEIGHT || /mono/i.test(cs.fontFamily)) continue;
    const s = t.data.trim();
    if ((s === "." || s === ",") && p.childNodes.length === 1) {
      // SplitText char: the stop is its own element, so only pull it if a letter precedes it.
      const prev = p.previousElementSibling?.textContent ?? "";
      if (prev && !/\s$/.test(prev)) { p.style.marginLeft = PULL; p.dataset.tp = "1"; }
      continue;
    }
    if (!STOP.test(t.data)) continue;
    const frag = document.createDocumentFragment();
    for (const part of t.data.split(STOP)) {
      if (part === "." || part === ",") {
        const span = document.createElement("span");
        span.dataset.tp = "1";
        span.style.marginLeft = PULL;
        span.textContent = part;
        frag.append(span);
      } else if (part) frag.append(part);
    }
    t.replaceWith(frag);
  }
}
