// Tabs StanLead opens for her (D52, D55): every one is a background tab inside ONE visible tab group
// named "StanLead", so she can always see what it's reading. Shared by browser Scout (the service
// worker), the chat's client tools (the side panel) and LinkedIn Scout. Extension pages only.
import type { VisibleRead } from "./extract";

export const GROUP_TITLE = "StanLead";
export const LOAD_TIMEOUT_MS = 20_000;
export const SETTLE_MS = 1_200;

export const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal?.aborted) return reject(new Error("stopped"));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("stopped")); }, { once: true });
});

/** Resolves when the tab finished loading, or after LOAD_TIMEOUT_MS (then whatever loaded is read). */
export function waitLoaded(tabId: number, timeoutMs = LOAD_TIMEOUT_MS): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(on); resolve(); };
    const on = (id: number, info: { status?: string }) => { if (id === tabId && info.status === "complete") done(); };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(on);
    void chrome.tabs.get(tabId).then(t => { if (t.status === "complete") done(); }, done);
  });
}

let groupId: number | undefined;

/** Puts the tab in the "StanLead" group (created on first use, or again after it closed). */
export async function intoGroup(tabId: number, windowId?: number): Promise<void> {
  try {
    groupId = await chrome.tabs.group(groupId !== undefined ? { tabIds: [tabId], groupId } : { tabIds: [tabId], createProperties: { windowId } });
  } catch {
    groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });   // the old group closed with its last tab
  }
  await chrome.tabGroups.update(groupId, { title: GROUP_TITLE, color: "purple", collapsed: false });
}

/** Opens the page in a background tab in the visible "StanLead" group, reads it once, closes it. */
export async function readInTab(url: string, windowId?: number, signal?: AbortSignal): Promise<VisibleRead> {
  const tab = await chrome.tabs.create({ url, active: false, ...(windowId !== undefined ? { windowId } : {}) });
  const tabId = tab.id!;
  try {
    try { await intoGroup(tabId, windowId); } catch { /* grouping is a courtesy; the tab is still visible */ }
    await waitLoaded(tabId);
    await sleep(SETTLE_MS, signal);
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

/** The origin pattern Chrome needs for reading this url ("https://example.com/*"). */
export function originPattern(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? `${u.protocol}//${u.hostname}/*` : null;
  } catch { return null; }
}
