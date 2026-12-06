// The Scout panel: one button that asks the StanLead server to refresh saved people from public
// pages, and a live log of what it reports. The server does the browsing; this only listens.
import { runScout } from "./api";
import { scoutLine } from "./scout";
import { ensureAccess, loadSettings } from "./settings";
import { $ } from "./dom";

const run = $<HTMLButtonElement>("run"), stop = $<HTMLButtonElement>("stop");
const log = $("log"), status = $("status"), empty = $("empty");
let ctl: AbortController | null = null;

function add(item: { kind: string; cls: string; text: string; url?: string }): void {
  empty.hidden = true;
  const li = document.createElement("li");
  li.className = item.cls;
  const kind = document.createElement("span");
  kind.className = "kind"; kind.textContent = item.kind;
  li.append(kind);
  if (item.url && /^https?:/.test(item.url)) {
    const a = document.createElement("a");
    a.href = item.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = item.text;
    li.append(a);
  } else li.append(document.createTextNode(item.text));
  log.append(li);
  li.scrollIntoView({ block: "nearest" });
}

run.addEventListener("click", async () => {
  const s = await loadSettings();
  if (!s.owner) { status.textContent = "Set your StanLead link in Options first."; return; }
  if (!(await ensureAccess(s.base))) { status.textContent = `Chrome needs access to ${s.base}.`; return; }
  log.replaceChildren(); empty.hidden = false;
  ctl = new AbortController();
  run.disabled = true; stop.hidden = false; status.textContent = "Scout is reading public pages…";
  try {
    await runScout(s.base, s.owner, e => add(scoutLine(e)), ctl.signal);
    status.textContent = "Scout finished.";
  } catch (err) {
    if ((err as Error).name === "AbortError") status.textContent = "Stopped.";
    else { status.textContent = ""; add({ kind: "Error", cls: "error", text: `${(err as Error).message}. Is StanLead running at ${s.base}?` }); }
  } finally {
    run.disabled = false; stop.hidden = true; ctl = null;
  }
});

stop.addEventListener("click", () => ctl?.abort());
$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());

void loadSettings().then(s => {
  $("owner-line").textContent = s.owner ? `Your people: ${s.owner} on ${s.base}` : "Set your StanLead link in Options to use Scout.";
});
