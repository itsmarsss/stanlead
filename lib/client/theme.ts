// Light or dark: ?theme= wins, then the user's saved choice, then the system setting
// (prefers-color-scheme), followed live. The <head> script in app/layout.tsx applies the same
// rule before paint, so there is no flash. Picking the theme the system already uses clears the
// saved choice, so the page goes back to following the system (dev/brand/palette.md).
export type Theme = "light" | "dark";
// A new key: choices saved under the old one ("bridge.theme", default light) no longer pin light.
export const THEME_KEY = "stanlead.theme";
const DARK_Q = "(prefers-color-scheme: dark)";

export function currentTheme(): Theme {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function systemTheme(): Theme {
  return typeof window !== "undefined" && window.matchMedia?.(DARK_Q).matches ? "dark" : "light";
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    if (t === systemTheme()) window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, t);
  } catch {}
}

// Runs inline in <head>, before the first paint. With no ?theme= and no saved choice it follows
// the system, including when the system switches while the page is open.
export const THEME_BOOT = `(function(){try{var d=document.documentElement,m=matchMedia("${DARK_Q}"),q=new URLSearchParams(location.search).get("theme");function pick(){var t=q==="dark"||q==="light"?q:localStorage.getItem("${THEME_KEY}");d.dataset.theme=t==="dark"||t==="light"?t:(m.matches?"dark":"light")}pick();m.addEventListener("change",pick)}catch(e){}})()`;

// Calls back whenever data-theme changes on <html>.
export function watchTheme(cb: (t: Theme) => void) {
  const mo = new MutationObserver(() => cb(currentTheme()));
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}
