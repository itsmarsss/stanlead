// smart.html (D53): pick a mission, press Start, watch the transcript, keep or dismiss what it
// found. The agent runs in the service worker (smart/worker.ts) over a port; this page keeps the
// port open (and pings it) for the whole session, and closing it stops Smart Scout.
import { SEARCH_BASE } from "../../../lib/agent-guard";
import { listPeople, savePerson, type Closeness, type CrmPerson } from "../api";
import { $ } from "../dom";
import { loadHelpers, loadSettings, type Settings } from "../settings";
import { originsFor, type SiteAllow } from "../scout-plan";
import type { AgentEvent, AgentState, Counts, Line } from "./agent";
import { forgetPerson } from "./api";
import { buildTasks, MAX_STEPS, type Kept, type Mission, type Task } from "./plan";

const start = $<HTMLButtonElement>("start"), pause = $<HTMLButtonElement>("pause"), resume = $<HTMLButtonElement>("resume"), stop = $<HTMLButtonElement>("stop");
const log = $("log"), status = $("status"), empty = $("empty"), plan = $("plan"), counter = $("counter");
const goal = $<HTMLInputElement>("goal"), personSel = $<HTMLSelectElement>("person"), count = $<HTMLSelectElement>("count"), allSites = $<HTMLInputElement>("all-sites");
const ALL_SITES = ["https://*/*", "http://*/*"];

let settings: Settings = { base: "", owner: "" };
let allow: SiteAllow = {};
let people: CrmPerson[] = [];

const mission = (): Mission => (document.querySelector<HTMLInputElement>("input[name=mission]:checked")?.value ?? "enrich") as Mission;

function tasks(): Task[] {
  const m = mission();
  return buildTasks(m, people, { goal: goal.value, personKey: m === "connections" ? personSel.value || undefined : undefined, count: Number(count.value), allow });
}

function refresh(): void {
  const m = mission();
  $("goal-wrap").hidden = m !== "leads";
  $("person-wrap").hidden = m !== "connections";
  $("count-label").textContent = m === "leads" ? "Rounds" : "People";
  const t = tasks();
  start.disabled = !settings.owner || !t.length;
  plan.textContent = !settings.owner ? "Set your StanLead link in Options first."
    : !t.length ? (m === "leads" ? "Type a goal." : "Save someone first: Smart Scout works around the people you saved.")
    : `${t.length} task${t.length === 1 ? "" : "s"}, up to ${MAX_STEPS} steps each: ${t.map(x => x.name ?? `"${x.goal}"`).join(", ")}.`;
}

async function load(): Promise<void> {
  settings = await loadSettings();
  allow = (await loadHelpers()).scoutAllow;
  $("owner-line").textContent = settings.owner ? `Your people: ${settings.owner} on ${settings.base}` : "";
  if (settings.owner) {
    try { people = (await listPeople(settings.base, settings.owner)) as CrmPerson[]; }
    catch (err) { plan.textContent = `Couldn't load your saved people: ${(err as Error).message}. Is StanLead running at ${settings.base}?`; }
  }
  const mine = people.filter(p => !(p as { suggested?: boolean }).suggested);
  personSel.replaceChildren(
    Object.assign(document.createElement("option"), { value: "", textContent: "My saved people, stalest first" }),
    ...mine.map(p => Object.assign(document.createElement("option"), { value: p.personKey, textContent: p.org ? `${p.name} · ${p.org}` : p.name })),
  );
  refresh();
}

// ---- Transcript and results ----

const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
const BADGE: Record<string, string> = { error: "!", done: "✓", update: "✓", nudge: "?" };
const KIND_OF: Record<string, string> = { page: "Browsing", update: "Verified", error: "Stopped or refused", done: "Session", nudge: "Needs you" };

