// Her LinkedIn graph in the service worker (D56). Jobs come from StanLead (the web app's onboarding,
// the chat's index_network, the server after each run); this worker claims them while StanLead is
// open in this browser (the side panel's "li-index" port, or a StanLead app tab's "stanlead-app"
// port from app-mark.ts) and runs them with li-index.ts in ONE LinkedIn tab of the visible
// "StanLead" group. Nothing runs when StanLead is closed, when "Use my LinkedIn too" is off, or
// without Chrome's tabs, tab groups and linkedin.com permissions; it never asks for them itself.
// It also keeps app-mark.ts registered on the StanLead base URL only, so the web app can tell
// the extension is installed.
import { claimLiJobs, importConnections, ingestLi, postLiJob, SignedOut } from "./api";
import { LinkedInIndexer, MAX_PAGES_PER_DAY, type IndexStatus } from "./li-index";
import { LinkedInRunner } from "./li-runner";
import { LI_ORIGIN } from "./li-read";
import { liTab } from "./li-worker";
import { loadChatSettings, SETTINGS_KEY } from "./settings";
import { sleep } from "./tabs";

export const APP_SCRIPT_ID = "stanlead-app-mark";
const LI_PERMS = { permissions: ["tabs", "tabGroups"], origins: [`${LI_ORIGIN}/*`] };
const POLL_MS = 30_000;
const DAY_KEY = "liIndexDay";
const ONBOARDED_KEY = "liGraphOnboarded";

const ports = new Set<chrome.runtime.Port>();
let indexer: LinkedInIndexer | null = null;
let held = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let last: IndexStatus = { state: "idle", label: "", queued: 0 };
/** A wall or a 429 ends indexing until StanLead is closed and opened again (signing out, until she signs in). */
let stoppedForSession = false;
const SIGNED_OUT: IndexStatus = { state: "stopped", label: "Signed out of StanLead. Sign in again to keep indexing.", queued: 0 };

function broadcast(s: IndexStatus) {
  last = s;
  if (s.state === "stopped") stoppedForSession = true;
  for (const p of ports) { try { p.postMessage({ type: "li-index", status: s }); } catch { ports.delete(p); } }
}

const today = () => new Date().toISOString().slice(0, 10);

async function pagesLeft(): Promise<number> {
  const v = (await chrome.storage.local.get([DAY_KEY]).catch(() => ({})) as Record<string, unknown>)[DAY_KEY] as { day?: string; pages?: number } | undefined;
  return MAX_PAGES_PER_DAY - (v?.day === today() ? v.pages ?? 0 : 0);
}

async function spend(): Promise<void> {
  const left = await pagesLeft();
  await chrome.storage.local.set({ [DAY_KEY]: { day: today(), pages: MAX_PAGES_PER_DAY - left + 1 } });
}

/** Whether this browser may run her LinkedIn jobs now; null = yes, else why not. */
async function blocked(): Promise<string | null> {
  const s = await loadChatSettings();
  if (!s.token) return "Sign in to StanLead first.";
  if (!s.linkedin) return "Use my LinkedIn too is off.";
  if (!(await chrome.permissions.contains(LI_PERMS).catch(() => false))) return "StanLead isn't allowed to open tabs here yet.";
  return null;
}

function makeIndexer(base: string, token: string): LinkedInIndexer {
  const tab = liTab(undefined, { note: text => ix.note(text), stop: () => ix.stop() });
  const ix = new LinkedInIndexer({
    open: url => tab.open(url),
    read: () => tab.read(),
    page: cmd => tab.page(cmd),
    close: () => tab.close(),
    ingest: b => ingestLi(base, token, b),
    report: (id, p) => postLiJob(base, token, { id, ...p }),
    queue: j => postLiJob(base, token, j),
    sync: async (cap, progress, signal) => {
      // D54's sync in the same tab; its import writes her CRM rows and her graph's 1st degree.
      const r = new LinkedInRunner({
        open: url => tab.open(url), page: cmd => tab.page(cmd), close: async () => {},
        importBatch: people => importConnections(base, token, people),
        postMutuals: async () => ({ added: 0, matched: 0, tapped: 0, paths: 0 }),
        sleep, emit: e => { if (e.type === "state" && e.state === "running") progress(e.read, r.shown); },
      });
      signal.addEventListener("abort", () => r.stop(), { once: true });
      await r.sync(cap);
      return { read: r.read, saved: r.saved, status: r.status, stopped: r.state === "stopped" };
    },
    pagesLeft, spend, sleep,
    emit: broadcast,
  });
  ix.hold(held);
  return ix;
}

