// The side panel (D55): StanLead as a chat in her browser. First open: a three-screen setup (her
// link and server, one permission click, LinkedIn opt-in), stored in chrome.storage.local and never
// shown again (Edit setup in the ⋯ menu reopens it). Then a chat: she types, StanLead works (one
// collapsible "Working…" row), answers with cards, and asks this panel to browse when it must.
// Opening the panel greets her with what changed in her network, without a click.
import { HttpError } from "./api";
import { act, healthy, hello, postToolResult, streamChat, writeMessages } from "./chat/api";
import { applyEvent, chatKey, finish, forStorage, fromStorage, greeting, historyForServer, MESSAGE_MAX, newId, SUGGESTIONS } from "./chat/model";
import { NeedsPermission, runTool } from "./chat/tools";
import type { ChatEvent, ClientTool, Item, PathCard, PersonAction, PersonCard } from "./chat/types";
import { renderItem, type Handlers } from "./chat/view";
import { $ } from "./dom";
import { BROWSE_PERMISSIONS, DEFAULT_BASE, LI_NOTICE, loadChatSettings, normalizeBase, saveChatSettings, type ChatSettings } from "./settings";

let settings: ChatSettings;
let items: Item[] = [];
let busy: AbortController | null = null;
let chatId = newId("chat");
const open = new Set<string>();
const rendered = new Map<string, { item: Item; el: HTMLElement }>();

const thread = $("thread"), list = $("items"), empty = $("empty"), input = $<HTMLTextAreaElement>("input");
const composer = $<HTMLFormElement>("composer"), send = $<HTMLButtonElement>("send");

// ---- Storage ----

async function loadChat(): Promise<void> {
  const k = chatKey(settings.owner);
  const s = await chrome.storage.local.get([k]).catch(() => ({} as Record<string, unknown>));
  const v = s[k] as { chatId?: string; items?: unknown } | undefined;
  items = fromStorage(v?.items);
  chatId = typeof v?.chatId === "string" ? v.chatId : newId("chat");
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void chrome.storage.local.set({ [chatKey(settings.owner)]: { chatId, items: forStorage(items) } }).catch(() => {}); }, 150);
}

// ---- Rendering (keyed: only changed rows are rebuilt) ----

const handlers: Handlers = {
  onPerson: (item, card, a) => void personAction(item, card, a),
  onWrite: (item, card) => void writeFor(item, card),
  onCopy: (item, i, text) => void copy(item, i, text),
  onSuggest: text => void submit(text),
  onAllow: item => void allow(item),
  isOpen: id => open.has(id),
  setOpen: (id, o) => { if (o) open.add(id); else open.delete(id); },
};

function render(scroll = true): void {
  empty.hidden = items.length > 0;
  const keep = new Set(items.map(i => i.id));
  for (const [id, r] of rendered) if (!keep.has(id)) { r.el.remove(); rendered.delete(id); }
  let prev: HTMLElement | null = null;
  for (const it of items) {
    let r = rendered.get(it.id);
    if (!r || r.item !== it) {
      const el = renderItem(it, handlers);
      if (r) r.el.replaceWith(el);
      r = { item: it, el };
      rendered.set(it.id, r);
    }
    const want: ChildNode | null = prev ? prev.nextSibling : list.firstChild;
    if (want !== r.el) list.insertBefore(r.el, want);
    prev = r.el;
  }
  if (scroll) requestAnimationFrame(() => { thread.scrollTop = thread.scrollHeight; });
}

function set(next: Item[], scroll = true): void { items = next; render(scroll); persist(); }
const patch = (id: string, f: (it: Item) => Item) => set(items.map(x => (x.id === id ? f(x) : x)), false);

// ---- A turn ----

function setBusy(on: boolean): void {
  composer.classList.toggle("busy", on);
  send.setAttribute("aria-label", on ? "Stop" : "Send");
  send.title = on ? "Stop" : "Send (Enter)";
  send.disabled = !on && !input.value.trim();
}

async function submit(text: string): Promise<void> {
  const msg = text.trim().slice(0, MESSAGE_MAX);
  if (!msg || busy) return;
  input.value = ""; grow();
  const history = historyForServer(items);
  const work = newId("w");
  set([...items, { id: newId("u"), kind: "user", text: msg }]);
  const ctl = new AbortController();
  busy = ctl; setBusy(true);
  const pending: Promise<void>[] = [];
  const onEvent = (e: ChatEvent) => {
    if (e.type === "client_tool") { pending.push(clientTool(e.callId, e.tool, e.args, work, ctl.signal)); return; }
    set(applyEvent(items, e, work));
  };
  try {
    await streamChat(settings.base, { owner: settings.owner, ...(settings.name ? { name: settings.name } : {}), chatId, message: msg, history, linkedin: settings.linkedin }, onEvent, ctl.signal);
    set(finish(items, work, "done"));
  } catch (err) {
    if (ctl.signal.aborted) set(finish(items, work, "stopped"));
    else set([...finish(items, work, "error"), { id: newId("e"), kind: "error", text: errText(err) }]);
  } finally {
    await Promise.allSettled(pending);
    busy = null; setBusy(false);
    input.focus();
  }
}

