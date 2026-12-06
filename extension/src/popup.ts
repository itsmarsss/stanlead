// The Save popup. Opening it (toolbar click or Alt+Shift+S) grants activeTab for this tab only;
// it reads the page once and sends nothing until the user presses Save.
import type { MutualCard, PageRead } from "./extract";
import { listPeople, savePerson, type CrmPerson } from "./api";
import { buildMutualsBody, buildSaveBody, matchSaved, mutualsBlocker, mutualsLine, saveBlocker, type Choice, type SaveForm, type SavedPick } from "./payload";
import { ensureAccess, loadSettings, type Settings } from "./settings";
import { $ } from "./dom";

let settings: Settings = { base: "", owner: "" };
let read: PageRead | null = null;
let choice: Choice = null;
let windowId: number | undefined;

const status = $("status"), form = $<HTMLFormElement>("form");
const name = $<HTMLInputElement>("name"), headline = $<HTMLInputElement>("headline"), org = $<HTMLInputElement>("org");
const note = $<HTMLTextAreaElement>("note"), tags = $<HTMLInputElement>("tags");
const save = $<HTMLButtonElement>("save"), blocker = $("blocker"), preview = $("preview");
/** The status line: plain, or an empty / error state the user must see. */
function say(text: string, kind: "" | "empty" | "error" = ""): void {
  status.hidden = false;
  status.textContent = text;
  status.className = kind ? `state state-${kind}` : "muted";
}

/** Nothing to save on this page: say why, and offer the chat and People instead of a dead end. */
function nothing(title: string, text: string, error = false): void {
  status.hidden = true;
  $("nothing-title").textContent = title;
  $("nothing-text").textContent = text;
  $("nothing").classList.toggle("err", error);
  $("nothing").hidden = false; $("hint").hidden = false;
}

function initials(n: string): string {
  const parts = n.trim().split(/\s+/).filter(Boolean);
  return parts.length ? (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() : "?";
}

const choiceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#closeness [data-choice]"));

function currentForm(): SaveForm {
  const mutuals = Array.from(document.querySelectorAll<HTMLInputElement>("#mutuals input:checked")).map(i => i.value);
  return {
    name: name.value, headline: headline.value, org: org.value, url: read?.url ?? "",
    handles: read?.handles ?? [], mutuals, choice, note: note.value, tags: tags.value, ...(read?.photo ? { photo: read.photo } : {}),
  };
}

function refresh(): void {
  const f = currentForm();
  $("avatar").textContent = initials(f.name);
  $("who-name").textContent = f.name.trim() || "New person";
  preview.textContent = JSON.stringify(buildSaveBody(settings.owner, f), null, 2);
  const why = saveBlocker(settings.owner, f);
  blocker.textContent = why ?? "";
  save.disabled = !!why;
}

function setChoice(c: Choice): void {
  choice = c;
  for (const b of choiceButtons) {
    const on = b.dataset.choice === c;
    b.setAttribute("aria-checked", String(on));
    b.tabIndex = on || (!c && b === choiceButtons[0]) ? 0 : -1;
  }
  refresh();
}

choiceButtons.forEach((b, i) => {
  b.addEventListener("click", () => setChoice(b.dataset.choice as Choice));
  // Radio-group keys: arrows move and select.
  b.addEventListener("keydown", e => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = choiceButtons[(i + d + choiceButtons.length) % choiceButtons.length];
    setChoice(next.dataset.choice as Choice);
    next.focus();
  });
});

