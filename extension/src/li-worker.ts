// LinkedIn Scout in the service worker (D54). The side panel connects a port named "linkedin" and
// sends "sync" or "mutuals"; this runs li-runner.ts in ONE LinkedIn tab inside the visible
// "StanLead Scout" group and streams state and log lines back. It runs only while the panel is
// open (closing it stops the session), only when "Allow Scout on LinkedIn" is on in Options and
// Chrome granted linkedin.com, tabs and tab groups. Nothing runs on a timer or at startup.
import { importConnections, postMutuals } from "./api";
import { attachTab, type CdpTab } from "./cdp";
import { drive } from "./li-drive";
import { allowedLinkedInUrl, LI_ORIGIN, type PageCmd, type PageReply } from "./li-read";
import type { NetworkRead } from "./li-net";
import { LinkedInRunner, type LiEvent, type LiTarget } from "./li-runner";
import type { LogLine } from "./scout-runner";
import { loadHelpers } from "./settings";
import { GROUP_TITLE } from "./tabs";
import { TEST_MODE } from "./test-mode";

export const LI_PERMS = { permissions: ["tabs", "tabGroups"], origins: [`${LI_ORIGIN}/*`] };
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

/** Resolves when the tab finished loading. A new tab may have loaded already (checkNow); a navigated one hasn't. */
function waitLoaded(tabId: number, checkNow = false): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); clearInterval(poll); chrome.tabs.onUpdated.removeListener(on); resolve(); };
    const on = (id: number, info: { status?: string }) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, LOAD_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(on);
    // A new background tab's "complete" can come and go unseen while the group and the debugger are set up.
    const check = () => void chrome.tabs.get(tabId).then(t => { if (t.status === "complete") done(); }, done);
    const poll = checkNow ? setInterval(check, 500) : undefined;
    if (checkNow) check();
  });
}

/** What a LinkedIn tab tells its job: a line for the log, and Stop (she cancelled the debugger, or closed the tab). */
export interface LiTabHooks { note?(text: string): void; stop?(why: string): void }

type PageGlobals = { __stanleadLi?: (c: PageCmd) => PageReply; __stanleadLiNet?: () => NetworkRead };

/**
 * The one LinkedIn tab of a session: opened on first use (in the background, in the StanLead
 * group), reused, closed at the end. D59: the debugger is attached to this tab only, from the
 * first open until close(), so scrolling and Next are real input in a tab Chrome renders (cdp.ts,
 * li-drive.ts). If Chrome refuses, it says so in the log and uses the page script alone.
 */
export function liTab(windowId?: number, hooks: LiTabHooks = {}) {
  let tabId: number | undefined;
  let groupId: number | undefined;
  let cdp: CdpTab | null = null;

  async function attach(id: number) {
    if (TEST_MODE?.noCdp || !chrome.debugger) {
      hooks.note?.("Reading LinkedIn without browser control (page scripts only): a long list may stop at the first screen.");
      return;
    }
    const r = await attachTab(chrome.debugger, id, reason => {
      cdp = null;
      if (reason === "canceled_by_user") hooks.stop?.("You stopped StanLead's browser control (Cancel on Chrome's bar). Scout stopped.");
      else if (reason === "target_closed") hooks.stop?.("The LinkedIn tab closed. Scout stopped.");
      else hooks.note?.(`Browser control ended (${reason}); going on with page scripts.`);
    });
    if ("why" in r) hooks.note?.(`Chrome didn't let StanLead control the LinkedIn tab (${r.why}), so it reads with page scripts: a long list may stop at the first screen.`);
    else cdp = r;
  }

  /**
   * Runs one call in the page script, injecting li-page.js first if the page doesn't have it yet
   * (a new page). The funcs are serialised into the page, so they only use their argument.
   */
  async function inPage<T>(func: (a: PageCmd | null) => T | null, arg: PageCmd | null): Promise<T | null> {
    const run = async () => (await chrome.scripting.executeScript<T | null, [PageCmd | null]>({ target: { tabId: tabId! }, func, args: [arg] }))[0]?.result ?? null;
    const first = await run();
    if (first !== null) return first;
    await chrome.scripting.executeScript({ target: { tabId: tabId! }, files: ["li-page.js"] });
    return run();
  }
  const pageCmd = (c: PageCmd | null) => (globalThis as unknown as PageGlobals).__stanleadLi?.(c!) ?? null;
  const netRead = () => (globalThis as unknown as PageGlobals).__stanleadLiNet?.() ?? null;
  const script = async (cmd: PageCmd): Promise<PageReply> => (await inPage<PageReply>(pageCmd, cmd)) ?? { ok: false, why: "the page gave no answer" };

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
        await attach(tabId);
        await waitLoaded(tabId, true);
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
      return drive({ script, cdp: () => cdp, sleep: ms => sleep(ms), now: () => Date.now() }, cmd);
    },
    /** D56: the graph read of the tab (li-net.ts networkRead): read only, on any page. */
    async read(): Promise<NetworkRead | { ok: false; why: string }> {
      if (tabId === undefined) return { ok: false, why: "no LinkedIn tab" };
      await cdp?.frame();
      return (await inPage<NetworkRead>(netRead, null)) ?? { ok: false, why: "the page gave no answer" };
    },
    /** The newest frame of the tab (base64 jpeg), when the debugger is attached. */
    frame: () => cdp?.lastFrame() ?? null,
    async close() {
      const c = cdp;
      cdp = null;
      await c?.detach();
      if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {});
      tabId = undefined;
    },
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
  const tab = liTab(msg.windowId, { note: text => r.note(text), stop: why => { r.note(why); r.stop(); } });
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