const errText = (err: unknown) => err instanceof HttpError && err.status === 429 ? "StanLead is busy. Wait a minute and try again." : (err as Error).message || "Something went wrong.";

/** Runs a tool StanLead asked for and sends back what happened, success or not. */
async function clientTool(callId: string, tool: ClientTool, args: Record<string, unknown>, work: string, signal: AbortSignal): Promise<void> {
  let r: { ok: true; result: unknown } | { ok: false; error: string };
  const li = tool.startsWith("linkedin_");
  if (li) liIndex?.postMessage({ type: "hold" });   // D56: background indexing waits while the chat uses LinkedIn
  try {
    const win = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
    const result = await runTool(tool, args, {
      base: settings.base, owner: settings.owner, linkedin: settings.linkedin, windowId: win.id, signal,
      progress: text => set(applyEvent(items, { type: "progress", text }, work)),
    });
    r = { ok: true, result };
  } catch (err) {
    r = { ok: false, error: (err as Error).message };
    if (err instanceof NeedsPermission && !items.some(i => i.kind === "perm" && !i.granted)) {
      set([...items, { id: newId("p"), kind: "perm", text: "StanLead needs to open pages in this browser to keep going. It reads them in a StanLead tab group and closes them." }]);
    }
  }
  if (li) liIndex?.postMessage({ type: "release" });
  if (signal.aborted) return;
  await postToolResult(settings.base, settings.owner, callId, r).catch(() => {});
}

// ---- Card buttons ----

async function personAction(item: Extract<Item, { kind: "card" }>, c: PersonCard, a: PersonAction): Promise<void> {
  try {
    let res: { text?: string };
    if (a === "dismiss") res = await act(settings.base, settings.owner, { act: "dismiss", ...(c.runId ? { runId: c.runId } : {}), ...(c.personId ? { personId: c.personId } : {}), ...(c.personKey ? { personKey: c.personKey } : {}) });
    else if (a !== "save" && c.runId && c.personId) res = await act(settings.base, settings.owner, { act: "tap", runId: c.runId, personId: c.personId, closeness: a === "know_well" ? 3 : 2 });
    else {
      if (!c.sourceUrl && !c.personKey) throw new Error("StanLead has no page for this person to save");
      res = await act(settings.base, settings.owner, {
        act: "save", person: { name: c.name, ...(c.role ? { headline: c.role } : {}), ...(c.org ? { org: c.org } : {}), url: c.sourceUrl ?? "" },
        ...(c.personKey ? { personKey: c.personKey } : {}),
        ...(a === "save" ? { wantToMeet: true } : { closeness: a === "know_well" ? 3 : 2 }),
      });
    }
    const done = res.text || ({ save: "Saved as someone you want to meet", know_well: "Marked: you know them well", know_bit: "Marked: you know them a bit", dismiss: "Dismissed" } as const)[a];
    patch(item.id, x => ({ ...x, done, error: undefined }) as Item);
  } catch (err) {
    patch(item.id, x => ({ ...x, error: `Couldn't do that: ${errText(err)}` }) as Item);
  }
}

async function writeFor(item: Extract<Item, { kind: "card" }>, c: PathCard): Promise<void> {
  try {
    const card = await writeMessages(settings.base, settings.owner, c.runId, c.pathId);
    const at = items.findIndex(x => x.id === item.id);
    const next = items.map(x => (x.id === item.id ? { ...x, done: "written", error: undefined } as Item : x));
    next.splice(at + 1, 0, { id: newId("c"), kind: "card", card });
    set(next);
  } catch (err) {
    patch(item.id, x => ({ ...x, error: `Couldn't write the messages: ${errText(err)}` }) as Item);
  }
}

async function copy(item: Extract<Item, { kind: "card" }>, i: number, text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); patch(item.id, x => ({ ...x, copied: i }) as Item); }
  catch { patch(item.id, x => ({ ...x, error: "Couldn't copy. Select the text instead." }) as Item); }
}

async function allow(item: Extract<Item, { kind: "perm" }>): Promise<void> {
  const ok = await chrome.permissions.request(BROWSE_PERMISSIONS).catch(() => false);
  if (ok) patch(item.id, x => ({ ...x, granted: true, text: "Allowed. Ask again and StanLead will open the pages it needs." }) as Item);
}