/** One transcript row, in the side panel's log style: badge, kind and host, the line, a status dot. */
function line(l: Line): void {
  empty.hidden = true;
  const host = hostOf(l.url);
  const li = Object.assign(document.createElement("li"), { className: `entry ${l.cls}`.trim() });
  const ini = Object.assign(document.createElement("span"), { className: "ini", textContent: BADGE[l.cls] ?? (host ? host[0].toUpperCase() : "·") });
  ini.setAttribute("aria-hidden", "true");
  const body = Object.assign(document.createElement("div"), { className: "entry-body" });
  const meta = Object.assign(document.createElement("span"), { className: "meta", textContent: host ? `${KIND_OF[l.cls] ?? "Step"} · ${host}` : KIND_OF[l.cls] ?? "Step" });
  const text: HTMLElement = l.url && /^https?:/.test(l.url)
    ? Object.assign(document.createElement("a"), { href: l.url, target: "_blank", rel: "noopener" })
    : document.createElement("span");
  text.className = "line"; text.textContent = l.text; text.title = l.text;
  body.append(meta, text);
  const dot = Object.assign(document.createElement("span"), { className: "sdot" });
  dot.setAttribute("aria-hidden", "true");
  li.append(ini, body, dot);
  log.append(li);
  li.scrollIntoView({ block: "nearest" });
}

const KIND: Record<Kept["kind"], string> = { lead: "Lead", connection: "Connection", role: "Role", post: "Recent" };

function result(k: Kept): void {
  $("results-empty").hidden = true;
  const li = Object.assign(document.createElement("li"), { className: "result" });
  const role = [k.title, k.org].filter(Boolean).join(" · ");
  const who = Object.assign(document.createElement("div"), { className: "who" });
  who.append(Object.assign(document.createElement("span"), { className: "chip", textContent: KIND[k.kind] }), document.createTextNode(k.name));
  if (role) who.append(Object.assign(document.createElement("span"), { className: "role", textContent: role }));
  li.append(who);
  if (k.kind === "connection") li.append(Object.assign(document.createElement("div"), { className: "small muted", textContent: `Publicly connected to ${k.otherName}. Not someone you know until you say so.` }));
  li.append(Object.assign(document.createElement("blockquote"), { textContent: `"${k.quote}"` }));
  const src = Object.assign(document.createElement("a"), { href: k.url, target: "_blank", rel: "noopener", className: "src", textContent: `Source: ${hostOf(k.url)}` });
  const acts = Object.assign(document.createElement("div"), { className: "acts" });
  acts.append(src);
  if ((k.kind === "lead" || k.kind === "connection") && k.status === "saved") {
    const sel = document.createElement("select");
    sel.className = "field";
    sel.setAttribute("aria-label", `How you know ${k.name}`);
    for (const [v, t] of [["meet", "Want to meet"], ["bit", "Know a bit"], ["well", "Know well"]]) sel.append(Object.assign(document.createElement("option"), { value: v, textContent: t }));
    const save = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-primary btn-sm", textContent: "Save" });
    const dismiss = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-ghost", textContent: "Dismiss" });
    const note = Object.assign(document.createElement("span"), { className: "small muted" });
    save.addEventListener("click", async () => {
      const closeness: Closeness = sel.value === "well" ? 3 : sel.value === "bit" ? 2 : null;
      save.disabled = dismiss.disabled = true;
      try {
        await savePerson(settings.base, {
          owner: settings.owner, closeness, wantToMeet: closeness === null,
          person: { name: k.name, url: k.url, ...(k.org ? { org: k.org } : {}), ...(k.title ? { headline: k.title } : {}) },
        });
        note.textContent = closeness === null ? "Saved as someone you want to meet" : "Saved as someone you know";
        sel.remove(); save.remove(); dismiss.remove();
      } catch (err) { note.textContent = `Couldn't save: ${(err as Error).message}`; save.disabled = dismiss.disabled = false; }
    });
    dismiss.addEventListener("click", async () => {
      save.disabled = dismiss.disabled = true;
      try { await forgetPerson(settings.base, settings.owner, k.personKey); li.remove(); }
      catch (err) { note.textContent = `Couldn't dismiss: ${(err as Error).message}`; save.disabled = dismiss.disabled = false; }
    });
    acts.append(sel, save, dismiss, note);
  } else if (k.status === "already_known" || k.status === "already_saved") {
    acts.append(Object.assign(document.createElement("span"), { className: "small muted", textContent: k.status === "already_known" ? "Already in your network" : "Already saved" }));
  } else if (k.status === "updated") {
    acts.append(Object.assign(document.createElement("span"), { className: "small muted", textContent: "Updated their role" }));
  }
  li.append(acts);
  $("results").append(li);
}

