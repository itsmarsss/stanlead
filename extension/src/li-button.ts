// The LinkedIn Save button (opt-in, D52). Registered by Options only while "Show a Save button on
// LinkedIn profiles" is on, for https://www.linkedin.com/in/* pages. It adds one StanLead button
// near the profile's action buttons (finding them is the only DOM lookup before a click) and
// reads nothing until it is clicked. A click reads the visible profile header with the popup's
// extractor and opens the popup's form in a small in-page panel; Save goes through the
// extension's service worker. Everything lives in a shadow root so LinkedIn's styles don't leak.
import { extractPage, type PageRead } from "./extract";
import { buildSaveBody, saveBlocker, type Choice, type SaveForm } from "./payload";
import { loadSettings } from "./settings";

const HOST_ID = "stanlead-save-host";
const ACTIONS = [".pvs-profile-actions", ".pv-top-card-v2-ctas", ".pv-top-card__actions", "main section .artdeco-card .ph5 > div:last-child"];

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: Inter, system-ui, -apple-system, "Segoe UI", sans-serif; }
.btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border-radius: 16px; border: 1px solid #D61F69;
  background: #fff; color: #D61F69; font-size: 14px; font-weight: 600; cursor: pointer; }
.btn:hover { background: #FDECF3; }
.btn:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible { outline: 2px solid #222; outline-offset: 2px; }
.dot { width: 14px; height: 14px; border-radius: 4px; background: #D61F69; color: #fff; font-size: 10px; line-height: 14px; text-align: center; font-weight: 800; }
.float { position: fixed; right: 20px; bottom: 20px; z-index: 2147483000; box-shadow: 0 2px 10px rgba(0,0,0,.15); }
.wrap { display: inline-block; margin: 8px 0 0; }
.panel { position: fixed; top: 72px; right: 20px; width: 340px; max-height: calc(100vh - 96px); overflow: auto; z-index: 2147483001;
  background: #fff; color: #222; border: 1px solid #222; border-radius: 16px; padding: 14px 16px; font-size: 14px; line-height: 1.45;
  box-shadow: 0 8px 30px rgba(0,0,0,.2); display: grid; gap: 10px; }
.top { display: flex; align-items: center; gap: 8px; } .top h2 { flex: 1; font-size: 15px; margin: 0; }
.x { border: 0; background: none; font-size: 18px; cursor: pointer; color: #6A6A6A; }
label, .label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 4px; }
input[type=text], textarea { width: 100%; font: inherit; color: #222; background: #fff; border: 1px solid #B0B0B0; border-radius: 12px; padding: 6px 10px; }
textarea { min-height: 48px; resize: vertical; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.seg button { min-height: 34px; border: 1px solid #222; border-radius: 12px; background: #fff; color: #222; font-weight: 600; font-size: 13px; cursor: pointer; }
.seg button[aria-checked=true] { background: #D61F69; border-color: #D61F69; color: #fff; }
.checks { display: grid; gap: 4px; max-height: 110px; overflow: auto; } .checks label { display: flex; gap: 8px; font-weight: 400; font-size: 13px; }
.muted { color: #6A6A6A; font-size: 12px; } .ok { color: #15803D; font-weight: 600; } .err { color: #B45309; }
.save { height: 36px; border-radius: 12px; border: 0; background: #D61F69; color: #fff; font-weight: 600; font-size: 14px; cursor: pointer; }
.save:disabled { opacity: .5; cursor: not-allowed; }
a { color: #D61F69; }
@media (prefers-color-scheme: dark) {
  .panel { background: #1E1E1E; color: #F2F2F2; border-color: #5A5A5A; }
  input[type=text], textarea { background: #1E1E1E; color: #F2F2F2; border-color: #5A5A5A; }
  .seg button { background: #1E1E1E; color: #F2F2F2; border-color: #F2F2F2; }
  .btn { background: #1E1E1E; }
}`;

const isProfile = () => /^\/in\/[^/]+/.test(location.pathname);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
}

let host: HTMLElement | null = null;
let root: ShadowRoot;
let panel: HTMLElement | null = null;

function mount() {
  if (host?.isConnected) return;
  host = el("div", { id: HOST_ID });
  root = host.attachShadow({ mode: "open" });
  root.append(el("style", {}, CSS));
  const btn = el("button", { class: "btn", type: "button", "aria-label": "Save this profile to StanLead" }, el("span", { class: "dot", "aria-hidden": "true" }, "S"), "Save to StanLead");
  btn.addEventListener("click", open);
  const anchor = ACTIONS.map(s => document.querySelector(s)).find(Boolean);
  if (anchor?.parentElement) {
    root.append(el("div", { class: "wrap" }, btn));
    anchor.parentElement.insertBefore(host, anchor.nextSibling);
  } else {
    btn.classList.add("float");
    root.append(btn);
    document.body.append(host);
  }
}

function close() { panel?.remove(); panel = null; }

async function open() {
  if (panel) { close(); return; }
  const read: PageRead = extractPage(document, location.href);   // the one read, on click
  const settings = await loadSettings();
  let choice: Choice = null;
  const name = el("input", { type: "text", id: "n", value: read.name, autocomplete: "off" });
  const headline = el("input", { type: "text", id: "h", value: read.headline ?? "", autocomplete: "off" });
  const org = el("input", { type: "text", id: "o", value: read.org ?? "", autocomplete: "off" });
  const note = el("textarea", { id: "note", placeholder: "Met at CreatorCon, talked about brand deals" });
  const tags = el("input", { type: "text", id: "tags", placeholder: "brand, podcast, Waterloo", autocomplete: "off" });
  const status = el("p", { class: "muted", role: "status", "aria-live": "polite" });
  const save = el("button", { class: "save", type: "button" }, "Save");
  const seg = el("div", { class: "seg", role: "radiogroup", "aria-label": "How do you know them?" });
  const choices: [Exclude<Choice, null>, string][] = [["well", "Know well"], ["bit", "Know a bit"], ["meet", "Want to meet"]];
  const segButtons = choices.map(([c, label]) => {
    const b = el("button", { type: "button", role: "radio", "aria-checked": "false" }, label);
    b.addEventListener("click", () => { choice = c; segButtons.forEach((x, i) => x.setAttribute("aria-checked", String(choices[i][0] === c))); refresh(); });
    return b;
  });
  seg.append(...segButtons);
  const mutualBoxes = read.mutuals.map(m => el("input", { type: "checkbox", value: m, checked: "" }));
  const form = (): SaveForm => ({
    name: name.value, headline: headline.value, org: org.value, url: read.url, handles: read.handles,
    mutuals: mutualBoxes.filter(b => b.checked).map(b => b.value), choice, note: note.value, tags: tags.value,
  });
  const refresh = () => { const why = saveBlocker(settings.owner, form()); status.textContent = why ?? ""; save.disabled = !!why; };
  const closeBtn = el("button", { class: "x", type: "button", "aria-label": "Close" }, "×");
  closeBtn.addEventListener("click", close);
  panel = el("div", { class: "panel", role: "dialog", "aria-label": "Save to StanLead" },
    el("div", { class: "top" }, el("span", { class: "dot", "aria-hidden": "true" }, "S"), el("h2", {}, "Save to StanLead"), closeBtn),
    el("p", { class: "muted" }, "Read from this profile just now. Nothing is sent until you press Save."),
    el("div", {}, el("label", { for: "n" }, "Name"), name),
    el("div", { class: "row" }, el("div", {}, el("label", { for: "h" }, "Role"), headline), el("div", {}, el("label", { for: "o" }, "Org"), org)),
    ...(mutualBoxes.length ? [el("div", {}, el("span", { class: "label" }, read.mutualCount && read.mutualCount > read.mutuals.length ? `Mutuals (${read.mutualCount} in all)` : "Mutuals"),
      el("div", { class: "checks" }, ...mutualBoxes.map(b => el("label", {}, b, b.value))))] : []),
    el("div", {}, el("span", { class: "label" }, "How do you know them?"), seg),
    el("div", {}, el("label", { for: "note" }, "Note"), note),
    el("div", {}, el("label", { for: "tags" }, "Tags"), tags),
    status, save);
  panel.addEventListener("input", refresh);
  panel.addEventListener("change", refresh);
  panel.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  save.addEventListener("click", async () => {
    const f = form();
    if (saveBlocker(settings.owner, f)) return;
    save.disabled = true; save.textContent = "Saving…";
    const res = await chrome.runtime.sendMessage<{ ok: boolean; merged?: boolean; count?: number; error?: string; peopleUrl?: string }>(
      { type: "stanlead.save", body: buildSaveBody(settings.owner, f) }).catch(err => ({ ok: false, error: (err as Error).message } as { ok: false; error: string; merged?: boolean; count?: number; peopleUrl?: string }));
    if (res?.ok) {
      const done = el("p", { class: "ok", role: "status" }, `${res.merged ? "Updated" : "Saved"}${res.count ? ` · ${res.count} in your network` : ""}`);
      const link = el("a", { href: res.peopleUrl ?? "#", target: "_blank", rel: "noopener" }, "See your People in StanLead");
      panel?.replaceChildren(el("div", { class: "top" }, el("span", { class: "dot", "aria-hidden": "true" }, "S"), el("h2", {}, "Save to StanLead"), closeBtn), done, link);
      link.focus();
    } else {
      status.textContent = `Couldn't save: ${res?.error ?? "no answer from the extension"}.`;
      status.className = "err";
      save.disabled = false; save.textContent = "Save";
    }
  });
  root.append(panel);
  refresh();
  name.focus();
}

function tick() {
  if (isProfile()) mount();
  else { close(); host?.remove(); host = null; }
}

// LinkedIn renders the top card late and swaps pages without reloading: place the button once the
// page settles, and keep it there (or take it away) as the user moves between pages.
tick();
let tries = 0;
const settle = setInterval(() => {
  // Move from the floating fallback to the action buttons once LinkedIn has drawn them.
  if (host && root?.querySelector(".float") && ACTIONS.some(s => document.querySelector(s))) { host.remove(); host = null; }
  tick();
  if (++tries > 10) { clearInterval(settle); setInterval(tick, 1_500); }
}, 500);
