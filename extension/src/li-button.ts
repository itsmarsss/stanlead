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
* { box-sizing: border-box; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
/* The palette (dev/brand/palette.md, as extension/static/tokens.css), repeated here: a shadow root
   can't see the extension's tokens, and this sits on linkedin.com, so it carries its own values. */
.panel, .btn { --accent: #594DE5; --accent-strong: #4638C9; --accent-text: #4F43D6; --on-accent: #FFFFFF; --soft: #EFEEF8;
  --ink: #16142B; --muted: #5D5A73; --line: #E1E0EE; --surface: #FFFFFF; --ok: #13733A; --err: #D92D20; --tick: #FFFFFF;
  --ring: rgb(89 77 229 / .18); }
.btn { display: inline-flex; align-items: center; gap: 8px; height: 34px; padding: 0 16px 0 10px; border-radius: 999px; border: 0;
  background: var(--accent); color: var(--on-accent); font-size: 14px; font-weight: 600; cursor: pointer;
  box-shadow: 0 1px 2px rgb(22 20 43 / .08); transition: background-color .15s; }
.btn:hover { background: var(--accent-strong); }
/* On the accent button the mark inverts: a white tile with an accent door. */
.btn .mark rect { fill: var(--on-accent); } .btn .mark path { fill: var(--accent); }
.btn:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.mark { width: 20px; height: 20px; display: block; flex: none; }
.mark svg { width: 100%; height: 100%; display: block; }
.mark rect { fill: var(--accent); } .mark path { fill: var(--on-accent); }
  background: var(--act); color: var(--on-act); font-size: 14px; font-weight: 600; cursor: pointer;
  box-shadow: 0 1px 2px rgb(16 24 40 / .04), 0 12px 32px -16px rgb(16 24 40 / .14); transition: background-color .15s; }
.btn:hover { background: var(--act-hover); }
.btn:focus-visible, button:focus-visible, input:focus-visible, textarea:focus-visible, a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.mark { width: 20px; height: 20px; display: block; flex: none; }
.mark svg { width: 100%; height: 100%; display: block; }
.mark rect { fill: #594DE5; } .mark path { fill: #fff; }   /* the flat mark (dev/brand/palette.md) */
.float { position: fixed; right: 24px; bottom: 24px; z-index: 2147483000; }
.wrap { display: inline-block; margin: 8px 0 0; }
.panel { position: fixed; top: 72px; right: 24px; width: 360px; max-height: calc(100vh - 96px); overflow: auto; z-index: 2147483001;
  background: var(--surface); color: var(--ink); border: 1.5px solid var(--line); border-radius: 16px; padding: 16px; font-size: 14px; line-height: 1.5;
  box-shadow: 0 16px 40px -12px rgb(22 20 43 / .18); display: grid; gap: 12px; }
.top { display: flex; align-items: center; gap: 8px; padding-bottom: 12px; border-bottom: 1px solid var(--line); }
.top h2 { flex: 1; font-size: 15px; font-weight: 800; letter-spacing: -0.03em; color: var(--ink); margin: 0; }
.x { width: 28px; height: 28px; border-radius: 50%; border: 0; background: none; font-size: 18px; line-height: 1; cursor: pointer; color: var(--muted); }
.x:hover { background: var(--soft); color: var(--ink); }
label, .label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--ink); }
input[type=text], textarea { width: 100%; font: inherit; font-size: 14px; color: var(--ink); background: var(--surface); border: 1.5px solid var(--line); border-radius: 12px; padding: 8px 12px; min-height: 38px; outline: none; }
input[type=text]:focus, textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 4px var(--ring); outline: none; }
textarea { min-height: 56px; resize: vertical; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; background: var(--soft); border: 1.5px solid var(--line); border-radius: 12px; }
.seg button { min-height: 32px; border: 0; border-radius: 8px; background: transparent; color: var(--muted); font-weight: 600; font-size: 13px; cursor: pointer; }
.seg button[aria-checked=true] { background: var(--accent); color: var(--on-accent); }
.checks { display: grid; gap: 2px; max-height: 120px; overflow: auto; padding: 4px; border: 1.5px solid var(--line); border-radius: 12px; }
.checks label { display: flex; align-items: center; gap: 8px; font-weight: 400; font-size: 13px; padding: 4px 6px; margin: 0; }
.checks input { accent-color: var(--accent); width: 16px; height: 16px; margin: 0; }
.muted { color: var(--muted); font-size: 12px; margin: 0; } .muted:empty { display: none; }
.ok { display: flex; align-items: center; gap: 8px; font-weight: 600; margin: 0; }
.ok::before { content: "✓"; width: 24px; height: 24px; border-radius: 50%; background: var(--ok); color: var(--tick); display: grid; place-content: center; font-size: 13px; }
.err { color: var(--err); font-size: 13px; margin: 0; }
.save { height: 40px; border-radius: 999px; border: 0; background: var(--accent); color: var(--on-accent); font-weight: 600; font-size: 14px; cursor: pointer; }
.save:hover:not(:disabled) { background: var(--accent-strong); }
.save:disabled { opacity: .45; cursor: not-allowed; }
a { color: var(--accent-text); font-weight: 600; }
@media (prefers-color-scheme: dark) {
  .panel, .btn { --accent: #6F64F0; --accent-strong: #8A80F5; --accent-text: #A59EF8; --on-accent: #FFFFFF; --soft: #1F1D35;
    --ink: #F2F1FA; --muted: #A6A3BD; --line: #2C2A44; --surface: #17162A; --ok: #4ADE80; --err: #F87171; --tick: #0E0D1A;
    --ring: rgb(111 100 240 / .24); }
  .panel { box-shadow: 0 12px 40px rgb(0 0 0 / .45); }
  .btn { box-shadow: none; }

  .mark rect { fill: #6F64F0; }
}`;

const MARK_SVG = '<svg viewBox="0 0 128 128" aria-hidden="true"><rect width="128" height="128" rx="28"/><path d="M74 100.66A38 38 0 1 0 54 100.66V66a10 10 0 0 1 20 0Z"/></svg>';
/** The open-door mark (a constant SVG, so innerHTML is safe here). */
function mark(): HTMLElement { const m = el("span", { class: "mark", "aria-hidden": "true" }); m.innerHTML = MARK_SVG; return m; }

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
  const btn = el("button", { class: "btn", type: "button", "aria-label": "Save this profile to StanLead" }, mark(), "Save to StanLead");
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
  const tags = el("input", { type: "text", id: "tags", placeholder: "brand, podcast, design", autocomplete: "off" });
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
    el("div", { class: "top" }, mark(), el("h2", {}, "Save to StanLead"), closeBtn),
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
      panel?.replaceChildren(el("div", { class: "top" }, mark(), el("h2", {}, "Save to StanLead"), closeBtn), done, link);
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