function fill(r: PageRead): void {
  name.value = r.name; headline.value = r.headline ?? ""; org.value = r.org ?? "";
  if (r.handles.length) { $("handle").textContent = r.handles.join(" · "); $("handle-wrap").hidden = false; }
  if (r.mutuals.length || r.mutualCount) {
    const box = $("mutuals");
    box.replaceChildren(...r.mutuals.map((m, i) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox"; input.value = m; input.checked = true; input.id = `m${i}`;
      label.append(input, document.createTextNode(m));
      return label;
    }));
    const more = (r.mutualCount ?? 0) - r.mutuals.length;
    $("mutuals-legend").textContent = more > 0
      ? `Mutuals on this page (${r.mutualCount} in all, ${more} not listed)` : "Mutuals on this page";
    $("mutuals-wrap").hidden = false;
  }
  form.hidden = false;
  status.hidden = true;
  const host = hostOf(r.url);
  $("who-src").textContent = r.site === "web" ? `Read from ${host || "this page"}` : `Read from their ${labelOf(r.site)} profile`;
  setChoice(null);
  name.focus();
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

function labelOf(site: PageRead["site"]): string {
  return ({ linkedin: "LinkedIn", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", substack: "Substack", medium: "Medium", beehiiv: "beehiiv", web: "" })[site];
}

async function readActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  windowId = tab?.windowId;
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
    nothing("Nothing to save here", "StanLead saves people from ordinary web pages. Open someone's profile or personal site, then click StanLead.");
    return;
  }
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
    const [res] = await chrome.scripting.executeScript<PageRead | undefined>({
      target: { tabId: tab.id },
      func: () => (globalThis as { __stanleadRead?: PageRead }).__stanleadRead,
    });
    if (!res?.result) throw new Error("no result");
    read = res.result;
    if (read.kind === "mutuals-list") await fillMutuals(read);
    else fill(read);
  } catch {
    nothing("Can't read this page", "Chrome blocks extensions on some pages, like the Web Store and other extensions. Try someone's profile or site.", true);
  }
}

form.addEventListener("input", refresh);
form.addEventListener("change", refresh);
form.addEventListener("submit", async e => {
  e.preventDefault();
  const f = currentForm();
  if (saveBlocker(settings.owner, f) || !read) return;
  // Ask for host access first, while the click still counts as a user gesture.
  if (!(await ensureAccess(settings.base))) { blocker.textContent = `Chrome needs access to ${settings.base} to save.`; return; }
  save.disabled = true; save.textContent = "Saving…";
  try {
    const res = await savePerson(settings.base, buildSaveBody(settings.owner, f));
    if (!res.ok) throw new Error("not saved");
    let line = res.merged ? "Updated" : "Saved";
    try {
      const people = await listPeople(settings.base, settings.owner);
      line += ` · ${people.length} in your network`;
    } catch { /* the count is a nicety */ }
    $("done-text").textContent = line;
    $<HTMLAnchorElement>("people-link").href = `${settings.base}/dev/lab#people`;
    form.hidden = true; status.hidden = true; $("done").hidden = false;
    $("people-link").focus();
  } catch (err) {
    blocker.textContent = `Couldn't save: ${(err as Error).message}. Is StanLead running at ${settings.base}?`;
    save.disabled = false; save.textContent = "Save";
  }
});

// ---- LinkedIn's mutual-connections list (D52): save every visible card as a mutual ----

const mform = $<HTMLFormElement>("mform"), ofSelect = $<HTMLSelectElement>("mutuals-of"), msave = $<HTMLButtonElement>("msave");
let saved: CrmPerson[] = [];

function pickOf(): SavedPick | null {
  const p = saved.find(x => x.personKey === ofSelect.value);
  const url = p?.urls.find(u => /^https?:/.test(u));
  return p && url ? { personKey: p.personKey, name: p.name, url } : null;
}
function checkedCards(): MutualCard[] {
  const cards = read?.mutualCards ?? [];
  return Array.from(document.querySelectorAll<HTMLInputElement>("#mcards input:checked")).map(i => cards[Number(i.value)]).filter(Boolean);
}
function refreshMutuals(): void {
  const of = pickOf(), cards = checkedCards();
  $("mpreview").textContent = of ? JSON.stringify(buildMutualsBody(settings.owner, of, cards), null, 2) : "";
  $("mline").textContent = of ? mutualsLine(cards.length, of.name) : `${cards.length} people on this page`;
  const why = mutualsBlocker(settings.owner, of, cards);
  $("mblocker").textContent = why ?? "";
  msave.disabled = !!why;
}