// ---- Greeting: on open, no click ----

async function greet(): Promise<void> {
  if (!settings.owner) return;
  const hour = new Date().getHours();
  const today = new Date().toDateString();
  try {
    const h = await hello(settings.base, settings.owner, hour, settings.name);
    // Only when something changed: a quiet network keeps the empty state and its starters.
    if (!h.cards.length || items.some(i => i.kind === "assistant" && i.hello === today)) return;
    const name = settings.name.split(" ")[0];
    const text = h.text || `${greeting(hour)}${name ? `, ${name}` : ""}.`;
    const suggestions = (h.suggestions.length ? h.suggestions : items.length ? [] : SUGGESTIONS).slice(0, 3);
    set([...items, { id: newId("a"), kind: "assistant", text, hello: today, ...(suggestions.length ? { suggestions } : {}) },
      ...h.cards.map(card => ({ id: newId("c"), kind: "card" as const, card }))]);
  } catch { /* the greeting is a nicety: the chat works without it */ }
}

// ---- Composer ----

function grow(): void {
  input.style.height = "auto";
  input.style.height = `${Math.min(160, input.scrollHeight)}px`;
  if (!busy) send.disabled = !input.value.trim();
}

input.addEventListener("input", grow);
input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) void submit(input.value); }
});
composer.addEventListener("submit", e => {
  e.preventDefault();
  if (busy) busy.abort(); else void submit(input.value);
});

$("starters").replaceChildren(...SUGGESTIONS.map(s => {
  const b = document.createElement("button");
  b.type = "button"; b.className = "starter"; b.textContent = s;
  b.addEventListener("click", () => void submit(s));
  return b;
}));

function newChat(): void {
  busy?.abort();
  chatId = newId("chat");
  open.clear();
  set([]);
  void greet();
  input.focus();
}

// ---- Menu ----

const menu = $("menu"), menuBtn = $<HTMLButtonElement>("menu-btn");
function toggleMenu(show = menu.hidden): void {
  menu.hidden = !show;
  menuBtn.setAttribute("aria-expanded", String(show));
  if (show) (menu.querySelector("button") as HTMLButtonElement).focus();
}
menuBtn.addEventListener("click", () => toggleMenu());
document.addEventListener("click", e => { if (!menu.hidden && !(e.target as Element).closest(".menu-wrap")) toggleMenu(false); });
menu.addEventListener("keydown", e => {
  const bs = Array.from(menu.querySelectorAll<HTMLButtonElement>("button"));
  const i = bs.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === "Escape") { toggleMenu(false); menuBtn.focus(); }
  else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); bs[(i + (e.key === "ArrowDown" ? 1 : -1) + bs.length) % bs.length].focus(); }
});
$("new-chat").addEventListener("click", newChat);
$("m-new").addEventListener("click", () => { toggleMenu(false); newChat(); });
$("m-edit").addEventListener("click", () => { toggleMenu(false); showSetup(1); });
$("m-open").addEventListener("click", () => { toggleMenu(false); void chrome.tabs.create({ url: settings.base }); });
$("m-options").addEventListener("click", () => { toggleMenu(false); void chrome.runtime.openOptionsPage(); });

// ---- Setup ----

const setup = $("setup"), chat = $("chat");
const ownerIn = $<HTMLInputElement>("owner"), nameIn = $<HTMLInputElement>("uname"), baseIn = $<HTMLInputElement>("base");
const baseStatus = $("base-status"), liSwitch = $<HTMLInputElement>("li-switch"), liNotice = $("li-notice");
let step = 1;

function showStep(n: number): void {
  step = n;
  for (const s of Array.from(setup.querySelectorAll<HTMLElement>(".step"))) s.hidden = s.dataset.step !== String(n);
  for (const d of Array.from(setup.querySelectorAll<HTMLElement>(".dots li"))) d.classList.toggle("on", Number(d.dataset.step) <= n);
  setup.querySelector<HTMLElement>(`.step[data-step="${n}"] .step-h`)?.focus?.();
}

function showSetup(n = 1): void {
  ownerIn.value = settings.owner; nameIn.value = settings.name; baseIn.value = settings.base;
  liSwitch.checked = settings.linkedin; liNotice.hidden = true;
  setup.hidden = false; chat.hidden = true; $("new-chat").hidden = true;
  showStep(n);
  if (n === 1) void detect();
  void chrome.permissions.contains(BROWSE_PERMISSIONS).then(ok => { $("s2-ok").hidden = !ok; $("s2-skip").hidden = ok; $("allow").textContent = ok ? "Continue" : "Allow StanLead to browse for you"; }).catch(() => {});
}