function show(state: AgentState, text: string, c?: Counts): void {
  const live = state === "running" || state === "paused";
  start.hidden = live; pause.hidden = state !== "running"; resume.hidden = state !== "paused"; stop.hidden = !live;
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select:not(.results select)")) el.disabled = live;
  status.textContent = text;
  if (c) {
    const b = Object.assign(document.createElement("b"), { textContent: String(c.verified) });
    counter.replaceChildren(b, ` finding${c.verified === 1 ? "" : "s"} verified · ${c.dropped} dropped` + (c.tasks ? ` · task ${c.task} of ${c.tasks} · ${c.actions} page action${c.actions === 1 ? "" : "s"}` : ""));
  }
}

let asking: string | null = null;
function ask(url: string | null): void {
  $("ask").hidden = !url;
  if (url) $("ask-text").textContent = `Smart Scout wants to read ${hostOf(url)}.`;
  asking = url;
}

// ---- The worker ----

const port = chrome.runtime.connect({ name: "smart" });
const ping = setInterval(() => { try { port.postMessage({ type: "ping" }); } catch { clearInterval(ping); } }, 20_000);
function handle(e: AgentEvent): void {
  if (e.type === "state") show(e.state, e.status, e.counts);
  else if (e.type === "line") line(e.line);
  else if (e.type === "found") result(e.kept);
}
port.onMessage.addListener((msg: AgentEvent | { type: "snapshot"; events: AgentEvent[]; asking: string | null } | { type: "ask"; url: string | null }) => {
  if (msg.type === "snapshot") { msg.events.forEach(handle); ask(msg.asking); }
  else if (msg.type === "ask") ask(msg.url);
  else handle(msg);
});

start.addEventListener("click", async () => {
  const t = tasks();
  if (!t.length) return;
  // Permissions first, before any other await, so the request still counts as this click.
  const wantAll = allSites.checked;
  // Explicit https:// and http:// patterns: Chrome grants only patterns inside the manifest's optional hosts.
  const origins = [...new Set([...originsFor([{ url: SEARCH_BASE }, ...t.map(x => ({ url: x.firstUrl }))]), `${settings.base}/*`, ...(wantAll ? ALL_SITES : [])])];
  const hadAll = wantAll ? chrome.permissions.contains({ origins: ALL_SITES }) : Promise.resolve(true);
  const granted = await chrome.permissions.request({ permissions: ["tabs", "tabGroups"], origins });
  if (!granted) { status.textContent = "Smart Scout needs those permissions to open pages. Nothing was opened."; return; }
  log.replaceChildren(); empty.hidden = false;
  $("results").replaceChildren(); $("results-empty").hidden = false;
  const win = await chrome.windows.getCurrent().catch(() => ({ id: undefined }));
  port.postMessage({ type: "start", tasks: t, windowId: win.id, dropAllSites: wantAll && !(await hadAll) });
});
pause.addEventListener("click", () => port.postMessage({ type: "pause" }));
resume.addEventListener("click", () => port.postMessage({ type: "resume" }));
stop.addEventListener("click", () => port.postMessage({ type: "stop" }));
$("ask-allow").addEventListener("click", async () => {
  if (!asking) return;
  const ok = await chrome.permissions.request({ origins: originsFor([{ url: asking }]) });
  port.postMessage({ type: "site", ok });
});
$("ask-skip").addEventListener("click", () => port.postMessage({ type: "site", ok: false }));
$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
for (const el of document.querySelectorAll("input[name=mission], #goal, #person, #count")) el.addEventListener("input", refresh);
for (const el of document.querySelectorAll("input[name=mission], #person, #count")) el.addEventListener("change", refresh);

void load();
