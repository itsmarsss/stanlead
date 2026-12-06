// The theme on every extension page (popup, Options, side panel, Smart Scout). Loaded as its own
// script in <head> so data-theme is set before first paint: from a localStorage copy at once
// (extension pages share one origin), then from chrome.storage, then live on any change.
import { loadTheme, parseTheme, resolveTheme, THEME_KEY, type ThemePref } from "./settings";

const CACHE = "stanlead-theme";
const media = matchMedia("(prefers-color-scheme: dark)");
let pref: ThemePref = "system";

function apply(p: ThemePref): void {
  pref = p;
  document.documentElement.dataset.theme = resolveTheme(p, media.matches);
  try { localStorage.setItem(CACHE, p); } catch { /* the copy only speeds up first paint */ }
}

try { apply(parseTheme(localStorage.getItem(CACHE))); } catch { apply("system"); }
void loadTheme().then(apply);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && THEME_KEY in changes) apply(parseTheme(changes[THEME_KEY].newValue));
});
media.addEventListener("change", () => apply(pref));