/** Finds a running StanLead: what she typed (or saved), else localhost:3000. */
async function detect(): Promise<void> {
  const typed = normalizeBase(baseIn.value);
  const cands = [...new Set([typed, settings.base, DEFAULT_BASE].filter((x): x is string => !!x))];
  baseStatus.className = "help"; baseStatus.textContent = "Looking for StanLead…";
  for (const c of cands) {
    if (await healthy(c)) { baseIn.value = c; baseStatus.className = "help ok"; baseStatus.textContent = `Found StanLead at ${c}`; return; }
  }
  baseStatus.className = "help"; baseStatus.textContent = "No StanLead answered. Start it (pnpm dev) or type your deploy's address.";
}
baseIn.addEventListener("change", () => void detect());

$("s1-next").addEventListener("click", async () => {
  const err = $("s1-error");
  const owner = ownerIn.value.trim();
  const base = normalizeBase(baseIn.value || DEFAULT_BASE);
  if (!/^https?:\/\/\S+\.\S+/.test(owner) && !/^[\w-]+(\.[\w-]+)+\/?\S*$/.test(owner) && !/^\+?\d[\d\s-]{6,}$/.test(owner)) { err.textContent = "Add your link, like https://github.com/you."; ownerIn.focus(); return; }
  if (!base) { err.textContent = "Use an https:// address, or http://localhost."; baseIn.focus(); return; }
  err.textContent = "";
  settings = { ...settings, owner: /^[\w-]+(\.[\w-]+)+/.test(owner) ? `https://${owner}` : owner, name: nameIn.value.trim(), base };
  await saveChatSettings(settings);
  showStep(2);
});

$("allow").addEventListener("click", async () => {
  // The request is the first thing in the click, so Chrome counts it as her gesture.
  let ok = false;
  try { ok = await chrome.permissions.request(BROWSE_PERMISSIONS); }
  catch (e) { $("s2-error").textContent = `Chrome refused: ${(e as Error).message}`; return; }
  if (!ok) { $("s2-error").textContent = "Chrome wasn't given permission. You can still chat; StanLead will ask when it needs to open a page."; return; }
  $("s2-error").textContent = ""; $("s2-ok").hidden = false; $("s2-skip").hidden = true;
  showStep(3);
});
$("s2-skip").addEventListener("click", () => showStep(3));

liSwitch.addEventListener("change", () => {
  if (!liSwitch.checked) { settings = { ...settings, linkedin: false }; liNotice.hidden = true; return; }
  if (settings.warned.linkedin) { settings = { ...settings, linkedin: true }; return; }
  liSwitch.checked = false;
  $("li-notice-text").textContent = LI_NOTICE;
  liNotice.hidden = false;
  $("li-yes").focus();
});
$("li-yes").addEventListener("click", () => {
  settings = { ...settings, linkedin: true, warned: { ...settings.warned, linkedin: true } };
  liSwitch.checked = true; liNotice.hidden = true; liSwitch.focus();
});
$("li-no").addEventListener("click", () => { liNotice.hidden = true; liSwitch.checked = false; liSwitch.focus(); });
liNotice.addEventListener("keydown", e => { if (e.key === "Escape") $<HTMLButtonElement>("li-no").click(); });

$("finish").addEventListener("click", async () => {
  settings = { ...settings, setupDone: true };
  await saveChatSettings(settings);
  await startChat();
});

// ---- Her LinkedIn graph (D56): the worker indexes while this panel is open; one quiet status line ----

let liIndex: chrome.runtime.Port | null = null;
function watchIndexing(): void {
  if (liIndex) return;
  const line = $("li-status");
  try { liIndex = chrome.runtime.connect({ name: "li-index" }); } catch { return; }
  const ping = setInterval(() => { try { liIndex?.postMessage({ type: "ping" }); } catch { clearInterval(ping); } }, 20_000);
  liIndex.onMessage.addListener((m: { type?: string; status?: { state?: string; label?: string } }) => {
    if (m?.type !== "li-index") return;
    const label = m.status?.state !== "idle" ? m.status?.label ?? "" : "";
    line.textContent = label; line.title = label; line.hidden = !label;
  });
  liIndex.onDisconnect.addListener(() => { clearInterval(ping); liIndex = null; line.hidden = true; setTimeout(watchIndexing, 2_000); });
}

async function startChat(): Promise<void> {
  setup.hidden = true; chat.hidden = false; $("new-chat").hidden = false;
  watchIndexing();
  rendered.clear(); list.replaceChildren();
  await loadChat();
  render();
  grow();
  input.focus();
  void greet();
}

void (async () => {
  settings = await loadChatSettings();
  if (!settings.setupDone || !settings.owner) showSetup(1);
  else await startChat();
})();
