// LinkedIn Scout in the service worker (D54). The side panel connects a port named "linkedin" and
// sends "sync" or "mutuals"; this runs li-runner.ts in ONE LinkedIn tab inside the visible
// "StanLead Scout" group and streams state and log lines back. It runs only while the panel is
// open (closing it stops the session), only when "Allow Scout on LinkedIn" is on in Options and
// Chrome granted linkedin.com, tabs and tab groups. Nothing runs on a timer or at startup.
import { importConnections, postMutuals } from "./api";
import { allowedLinkedInUrl, type PageCmd, type PageReply } from "./li-read";
import type { NetworkRead } from "./li-net";
import { LinkedInRunner, type LiEvent, type LiTarget } from "./li-runner";
import type { LogLine } from "./scout-runner";
import { loadHelpers } from "./settings";
import { GROUP_TITLE } from "./tabs";

const LI_PERMS = { permissions: ["tabs", "tabGroups"], origins: ["https://www.linkedin.com/*"] };
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 1_500;

const ports = new Set<chrome.runtime.Port>();
let runner: LinkedInRunner | null = null;
let lines: LogLine[] = [];
let lastState: LiEvent | null = null;

function broadcast(e: LiEvent) {
  if (e.type === "log") lines = [...lines, e.line].slice(-200);
  else lastState = e;
  for (const p of ports) { try { p.postMessage(e); } catch { ports.delete(p); } }
}

function refuse(text: string) {
  broadcast({ type: "log", line: { kind: "Error", cls: "error", text } });
  broadcast({ type: "state", state: "stopped", mode: null, status: text, read: 0, saved: 0, done: 0, total: 0 });
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("stopped")); }, { once: true });
});

function waitLoaded(tabId: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(on); resolve(); };
    const on = (id: number, info: { status?: string }) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, LOAD_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(on);
  });
}

/** The one LinkedIn tab of a session: opened on first use, reused, closed at the end. */
export function liTab(windowId?: number) {
  let tabId: number | undefined;
  let groupId: number | undefined;
  return {
    async open(url: string) {
      const ok = allowedLinkedInUrl(url);
      if (!ok.ok) throw new Error(`refused ${url}: ${ok.why}`);   // checked again here, whatever the runner did
      const loaded = tabId === undefined ? null : waitLoaded(tabId);
      if (tabId === undefined) {
        const tab = await chrome.tabs.create({ url, active: false, ...(windowId !== undefined ? { windowId } : {}) });
        tabId = tab.id!;
        try {
          groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });
          await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "purple", collapsed: false });
        } catch { /* grouping is a courtesy; the tab is still visible */ }
        await waitLoaded(tabId);
      } else {
        await chrome.tabs.update(tabId, { url });
        await loaded;
      }
      await sleep(SETTLE_MS);
    },
    async page(cmd: PageCmd): Promise<PageReply> {
      if (tabId === undefined) return { ok: false, why: "no LinkedIn tab" };
      const tab = await chrome.tabs.get(tabId);
      // She may have used the tab herself: only act on a page Scout may be on (reading is always fine).
      if (cmd.op !== "read" && !allowedLinkedInUrl(tab.url ?? "").ok) return { ok: false, why: "the LinkedIn tab is on a page Scout doesn't act on" };
      await chrome.scripting.executeScript({ target: { tabId }, files: ["li-page.js"] });
      const [res] = await chrome.scripting.executeScript<PageReply, [PageCmd]>({
        target: { tabId }, func: (c: PageCmd) => (globalThis as unknown as { __stanleadLi: (c: PageCmd) => PageReply }).__stanleadLi(c), args: [cmd],
      });
      return res?.result ?? { ok: false, why: "the page gave no answer" };
    },
    /** D56: the graph read of the tab (li-net.ts networkRead): read only, on any page. */
    async read(): Promise<NetworkRead | { ok: false; why: string }> {
      if (tabId === undefined) return { ok: false, why: "no LinkedIn tab" };
      await chrome.scripting.executeScript({ target: { tabId }, files: ["li-page.js"] });
      const [res] = await chrome.scripting.executeScript<NetworkRead | { ok: false; why: string }>({
        target: { tabId }, func: () => (globalThis as unknown as { __stanleadLiNet: () => NetworkRead }).__stanleadLiNet(),
      });
      return res?.result ?? { ok: false, why: "the page gave no answer" };
    },
    async close() { if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {}); tabId = undefined; },
  };
}

type Start =
  | { type: "sync"; base: string; owner: string; cap?: number; windowId?: number }
  | { type: "mutuals"; base: string; owner: string; targets: LiTarget[]; windowId?: number };

async function start(msg: Start) {
  if (runner && (runner.state === "running" || runner.state === "paused")) return;
  lines = [];
  if (!msg.owner) return refuse("Set Your StanLead link in Options first.");
  if (!(await loadHelpers()).scoutAllow.linkedin) return refuse("Turn on \"Allow Scout on LinkedIn\" in Options first. It's off by default.");
  if (!(await chrome.permissions.contains(LI_PERMS).catch(() => false)))
    return refuse("Chrome hasn't given StanLead linkedin.com, tabs and tab groups. Press the button again and choose Allow.");
  const tab = liTab(msg.windowId);
  const r = new LinkedInRunner({
    open: url => tab.open(url),
    page: cmd => tab.page(cmd),
    close: () => tab.close(),
    importBatch: people => importConnections(msg.base, msg.owner, people),
    postMutuals: (t, mutuals, profileUrl) => postMutuals(msg.base, msg.owner, t.runId, { dId: t.dId, profileUrl, mutuals }),
    sleep,
    emit: broadcast,
  });
  runner = r;
  const job = msg.type === "sync" ? r.sync(msg.cap) : r.mutuals(Array.isArray(msg.targets) ? msg.targets : []);
  void job.catch(err => refuse((err as Error).message));
}

export function registerLinkedIn(): void {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "linkedin") return;
    ports.add(port);
    port.postMessage({ type: "snapshot", state: lastState, lines });
    port.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === "sync" || msg?.type === "mutuals") void start(msg as Start).catch(err => refuse(`LinkedIn Scout couldn't start: ${(err as Error).message}`));
      else if (msg?.type === "pause") runner?.pause();
      else if (msg?.type === "resume") runner?.resumeRun();
      else if (msg?.type === "stop") runner?.stop();
    });
    port.onDisconnect.addListener(() => {
      ports.delete(port);
      if (!ports.size) runner?.stop();   // runs only while its panel is open
    });
  });
}