async function fillMutuals(r: PageRead): Promise<void> {
  const cards = r.mutualCards ?? [];
  if (!cards.length) { nothing("No people on this list yet", "Scroll the list into view, then click StanLead again."); return; }
  status.textContent = "Reading your saved people…";
  try {
    if (!settings.owner) throw new Error("Set up StanLead first: press Chat above.");
    saved = (await listPeople(settings.base, settings.owner)).sort((a, b) => Number(b.lastSeen) - Number(a.lastSeen)).slice(0, 30);
  } catch (err) {
    nothing("Couldn't load your saved people", (err as Error).message, true);
    return;
  }
  const match = matchSaved(saved, r.mutualsOf);
  const placeholder = new Option("Pick from your recent saves", "");
  ofSelect.replaceChildren(placeholder, ...saved.map(p => new Option(p.org ? `${p.name} · ${p.org}` : p.name, p.personKey)));
  ofSelect.value = match?.personKey ?? "";
  $("mutuals-of-help").textContent = !r.mutualsOf ? "The page doesn't say whose connections these are. Pick from your recent saves."
    : match ? `From the page: ${r.mutualsOf}.`
    : `The page says ${r.mutualsOf}, who isn't in your StanLead yet. Save their profile first, or pick someone.`;
  $("mcards").replaceChildren(...cards.map((c, i) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox"; input.value = String(i); input.checked = true;
    label.append(input, document.createTextNode(c.headline ? `${c.name} · ${c.headline}` : c.name));
    return label;
  }));
  $("mcards-legend").textContent = `People on this page (${cards.length})`;
  say("Read from LinkedIn's mutual connections list. Only the people shown on this page.");
  mform.hidden = false;
  refreshMutuals();
  ofSelect.focus();
}

mform.addEventListener("change", refreshMutuals);
mform.addEventListener("submit", async e => {
  e.preventDefault();
  const of = pickOf(), cards = checkedCards();
  if (mutualsBlocker(settings.owner, of, cards) || !of) return;
  if (!(await ensureAccess(settings.base))) { $("mblocker").textContent = `Chrome needs access to ${settings.base} to save.`; return; }
  msave.disabled = true; msave.textContent = "Saving…";
  try {
    const res = await savePerson(settings.base, buildMutualsBody(settings.owner, of, cards));
    if (!res.ok) throw new Error("not saved");
    $("done-text").textContent = `Saved ${cards.length} mutual${cards.length === 1 ? "" : "s"} of ${of.name}. Next page of the list, then Save again.`;
    $<HTMLAnchorElement>("people-link").href = `${settings.base}/dev/lab#people`;
    mform.hidden = true; status.hidden = true; $("done").hidden = false;
    $("people-link").focus();
  } catch (err) {
    $("mblocker").textContent = `Couldn't save: ${(err as Error).message}. Is StanLead running at ${settings.base}?`;
    msave.disabled = false; msave.textContent = "Save mutuals";
  }
});

$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
function openChat(): void {
  if (windowId === undefined) { say("Couldn't open the chat: Chrome didn't say which window this is. Close this popup and try again.", "error"); return; }
  chrome.sidePanel.open({ windowId }).then(() => window.close(), err => say(`Couldn't open the chat: ${(err as Error).message}`, "error"));
}
$("open-scout").addEventListener("click", openChat);
$("nothing-chat").addEventListener("click", openChat);

(async () => {
  settings = await loadSettings();
  $("preview-base").textContent = `${settings.base}/api/crm/save`;
  $<HTMLAnchorElement>("nothing-people").href = `${settings.base}/dev/lab#people`;
  await readActiveTab();
})();