/** Claims and runs her waiting jobs, then polls again while StanLead is open here. */
async function poll(): Promise<void> {
  clearTimeout(timer);
  if (!ports.size || stoppedForSession) return;
  try {
    const why = await blocked();
    if (why) { if (!indexer?.busy) broadcast({ state: "idle", label: "", queued: 0 }); return; }
    const s = await loadChatSettings();
    await onboard(s.base, s.token, s.account);
    indexer ??= makeIndexer(s.base, s.token);
    const room = Math.min(2, indexer.room());
    if (room > 0 && !indexer.busy && (await pagesLeft()) > 0) {
      const jobs = await claimLiJobs(s.base, s.token, room);
      indexer.add(jobs.map(j => ({ id: j.id, kind: j.kind, ...(j.keyword ? { keyword: j.keyword } : {}), ...(j.degree ? { degree: j.degree } : {}),
        ...(j.target ? { target: j.target } : {}), ...(j.maxPages ? { maxPages: j.maxPages } : {}) })));
    }
  } catch (err) {
    // Signed out (the token is already cleared): stop and say so; signing in again resumes.
    if (err instanceof SignedOut) { indexer?.stop(); indexer = null; broadcast(SIGNED_OUT); }
    // Otherwise StanLead was unreachable: try again next round.
  }
  finally { if (ports.size) timer = setTimeout(() => void poll(), POLL_MS); }
}

/** Onboarding, once per browser with LinkedIn on: queue the connections sync (its end queues her company and school). */
async function onboard(base: string, token: string, account: string): Promise<void> {
  const v = await chrome.storage.local.get([ONBOARDED_KEY]).catch(() => ({} as Record<string, unknown>));
  if (v[ONBOARDED_KEY] === account) return;
  await postLiJob(base, token, { kind: "sync_connections", source: "onboarding" });
  await chrome.storage.local.set({ [ONBOARDED_KEY]: account });
}

/** app-mark.ts on the StanLead base URL only (and nowhere else), re-registered when the base changes. */
export async function registerAppMark(): Promise<void> {
  try {
    const s = await loadChatSettings();
    await chrome.scripting.unregisterContentScripts({ ids: [APP_SCRIPT_ID] }).catch(() => {});
    if (!s.base) return;
    await chrome.scripting.registerContentScripts([{ id: APP_SCRIPT_ID, matches: [`${s.base}/*`], js: ["app-mark.js"], runAt: "document_idle", persistAcrossSessions: true }]);
  } catch { /* no host access to that base yet: setup asks for it */ }
}

export function registerLiIndex(): void {
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== "li-index" && port.name !== "stanlead-app") return;
    ports.add(port);
    port.postMessage({ type: "li-index", status: last });
    port.onMessage.addListener((msg: { type?: string }) => {
      if (msg?.type === "hold" || msg?.type === "release") { held = msg.type === "hold"; indexer?.hold(held); }
      else if (msg?.type === "poll") void poll();
      // "ping": keeps this worker awake while StanLead is open
    });
    port.onDisconnect.addListener(() => {
      ports.delete(port);
      if (!ports.size) { clearTimeout(timer); indexer?.stop(); indexer = null; held = false; stoppedForSession = false; }   // runs only while StanLead is open
    });
    void poll();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes[SETTINGS_KEY]) return;
    const was = (changes[SETTINGS_KEY].oldValue as { token?: string } | undefined)?.token ?? "";
    const now = (changes[SETTINGS_KEY].newValue as { token?: string } | undefined)?.token ?? "";
    indexer?.stop(); indexer = null;   // a new account, base or LinkedIn switch: start over with the new settings
    if (was && !now) broadcast(SIGNED_OUT);
    if (!was && now) stoppedForSession = false;   // signed in again: indexing may resume
    void registerAppMark();
    void poll();
  });
  void registerAppMark();
}
