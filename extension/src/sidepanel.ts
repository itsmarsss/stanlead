// The side panel (D55): StanLead as a chat in her browser. First open: sign in with her phone (the
// only identity: number, texted code, a token), one permission click and the LinkedIn opt-in, stored
// in chrome.storage.local; signed out (a 401 anywhere) it asks her to sign in again. Setup is never
// shown again (Edit setup in the ⋯ menu reopens it). Then a chat: she types, StanLead works (one
// collapsible "Working…" row), answers with cards, and asks this panel to browse when it must.
// Opening the panel greets her with what changed in her network, without a click. Every chat is kept
// (History) and her CRM is one tab away (People).
import { HttpError, me, SignedOut, startPhone, verifyPhone, type PhoneStart } from "./api";
import { act, healthy, hello, postToolResult, streamChat, writeMessages } from "./chat/api";
import { ChatStore, when } from "./chat/history";
import { applyEvent, finish, greeting, historyForServer, MESSAGE_MAX, newId, SUGGESTIONS } from "./chat/model";
import { NeedsPermission, runTool } from "./chat/tools";
import type { ChatEvent, ClientTool, Item, PathCard, PersonAction, PersonCard } from "./chat/types";
import { renderItem, type Handlers } from "./chat/view";
import { $ } from "./dom";
import { createPeople } from "./people/view";
import { BROWSE_PERMISSIONS, DEFAULT_BASE, ensureAccess, LI_NOTICE, loadChatSettings, maskPhone, normalizeBase, saveChatSettings, SETTINGS_KEY, signedOut, type ChatSettings } from "./settings";
import { cleanCode, cleanPhone, devCodeOf, resendSeconds, signInError } from "./signin";

let settings: ChatSettings;
let items: Item[] = [];
let busy: AbortController | null = null;
let chatId = newId("chat");
const open = new Set<string>();
const rendered = new Map<string, { item: Item; el: HTMLElement }>();

const thread = $("thread"), list = $("items"), empty = $("empty"), input = $<HTMLTextAreaElement>("input");
const composer = $<HTMLFormElement>("composer"), send = $<HTMLButtonElement>("send");

// ---- Storage ----

let store: ChatStore;

async function loadChat(): Promise<void> {
  store = new ChatStore(chrome.storage.local, settings.account || settings.phone);
  ({ chatId, items } = await store.load());
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void store.save(chatId, items).then(() => { if (!historyView.hidden) renderHistory(); }); }, 150);
}
/** Saves now (before switching to another chat). */
async function flush(): Promise<void> { clearTimeout(saveTimer); await store.save(chatId, items); }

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
    await streamChat(settings.base, settings.token, { ...(settings.name ? { name: settings.name } : {}), chatId, message: msg, history, linkedin: settings.linkedin }, onEvent, ctl.signal);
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

const errText = (err: unknown) => err instanceof SignedOut ? err.message : err instanceof HttpError && err.status === 429 ? "StanLead is busy. Wait a minute and try again." : (err as Error).message || "Something went wrong.";

