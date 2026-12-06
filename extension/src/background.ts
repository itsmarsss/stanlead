// The service worker (D52). Two jobs, both started by the user:
// 1. Browser Scout: the side panel sends "start" with the pages to visit; this runs the loop
//    (scout-runner.ts) and streams state and log lines back. It runs only while the panel is
//    open: closing the panel stops it. Nothing here runs on a timer or at startup.
// 2. The LinkedIn Save button (opt-in): its in-page panel asks this worker to save, because a
//    content script's request would come from linkedin.com, which StanLead's CORS refuses.
import { HttpError, ingestPage, listPeople, savePerson, type SaveBody } from "./api";
import type { VisibleRead } from "./extract";
import { isPublicPage, type QueueItem } from "./scout-plan";
import { ScoutRunner, type LogLine, type RunnerEvent } from "./scout-runner";
import { loadSettings } from "./settings";
import { registerLinkedIn } from "./li-worker";
import { registerSmart } from "./smart/worker";

const GROUP_TITLE = "StanLead Scout";
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 1_200;

const ports = new Set<chrome.runtime.Port>();
let runner: ScoutRunner | null = null;
let lines: LogLine[] = [];
let lastState: RunnerEvent | null = null;

function broadcast(e: RunnerEvent) {
  if (e.type === "log") lines = [...lines, e.line].slice(-200);
  else lastState = e;
  for (const p of ports) { try { p.postMessage(e); } catch { ports.delete(p); } }
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("stopped")); }, { once: true });
});

function waitLoaded(tabId: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(on); resolve(); };
    const on = (id: number, info: { status?: string }) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, LOAD_TIMEOUT_MS);   // read whatever loaded
    chrome.tabs.onUpdated.addListener(on);
    void chrome.tabs.get(tabId).then(t => { if (t.status === "complete") done(); }, done);
  });
}

let groupId: number | undefined;
async function intoGroup(tabId: number, windowId?: number) {
  try {
    groupId = await chrome.tabs.group(groupId !== undefined ? { tabIds: [tabId], groupId } : { tabIds: [tabId], createProperties: { windowId } });
  } catch {
    groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });   // the old group closed with its last tab
  }
  await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "pink", collapsed: false });
}

/** Opens the page in a background tab in the visible "StanLead Scout" group, reads it, closes it. */
async function readInTab(url: string, windowId?: number): Promise<VisibleRead> {
  const tab = await chrome.tabs.create({ url, active: false, ...(windowId !== undefined ? { windowId } : {}) });
  const tabId = tab.id!;
  try {
    try { await intoGroup(tabId, windowId); } catch { /* grouping is a courtesy; the tab is still visible */ }
    await waitLoaded(tabId);
    await sleep(SETTLE_MS);
    await chrome.scripting.executeScript({ target: { tabId }, files: ["scout-read.js"] });
    const [res] = await chrome.scripting.executeScript<VisibleRead | undefined>({
      target: { tabId }, func: () => (globalThis as { __stanleadScoutRead?: VisibleRead }).__stanleadScoutRead,
    });
    if (!res?.result) throw new Error("the page gave no text");
    return res.result;
  } finally {
    await chrome.tabs.remove(tabId).catch(() => {});
  }
}

const bareHost = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };

type Start = { type: "start"; queue: QueueItem[]; base: string; owner: string; windowId?: number };

/** A run that can't start says why in the panel: a stopped state and an Error line. */
function refuse(text: string) {
  broadcast({ type: "log", line: { kind: "Error", cls: "error", text } });
  broadcast({ type: "state", state: "stopped", done: 0, total: 0, status: text });
}

async function start(msg: Start) {
  if (runner && (runner.state === "running" || runner.state === "paused")) return;
  const queue = (Array.isArray(msg.queue) ? msg.queue : []).filter(q => q && typeof q.url === "string" && isPublicPage(q.url));
  lines = [];
  if (!queue.length) return refuse("Nothing to scout: none of the pages is a public web page.");
  if (!chrome.tabs?.create || !chrome.tabGroups || !(await chrome.permissions.contains({ permissions: ["tabs", "tabGroups"] }).catch(() => false)))
    return refuse("Scout can't open tabs: Chrome hasn't given StanLead the tabs and tab groups permissions. Press Run Scout in this browser and choose Allow.");
  const r = new ScoutRunner({
    read: url => readInTab(url, msg.windowId),
    ingest: (item, page) => ingestPage(msg.base, {
      owner: msg.owner, personKey: item.personKey,
      // The saved url when the page stayed on its site (a redirect to www. or https), else where it landed.
      url: bareHost(page.url) === bareHost(item.url) ? item.url : page.url,
      title: page.title, text: page.text, links: page.links,
    }),
    sleep,
    emit: broadcast,
  });
  runner = r;
  void r.run(queue).catch(err => broadcast({ type: "log", line: { kind: "Error", cls: "error", text: (err as Error).message } }));
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "scout") return;
  ports.add(port);
  port.postMessage({ type: "snapshot", state: lastState, lines });
  port.onMessage.addListener((msg: { type?: string }) => {
    if (msg?.type === "start") void start(msg as Start).catch(err => refuse(`Scout couldn't start: ${(err as Error).message}`));
    else if (msg?.type === "ping") { /* keeps this worker awake while a run is live */ }
    else if (msg?.type === "pause") runner?.pause();
    else if (msg?.type === "resume") runner?.resumeRun();
    else if (msg?.type === "stop") runner?.stop();
  });
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size) runner?.stop();   // Scout runs only while its panel is open
  });
});

// The LinkedIn Save button's in-page panel: one save, only from a linkedin.com/in/ tab.
chrome.runtime.onMessage.addListener((msg: { type?: string; body?: SaveBody }, sender, sendResponse) => {
  if (msg?.type !== "stanlead.save") return;
  if (sender.id !== chrome.runtime.id || !sender.tab || !/^https:\/\/www\.linkedin\.com\/in\//.test(sender.url ?? "")) {
    sendResponse({ ok: false, error: "Not allowed from this page" });
    return;
  }
  void (async () => {
    try {
      const s = await loadSettings();
      if (!s.owner) throw new Error("Set your StanLead link in the extension's Options first");
      const body = msg.body!;
      if (!body?.person?.name || !body.person.url) throw new Error("Nothing to save");
      const res = await savePerson(s.base, { ...body, owner: s.owner });
      let count: number | undefined;
      try { count = (await listPeople(s.base, s.owner)).length; } catch { /* a nicety */ }
      sendResponse({ ok: true, merged: res.merged, count, peopleUrl: `${s.base}/dev/lab#people` });
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof HttpError ? err.message : `${(err as Error).message}` });
    }
  })();
  return true;
});

// Smart Scout (D53): the goal-driven agent, on its own port from smart.html.
registerSmart();

// LinkedIn Scout (D54): her own LinkedIn, on its own port from the side panel.
registerLinkedIn();
