// smart.html (D53): pick a mission, press Start, watch the transcript, keep or dismiss what it
// found. The agent runs in the service worker (smart/worker.ts) over a port; this page keeps the
// port open (and pings it) for the whole session, and closing it stops Smart Scout.
import { SEARCH_BASE } from "../../../lib/agent-guard";
import { listPeople, savePerson, type Closeness, type CrmPerson } from "../api";
import { $ } from "../dom";
import { loadHelpers, loadSettings, type Settings } from "../settings";
import type { SiteAllow } from "../scout-plan";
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
const hostPattern = (u: string) => { try { return `*://*.${new URL(u).hostname.replace(/^www\./, "")}/*`; } catch { return ""; } };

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

function line(l: Line): void {
  empty.hidden = true;
  const li = document.createElement("li");
  li.className = l.cls;
  if (l.url && /^https?:/.test(l.url)) {
    const a = Object.assign(document.createElement("a"), { href: l.url, target: "_blank", rel: "noopener", textContent: l.text });
    li.append(a);
  } else li.textContent = l.text;
  log.append(li);
  li.scrollIntoView({ block: "nearest" });
}

const KIND: Record<Kept["kind"], string> = { lead: "Lead", connection: "Connection", role: "Role", post: "Recent" };

function result(k: Kept): void {
  $("results-empty").hidden = true;
  const li = document.createElement("li");
  li.className = "card";
  const role = [k.title, k.org].filter(Boolean).join(" · ");
  const who = Object.assign(document.createElement("div"), { className: "who" });
  who.append(Object.assign(document.createElement("span"), { className: "tag", textContent: `${KIND[k.kind]} ` }), document.createTextNode(k.name + (role ? ` · ${role}` : "")));
  li.append(who);
  if (k.kind === "connection") li.append(Object.assign(document.createElement("div"), { className: "small muted", textContent: `Publicly connected to ${k.otherName}. Not someone you know until you say so.` }));
  li.append(Object.assign(document.createElement("blockquote"), { textContent: `"${k.quote}"` }));
  const src = Object.assign(document.createElement("a"), { href: k.url, target: "_blank", rel: "noopener", className: "small", textContent: `Source: ${new URL(k.url).hostname.replace(/^www\./, "")}` });
  const acts = Object.assign(document.createElement("div"), { className: "acts" });
  acts.append(src);
  if ((k.kind === "lead" || k.kind === "connection") && k.status === "saved") {
    const sel = document.createElement("select");
    sel.className = "field small";
    sel.setAttribute("aria-label", `How you know ${k.name}`);
    for (const [v, t] of [["meet", "Want to meet"], ["bit", "Know a bit"], ["well", "Know well"]]) sel.append(Object.assign(document.createElement("option"), { value: v, textContent: t }));
    const save = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-primary small", textContent: "Save" });
    const dismiss = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-ghost small", textContent: "Dismiss" });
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
  if (c) counter.textContent = `${c.verified} finding${c.verified === 1 ? "" : "s"} verified · ${c.dropped} dropped` + (c.tasks ? ` · task ${c.task} of ${c.tasks} · ${c.actions} page actions` : "");
}

function ask(origin: string | null): void {
  $("ask").hidden = !origin;
  if (origin) $("ask-text").textContent = `Smart Scout wants to read ${origin.replace(/^\*:\/\/\*\.|\/\*$/g, "")}.`;
  askOrigin = origin;
}
let askOrigin: string | null = null;

// ---- The worker ----

const port = chrome.runtime.connect({ name: "smart" });
const ping = setInterval(() => { try { port.postMessage({ type: "ping" }); } catch { clearInterval(ping); } }, 20_000);
function handle(e: AgentEvent): void {
  if (e.type === "state") show(e.state, e.status, e.counts);
  else if (e.type === "line") line(e.line);
  else if (e.type === "found") result(e.kept);
}
port.onMessage.addListener((msg: AgentEvent | { type: "snapshot"; events: AgentEvent[]; asking: string | null } | { type: "ask"; origin: string | null }) => {
  if (msg.type === "snapshot") { msg.events.forEach(handle); ask(msg.asking); }
  else if (msg.type === "ask") ask(msg.origin);
  else handle(msg);
});

start.addEventListener("click", async () => {
  const t = tasks();
  if (!t.length) return;
  // Permissions first, before any other await, so the request still counts as this click.
  const wantAll = allSites.checked;
  const origins = [...new Set([hostPattern(SEARCH_BASE), `${settings.base}/*`, ...t.map(x => hostPattern(x.firstUrl)), ...(wantAll ? ALL_SITES : [])])].filter(Boolean);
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
  const origin = askOrigin;
  if (!origin) return;
  const ok = await chrome.permissions.request({ origins: [origin] });
  port.postMessage({ type: "site", ok });
});
$("ask-skip").addEventListener("click", () => port.postMessage({ type: "site", ok: false }));
$("open-options").addEventListener("click", () => void chrome.runtime.openOptionsPage());
for (const el of document.querySelectorAll("input[name=mission], #goal, #person, #count")) el.addEventListener("input", refresh);
for (const el of document.querySelectorAll("input[name=mission], #person, #count")) el.addEventListener("change", refresh);

void load();