/** Runs a tool StanLead asked for and sends back what happened, success or not. */
async function clientTool(callId: string, tool: ClientTool, args: Record<string, unknown>, work: string, signal: AbortSignal): Promise<void> {
  let r: { ok: true; result: unknown } | { ok: false; error: string };
  const li = tool.startsWith("linkedin_");
  if (li) liIndex?.postMessage({ type: "hold" });   // D56: background indexing waits while the chat uses LinkedIn
  try {
    const win = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
    const result = await runTool(tool, args, {
      base: settings.base, token: settings.token, linkedin: settings.linkedin, windowId: win.id, signal,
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
  await postToolResult(settings.base, settings.token, callId, r).catch(() => {});
}

// ---- Card buttons ----

async function personAction(item: Extract<Item, { kind: "card" }>, c: PersonCard, a: PersonAction): Promise<void> {
  try {
    let res: { text?: string };
    if (a === "dismiss") res = await act(settings.base, settings.token, { act: "dismiss", ...(c.runId ? { runId: c.runId } : {}), ...(c.personId ? { personId: c.personId } : {}), ...(c.personKey ? { personKey: c.personKey } : {}) });
    else if (a !== "save" && c.runId && c.personId) res = await act(settings.base, settings.token, { act: "tap", runId: c.runId, personId: c.personId, closeness: a === "know_well" ? 3 : 2 });
    else {
      if (!c.sourceUrl && !c.personKey) throw new Error("StanLead has no page for this person to save");
      res = await act(settings.base, settings.token, {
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
    const card = await writeMessages(settings.base, settings.token, c.runId, c.pathId);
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
  if (!settings.token) return;
  const hour = new Date().getHours();
  const today = new Date().toDateString();
  try {
    const h = await hello(settings.base, settings.token, hour, settings.name);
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

async function newChat(): Promise<void> {
  busy?.abort();
  await flush();
  chatId = newId("chat");
  open.clear();
  set([]);
  show("chat");
  void greet();
  input.focus();
}

// ---- History: every conversation, per account (chat/history.ts) ----

const historyView = $("history"), hiList = $("hi-list");

/** Continues a past conversation: its rows on screen, its chatId and history sent with the next turn. */
async function openChat(id: string): Promise<void> {
  if (id !== chatId) {
    busy?.abort();
    await flush();
    const c = await store.open(id);
    if (!c) { renderHistory(); return; }
    chatId = c.chatId; open.clear();
    rendered.clear(); list.replaceChildren();
    items = c.items; render();
    await store.setCurrent(id);
  }
  show("chat");
  input.focus();
}

async function deleteChat(id: string): Promise<void> {
  await store.delete(id);
  if (id === chatId) { busy?.abort(); chatId = newId("chat"); open.clear(); set([]); }
  renderHistory();
}

function renderHistory(): void {
  const chats = store.chats;
  $("hi-empty").hidden = chats.length > 0;
  hiList.replaceChildren(...chats.map(c => {
    const li = document.createElement("li");
    li.className = "hi-row" + (c.id === chatId ? " current" : "");
    const b = document.createElement("button");
    b.type = "button"; b.className = "hi-open";
    const t = document.createElement("span"); t.className = "hi-title"; t.textContent = c.title;
    const d = document.createElement("span"); d.className = "hi-date"; d.textContent = c.id === chatId ? `${when(c.updated)} · open now` : when(c.updated);
    b.append(t, d);
    b.addEventListener("click", () => void openChat(c.id));
    const del = document.createElement("button");
    del.type = "button"; del.className = "icon-btn ghost hi-del";
    del.setAttribute("aria-label", `Delete chat: ${c.title}`); del.title = "Delete";
    del.innerHTML = TRASH;   // a constant icon, no server text
    let armed: ReturnType<typeof setTimeout> | undefined;
    del.addEventListener("click", () => {
      if (armed) { clearTimeout(armed); void deleteChat(c.id); return; }
      del.classList.add("armed"); del.textContent = "Delete?"; del.setAttribute("aria-label", `Confirm: delete chat ${c.title}`);
      armed = setTimeout(() => { armed = undefined; del.classList.remove("armed"); del.innerHTML = TRASH; del.setAttribute("aria-label", `Delete chat: ${c.title}`); }, 4_000);
    });
    li.append(b, del);
    return li;
  }));
}
const TRASH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
$("hi-new").addEventListener("click", () => void newChat());

// ---- People (people/view.ts) ----

const people = createPeople({ base: () => settings.base, token: () => settings.token });

// ---- Tabs: Chat · History · People ----

type View = "chat" | "history" | "people";
const tabs = $("tabs"), tabBtns = Array.from(tabs.querySelectorAll<HTMLButtonElement>(".tab"));
let view: View = "chat";
function show(v: View, focus = false): void {
  view = v;
  for (const b of tabBtns) {
    const on = b.dataset.view === v;
    b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  }
  chat.hidden = v !== "chat";
  historyView.hidden = v !== "history";
  if (v === "history") renderHistory();
  if (v === "people") people.show(); else people.hide();
}
for (const b of tabBtns) b.addEventListener("click", () => show(b.dataset.view as View));
tabs.addEventListener("keydown", e => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  const i = tabBtns.findIndex(b => b.dataset.view === view);
  show(tabBtns[(i + (e.key === "ArrowRight" ? 1 : -1) + tabBtns.length) % tabBtns.length].dataset.view as View, true);
});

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
$("new-chat").addEventListener("click", () => void newChat());
$("m-new").addEventListener("click", () => { toggleMenu(false); void newChat(); });
$("m-edit").addEventListener("click", () => { toggleMenu(false); showSetup(2); });
$("m-open").addEventListener("click", () => { toggleMenu(false); void chrome.tabs.create({ url: settings.base }); });
$("m-options").addEventListener("click", () => { toggleMenu(false); void chrome.runtime.openOptionsPage(); });

// ---- Setup ----

const setup = $("setup"), chat = $("chat");
const phoneIn = $<HTMLInputElement>("phone"), codeIn = $<HTMLInputElement>("code"), baseIn = $<HTMLInputElement>("base");
const phoneForm = $<HTMLFormElement>("phone-form"), codeForm = $<HTMLFormElement>("code-form");
const baseStatus = $("base-status"), liSwitch = $<HTMLInputElement>("li-switch"), liNotice = $("li-notice");
const who = $("who");

function showStep(n: number): void {
  for (const s of Array.from(setup.querySelectorAll<HTMLElement>(".step"))) s.hidden = s.dataset.step !== String(n);
  for (const d of Array.from(setup.querySelectorAll<HTMLElement>(".dots li"))) d.classList.toggle("on", Number(d.dataset.step) <= n);
  setup.querySelector<HTMLElement>(`.step[data-step="${n}"] .step-h`)?.focus?.();
}

/** The signed-in line in the top bar: her masked number, nothing else. */
function showWho(): void { who.textContent = settings.phone; who.hidden = !settings.token || !settings.phone; }

function showSetup(n = 1, why = ""): void {
  baseIn.value = settings.base;
  liSwitch.checked = settings.linkedin; liNotice.hidden = true;
  setup.hidden = false; chat.hidden = true; $("new-chat").hidden = true;
  tabs.hidden = true; historyView.hidden = true; people.hide();
  showWho();
  showStep(n);
  if (n === 1) {
    phoneStep();
    $("s1-sub").textContent = why || (settings.setupDone ? "Sign in again with your phone. StanLead texts you a code." : "StanLead texts you a code. Your number is your account, on the web and here.");
    void detect();
  }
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

// ---- Phone sign-in: number → texted code → token (the only identity) ----

/** The number the code went to, as she typed it (kept only for verify and resend). */
let pendingPhone = "";
let resendTimer: ReturnType<typeof setInterval> | undefined;

function phoneStep(): void {
  clearInterval(resendTimer);
  codeForm.hidden = true; phoneForm.hidden = false;
  $("s1-error").textContent = "";
  phoneIn.focus();
}

function codeStep(sent: PhoneStart): void {
  phoneForm.hidden = true; codeForm.hidden = false;
  $("c-to").textContent = sent.masked || maskPhone(pendingPhone);
  // A dev server returns the code so no SMS is needed; show it (and fill it in).
  const dev = $("dev-code");
  const devCode = devCodeOf(sent);
  dev.hidden = !devCode;
  dev.textContent = devCode ? `Dev server: your code is ${devCode}` : "";
  codeIn.value = devCode;
  $("c-error").textContent = "";
  startResendTimer(resendSeconds(sent));
  $("c-h").focus();
  codeIn.focus();
}

function startResendTimer(seconds: number): void {
  const resend = $<HTMLButtonElement>("resend"), help = $("c-help");
  let left = seconds;
  const tick = () => {
    resend.disabled = left > 0;
    resend.textContent = left > 0 ? `Resend in ${left}s` : "Resend code";
    help.textContent = left > 0 ? "" : "Didn't get it? Send a new code.";
    if (left-- <= 0) clearInterval(resendTimer);
  };
  clearInterval(resendTimer);
  tick();
  resendTimer = setInterval(tick, 1_000);
}

/** Sends the code. Returns false (and says why) if it couldn't. */
async function sendCode(errEl: HTMLElement, btn: HTMLButtonElement): Promise<PhoneStart | null> {
  btn.disabled = true;
  try {
    return await startPhone(settings.base, pendingPhone);
  } catch (err) {
    errEl.textContent = signInError(err, settings.base);
    return null;
  } finally { btn.disabled = false; }
}

phoneForm.addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("s1-error"), btn = $<HTMLButtonElement>("send-code");
  const base = normalizeBase(baseIn.value || DEFAULT_BASE);
  const phone = cleanPhone(phoneIn.value);
  if (!phone) { err.textContent = "Type your mobile number with its country code, like +1 555 555 0100."; phoneIn.focus(); return; }
  if (!base) { err.textContent = "Use an https:// address, or http://localhost."; baseIn.focus(); return; }
  // Host access first, while the click still counts as her gesture (a deploy isn't in the manifest).
  if (!(await ensureAccess(base).catch(() => false))) { err.textContent = `Chrome needs access to ${base} to sign you in.`; return; }
  err.textContent = "";
  settings = { ...settings, base };
  await saveChatSettings(settings);
  pendingPhone = phone;
  btn.textContent = "Sending…";
  const sent = await sendCode(err, btn);
  btn.textContent = "Text me a code";
  if (sent) codeStep(sent);
});

$("resend").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("resend"), err = $("c-error");
  err.textContent = "";
  const sent = await sendCode(err, btn);
  if (sent) { codeStep(sent); $("c-help").textContent = "Sent a new code."; }
  else btn.disabled = false;
});
$("change-number").addEventListener("click", () => { pendingPhone = ""; phoneStep(); });
codeIn.addEventListener("input", () => {
  const v = cleanCode(codeIn.value);
  if (v !== codeIn.value) codeIn.value = v;
  // Autofill (one-time-code) or a paste fills all six: sign in without another click.
  if (v.length === 6 && !$<HTMLButtonElement>("verify").disabled) codeForm.requestSubmit();
});

codeForm.addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("c-error"), btn = $<HTMLButtonElement>("verify");
  const code = cleanCode(codeIn.value);
  if (code.length < 4) { err.textContent = "Type the code from the text."; codeIn.focus(); return; }
  btn.disabled = true; btn.textContent = "Signing in…"; err.textContent = "";
  try {
    const s = await verifyPhone(settings.base, pendingPhone, code);
    clearInterval(resendTimer);
    settings = { ...settings, token: s.token, phone: maskPhone(s.phone || pendingPhone), account: s.owner || maskPhone(pendingPhone), name: s.name?.trim() || settings.name };
    pendingPhone = ""; codeIn.value = "";
    await saveChatSettings(settings);
    showWho();
    if (settings.setupDone) await startChat(); else showStep(2);
  } catch (ex) {
    err.textContent = signInError(ex, settings.base);
    codeIn.select();
  } finally { btn.disabled = false; btn.textContent = "Sign in"; }
});

/** Signed out (a 401 anywhere, or Sign out in Options): stop what's running and ask her to sign in. */
function onSignedOut(): void {
  busy?.abort();
  showSetup(1, "You're signed out. Sign in again with your phone to keep going.");
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !changes[SETTINGS_KEY] || !settings) return;
  const next = changes[SETTINGS_KEY].newValue as { token?: string } | undefined;
  if (settings.token && !next?.token) { settings = signedOut(settings); onSignedOut(); }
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
  setup.hidden = true; $("new-chat").hidden = false; tabs.hidden = false; showWho();
  people.reset();
  show("chat");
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
  if (!settings.token) { showSetup(1); return; }
  if (!settings.setupDone) showSetup(2); else await startChat();
  // Still signed in? A 401 clears the token and the listener above shows sign-in.
  void me(settings.base, settings.token).then(async m => {
    const phone = maskPhone(m.phone) || settings.phone, name = m.name?.trim() || settings.name;
    if (phone === settings.phone && name === settings.name) return;
    settings = { ...settings, phone, name };
    await saveChatSettings(settings);
    showWho();
  }).catch(() => { /* unreachable or signed out: handled elsewhere */ });
})();
