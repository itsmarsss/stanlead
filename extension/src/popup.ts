// The Save popup. Opening it (toolbar click or Alt+Shift+S) grants activeTab for this tab only;
// it reads the page once and sends nothing until the user presses Save.
import type { PageRead } from "./extract";
import { listPeople, savePerson } from "./api";
import { buildSaveBody, saveBlocker, type Choice, type SaveForm } from "./payload";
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
const choiceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("#closeness [data-choice]"));

function currentForm(): SaveForm {
  const mutuals = Array.from(document.querySelectorAll<HTMLInputElement>("#mutuals input:checked")).map(i => i.value);
  return {
    name: name.value, headline: headline.value, org: org.value, url: read?.url ?? "",
    handles: read?.handles ?? [], mutuals, choice, note: note.value, tags: tags.value,
  };
}

function refresh(): void {
  const f = currentForm();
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
  status.textContent = r.site === "web" ? "Read from this page. Edit anything before saving." : `Read from this ${labelOf(r.site)} profile. Edit anything before saving.`;
  setChoice(null);
  name.focus();
}

function labelOf(site: PageRead["site"]): string {
  return ({ linkedin: "LinkedIn", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", x: "X", substack: "Substack", medium: "Medium", beehiiv: "beehiiv", web: "" })[site];
}

async function readActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  windowId = tab?.windowId;
  if (!tab?.id || !tab.url || !/^https?:/.test(tab.url)) {
    status.textContent = "StanLead can only read ordinary web pages. Open a profile or personal site and try again.";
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
    fill(read);
  } catch {
    status.textContent = "Couldn't read this page. Chrome blocks extensions on some pages (the Web Store, other extensions).";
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

$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
$("open-scout").addEventListener("click", () => {
  if (windowId !== undefined) void chrome.sidePanel.open({ windowId }).then(() => window.close());
});

(async () => {
  settings = await loadSettings();
  $("preview-base").textContent = `${settings.base}/api/crm/save`;
  await readActiveTab();
})();
