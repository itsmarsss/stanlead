// Registered by the service worker on the StanLead base URL only (D56; never any other site): tells
// the StanLead web app this extension is installed, so its "Build my network from LinkedIn" step
// can hand the scan to it. It sets attributes on the page's <html> and holds a port open, so the
// extension runs her waiting LinkedIn jobs while the app is open. It reads nothing on the page.
// - data-stanlead-extension = the extension's version
// - data-stanlead-linkedin = "on" | "off" ("Use my LinkedIn too")
// - data-stanlead-owner = "set" | "missing" (whether setup has her link)
// - data-stanlead-owner-link = her link from setup (D57), so the People page can offer "this is also
//   me" when the web app knows her by another link. Only ever on her StanLead server's own pages,
//   the server every extension call already sends that link to.
// - a "stanlead:indexing" event on window with { state, label, pages?, maxPages?, found? } as jobs run
import { SETTINGS_KEY } from "./settings";

const root = document.documentElement;
root.setAttribute("data-stanlead-extension", chrome.runtime.getManifest().version);

async function mark(): Promise<void> {
  const v = (await chrome.storage.local.get([SETTINGS_KEY]).catch(() => ({})) as Record<string, unknown>)[SETTINGS_KEY] as { linkedin?: boolean; owner?: string } | undefined;
  root.setAttribute("data-stanlead-linkedin", v?.linkedin ? "on" : "off");
  root.setAttribute("data-stanlead-owner", v?.owner ? "set" : "missing");
  if (v?.owner) root.setAttribute("data-stanlead-owner-link", v.owner); else root.removeAttribute("data-stanlead-owner-link");
}
void mark();
chrome.storage.onChanged.addListener((changes, area) => { if (area === "local" && changes[SETTINGS_KEY]) void mark(); });

function connect(): void {
  let port: chrome.runtime.Port;
  try { port = chrome.runtime.connect({ name: "stanlead-app" }); } catch { return; }
  const ping = setInterval(() => { try { port.postMessage({ type: "ping" }); } catch { clearInterval(ping); } }, 20_000);
  port.onMessage.addListener((m: { type?: string; status?: unknown }) => {
    if (m?.type === "li-index") window.dispatchEvent(new CustomEvent("stanlead:indexing", { detail: m.status }));
  });
  // The worker may restart: reconnect while the page is open.
  port.onDisconnect.addListener(() => { clearInterval(ping); setTimeout(connect, 2_000); });
}
connect();
