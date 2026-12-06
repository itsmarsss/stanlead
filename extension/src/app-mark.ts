// Registered by the service worker on the StanLead base URL only (D56; never any other site): tells
// the StanLead web app this extension is installed, so its "Build my network from LinkedIn" step
// can hand the scan to it. It sets attributes on the page's <html> and holds a port open, so the
// extension runs her waiting LinkedIn jobs while the app is open. It reads nothing on the page.
// - data-stanlead-extension = the extension's version
// - data-stanlead-linkedin = "on" | "off" ("Use my LinkedIn too")
// - data-stanlead-signed-in = "yes" | "no" (whether this browser is signed in with her phone)
// - a "stanlead:indexing" event on window with { state, label, pages?, maxPages?, found? } as jobs run
// Nothing about who she is (no link, number or token) is ever put on the page.
import { appMarks, SETTINGS_KEY } from "./settings";

const root = document.documentElement;
root.setAttribute("data-stanlead-extension", chrome.runtime.getManifest().version);
// Older builds marked her link here; a page that outlived an update must not keep it.
root.removeAttribute("data-stanlead-owner");
root.removeAttribute("data-stanlead-owner-link");

async function mark(): Promise<void> {
  const local = await chrome.storage.local.get([SETTINGS_KEY]).catch(() => ({} as Record<string, unknown>));
  for (const [k, v] of Object.entries(appMarks(local))) root.setAttribute(k, v);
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
