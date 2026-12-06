// Smart Scout in the service worker (D53). smart.html connects a port named "smart" and sends
// "start" with the session's tasks; this runs the agent (agent.ts) in one tab of the visible
// "StanLead Scout" group and streams the transcript back. The open port keeps the worker alive
// (smart.html also pings it); closing smart.html stops the session. Nothing runs on a timer.
import { HttpError } from "../api";
import { loadHelpers, loadSettings } from "../settings";
import { SmartAgent, type AgentEvent } from "./agent";
import { agentStep } from "./api";
import { observePage } from "./observe";
import { siteBlock, TEXT_MAX, toObservation, type Task } from "./plan";

const GROUP_TITLE = "StanLead Scout";
const LOAD_TIMEOUT_MS = 20_000;
const SETTLE_MS = 1_200;
const ALL_SITES = ["https://*/*", "http://*/*"];

const ports = new Set<chrome.runtime.Port>();
let agent: SmartAgent | null = null;
let backlog: AgentEvent[] = [];
let answer: ((ok: boolean) => void) | null = null;
let asking: string | null = null;

function broadcast(e: AgentEvent | { type: "ask"; origin: string | null }) {
  if (e.type !== "ask") backlog = [...backlog, e].slice(-300);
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
    const timer = setTimeout(done, LOAD_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(on);
    // A navigation just started may still report the old page as complete: look after a beat.
    setTimeout(() => void chrome.tabs.get(tabId).then(t => { if (t.status === "complete") done(); }, done), 400);
  });
}

const originOf = (url: string) => { try { return `*://*.${new URL(url).hostname.replace(/^www\./, "")}/*`; } catch { return ""; } };

/** One session's browser: a single tab in the Scout group, reused across a task's pages. */
function browser(windowId?: number) {
  let tabId: number | undefined;
  let groupId: number | undefined;
  const intoGroup = async (id: number) => {
    try {
      groupId = await chrome.tabs.group(groupId !== undefined ? { tabIds: [id], groupId } : { tabIds: [id], createProperties: { windowId } });
    } catch {
      groupId = await chrome.tabs.group({ tabIds: [id], createProperties: { windowId } });
    }
    await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "pink", collapsed: false });
  };
  const settle = async () => { await waitLoaded(tabId!); await sleep(SETTLE_MS); };
  return {
    async open(url: string) {
      if (tabId === undefined) {
        const tab = await chrome.tabs.create({ url, active: false, ...(windowId !== undefined ? { windowId } : {}) });
        tabId = tab.id!;
        try { await intoGroup(tabId); } catch { /* grouping is a courtesy; the tab is still visible */ }
      } else {
        await chrome.tabs.update(tabId, { url });
      }
      await settle();
    },
    async back() { if (tabId !== undefined) { await chrome.tabs.goBack(tabId); await settle(); } },
    async scroll() {
      if (tabId === undefined) return;
      await chrome.scripting.executeScript({ target: { tabId }, func: () => window.scrollBy(0, Math.round(window.innerHeight * 0.9)) });
      await sleep(400);
    },
    async observe(offset: number) {
      if (tabId === undefined) throw new Error("no page open");
      const [res] = await chrome.scripting.executeScript({ target: { tabId }, func: observePage, args: [offset, TEXT_MAX] });
      if (!res?.result) throw new Error("the page gave no text");
      return toObservation(res.result);
    },
    async close() { if (tabId !== undefined) { const id = tabId; tabId = undefined; await chrome.tabs.remove(id).catch(() => {}); } },
  };
}

type Start = { type: "start"; tasks: Task[]; windowId?: number; dropAllSites?: boolean };

async function start(msg: Start) {
  if (agent && (agent.state === "running" || agent.state === "paused")) return;
  const [settings, helpers] = await Promise.all([loadSettings(), loadHelpers()]);
  const tasks = (Array.isArray(msg.tasks) ? msg.tasks : []).filter(t => t && typeof t.firstUrl === "string" && !siteBlock(t.firstUrl, helpers.scoutAllow));
  backlog = [];
  const b = browser(msg.windowId);
  const ctl = new AbortController();
  const a = new SmartAgent({
    open: b.open, back: b.back, observe: b.observe, scroll: b.scroll, close: b.close,
    canRead: url => chrome.permissions.contains({ origins: [originOf(url)] }),
    askSite: url => new Promise<boolean>(resolve => {
      asking = originOf(url);
      answer = ok => { answer = null; asking = null; broadcast({ type: "ask", origin: null }); resolve(ok); };
      broadcast({ type: "ask", origin: asking });
    }),
    step: req => agentStep(settings.base, settings.owner, req, ctl.signal),
    sleep,
    emit: broadcast,
  }, helpers.scoutAllow);
  agent = a;
  try {
    if (!settings.owner) throw new HttpError("Set your StanLead link in the extension's Options first", 400);
    await a.run(tasks);
  } catch (err) {
    broadcast({ type: "line", line: { text: (err as Error).message, cls: "error" } });
  } finally {
    ctl.abort();
    // Access to every site was granted for this session only: give it back.
    if (msg.dropAllSites) await chrome.permissions.remove({ origins: ALL_SITES }).catch(() => false);
  }
}

/** Wires Smart Scout's port into the service worker. Called once from background.ts. */
export function registerSmart(): void {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "smart") return;
    ports.add(port);
    port.postMessage({ type: "snapshot", events: backlog, asking });
    port.onMessage.addListener((msg: { type?: string; ok?: boolean }) => {
      if (msg?.type === "start") void start(msg as Start);
      else if (msg?.type === "pause") agent?.pause();
      else if (msg?.type === "resume") agent?.resumeRun();
      else if (msg?.type === "stop") { answer?.(false); agent?.stop(); }
      else if (msg?.type === "site") answer?.(msg.ok === true);
      // "ping": a message on the port is enough to keep the worker awake during a session.
    });
    port.onDisconnect.addListener(() => {
      ports.delete(port);
      if (!ports.size) { answer?.(false); agent?.stop(); }   // Smart Scout runs only while its page is open
    });
  });
}
