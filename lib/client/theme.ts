// Light or dark: ?theme= wins, then the saved choice, then light. The <head> script in
// app/layout.tsx applies the same rule before paint, so there is no flash.
export type Theme = "light" | "dark";
export const THEME_KEY = "bridge.theme";

export function currentTheme(): Theme {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try { window.localStorage.setItem(THEME_KEY, t); } catch {}
}

// Runs inline in <head>, before the first paint.
export const THEME_BOOT = `(function(){try{var q=new URLSearchParams(location.search).get("theme");var t=q==="dark"||q==="light"?q:localStorage.getItem("${THEME_KEY}");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){}})()`;

// Calls back whenever data-theme changes on <html>.
export function watchTheme(cb: (t: Theme) => void) {
  const mo = new MutationObserver(() => cb(currentTheme()));
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => mo.disconnect();
}
