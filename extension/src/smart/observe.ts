// Smart Scout's page reader (D53). The service worker passes this function to
// chrome.scripting.executeScript, which serialises it into the agent's tab, so it must not refer
// to anything outside its own body. Reads what the page shows, once: url, title, the visible text
// from `offset` (≤ `max` chars) and the visible links (text + href). No form fields, no cookies.
import type { RawObservation } from "./plan";

export function observePage(offset: number, max: number): RawObservation {
  const full = (document.body?.innerText ?? "").split(/\n+/).map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  const links: { text: string; href: string }[] = [];
  const seen = new Set<string>();
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"))) {
    const r = a.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || (offset > 0 && r.bottom < 0)) continue;   // hidden, or above what a scroll moved past
    const st = getComputedStyle(a);
    if (st.visibility === "hidden" || st.display === "none") continue;
    const href = a.href;
    if (!/^https?:/.test(href) || seen.has(href)) continue;
    const text = (a.innerText || a.getAttribute("aria-label") || a.title || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    seen.add(href);
    links.push({ text: text.slice(0, 200), href });
    if (links.length >= 150) break;
  }
  return { url: location.href, title: document.title, text: full.slice(offset, offset + max), links };
}
