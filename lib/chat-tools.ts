// The chat's tools (D55). Server tools reuse what the app already does, exactly: start_run is
// /api/run (startOrReplay), tap is /api/run/:id/know (applyKnow), find_paths is phase 2, messages is
// /api/messages, go_deeper is D50, the crm_* tools are the CRM (D51), scout_refresh is server Scout,
// and web_leads is Smart Scout's search-and-verify step (D53) run on the server with fetchPage.
// Client tools (browse, the LinkedIn reads, D54) run in the user's browser through ctx.client.
// Cards are built here from what the tools found, each with its source; nothing in a card comes
// from the model's text (rule 1).
import { z } from "zod";
import { linkedInUrlFor, runTargets } from "./boosters";
import { NETWORK_TOOLS } from "./chat-network";
import { type Card, type ChatCtx, type MessagesCard, type NudgeCard, type PathCard, type PersonCard, ToolError, type ToolDef } from "./chat";
import { agentStep, type Kept, type Page as AgentPage } from "./crm-agent";
import { findRow, forgetPeople, listPeople, savePerson } from "./crm";
import { ingestPage, scout } from "./crm-scout";
import { listCrmRows, listRunsByOwner, sameOwner, saveSnapshot } from "./db";
import type { RunEvent } from "./events";
import { fetchPage } from "./fetchPage";
import { hooksFor } from "./hooks";
import { anySignal, publicUrlBlockReason, timeoutSignal } from "./http";
import { msgKey, writeMessages } from "./messages";
import { normName, profileKey } from "./people";
import { getRun, type RunHandle } from "./registry";
import { applyKnow, canStartDeeper, canStartPhase2, deeper, phase2, startOrReplay } from "./runner";
import { RunRequest } from "./schemas";
import { RELATION_LABEL } from "./client/labels";
import type { Edge, Messages, Page as WebPage, Path, RunSnapshot } from "./types";

// ---- Limits ----

/** Smart Scout steps a web_leads call may take (each is one fast model call). */
export const WEB_LEADS_STEPS = 4;
export const PHASE1_WAIT_MS = 6 * 60_000;
export const PHASE2_WAIT_MS = 3 * 60_000;
export const MESSAGES_BUDGET_MS = 25_000;
const TARGET_CARDS = 5, NEAR_CARDS = 3, PATH_CARDS = 3, NUDGE_CARDS = 5, CRM_CARDS = 6;
/** Targets whose mutuals StanLead checks by itself after a run (D55 auto work). */
export const AUTO_MUTUAL_TARGETS = 2;

export const defaultDeps = { startRun: (body: RunRequest, ownerKey: string) => startOrReplay(body, ownerKey), now: () => Date.now() };

// ---- Small helpers ----

const host = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
const OWN_VIA = new Set<Edge["evidenceVia"]>(["import", "screenshot", "memory", "linkedin"]);
const nameOf = (snap: RunSnapshot, id: string) => (id === "a" ? "You" : snap.people[id]?.name ?? id);
const card = (ctx: ChatCtx, c: Card) => ctx.emit({ type: "card", card: c });
const say = (ctx: ChatCtx, text: string) => ctx.emit({ type: "say", text });
const progress = (ctx: ChatCtx, text: string) => ctx.emit({ type: "progress", text });
const list = (names: string[]) => names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
const first = (name: string) => name.split(/\s+/)[0];
/** Lowercase words without accents or punctuation, for plain substring search. */
const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** The owner's run, or a ToolError the model reads. Only the run's owner may use it. */
export function ownRun(ctx: Pick<ChatCtx, "ownerKey">, runId: string): RunHandle {
  const h = getRun(runId);
  if (!h) throw new ToolError(`No run with id ${runId}`);
  if (!sameOwner(h.snap.ownerKey, ctx.ownerKey)) throw new ToolError("That run belongs to someone else");
  return h;
}

/**
 * Follows a run's events from `after` until `until` matches (that event), a fatal error (that
 * event), the timeout or the signal (undefined). Each event goes to onEvent first.
 */
export function follow(h: RunHandle, after: number, until: (e: RunEvent) => boolean, onEvent: (e: RunEvent) => void, signal: AbortSignal, ms: number): Promise<RunEvent | undefined> {
  return new Promise(resolve => {
    let finished = false;
    let un: (() => void) | undefined;
    const finish = (e?: RunEvent) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer); signal.removeEventListener("abort", onAbort); un?.();
      resolve(e);
    };
    const onAbort = () => finish();
    const timer = setTimeout(() => finish(), ms);
    signal.addEventListener("abort", onAbort, { once: true });
    un = h.subscribe(after, e => {
      if (finished) return;
      onEvent(e);
      if (until(e) || (e.type === "error" && !e.recoverable)) finish(e);
    });
    if (finished) un();
  });
}

/** The progress line a run event earns in the chat's Working row, or undefined. Pure. */
export function progressLine(e: RunEvent): string | undefined {
  switch (e.type) {
    case "step.started": return e.label;
    case "step.progress": return e.message;
    case "target.found": return `Found ${e.target.person.name}${e.target.person.org ? ` at ${e.target.person.org}` : ""}`;
    case "deeper.started": return "Looking one step further out";
    case "path.ranked": return e.paths.length ? `Ranked ${e.paths.length} path${e.paths.length === 1 ? "" : "s"}` : "No warm path yet";
    default: return undefined;
  }
}

const relay = (ctx: ChatCtx) => {
  let last = "";
  return (e: RunEvent) => { const t = progressLine(e); if (t && t !== last) { last = t; progress(ctx, t); } };
};

// ---- Cards from a run (pure) ----

export function targetCards(snap: RunSnapshot, max = TARGET_CARDS): PersonCard[] {
  return snap.targets.slice(0, max).map(t => ({
    kind: "person", id: `${snap.id}:${t.person.id}`, name: t.person.name,
    ...(t.person.headline ? { role: t.person.headline } : {}), ...(t.person.org ? { org: t.person.org } : {}),
    why: t.stale ? `${t.fitReason} (may no longer fit: ${t.stale.reason})` : t.fitReason,
    quote: t.sourceQuote, sourceUrl: t.sourceUrl, sourceLabel: host(t.sourceUrl),
    runId: snap.id, personId: t.person.id, status: "target", actions: ["know_well", "know_bit", "save"],
    ...(t.person.photoUrl ? { photoUrl: t.person.photoUrl } : {}),
  }));
}

const between = (snap: RunSnapshot, x: string, y: string) =>
  snap.edges.filter(e => (e.from === x && e.to === y) || (e.from === y && e.to === x)).sort((a, b) => b.confidence - a.confidence);

/**
 * People around the targets the user might know, for her to tap: someone her network memory
 * recognised first (suggested), then the linked ring by link strength, then the org ring. Each
 * says how they connect to which target, with that link's source. Pure.
 */
export function nearCards(snap: RunSnapshot, max = NEAR_CARDS): PersonCard[] {
  const targets = new Set(snap.targets.map(t => t.person.id));
  const best = new Map<string, { score: number; c: PersonCard }>();
  for (const t of snap.targets) {
    const d = t.person;
    for (const n of snap.near[d.id] ?? []) {
      const p = snap.people[n.personId];
      if (!p || p.id === "a" || targets.has(p.id) || snap.dismissed.includes(p.id) || snap.knows[p.id] || n.depth === 2) continue;
      const e = between(snap, p.id, d.id)[0];
      const suggested = !!snap.suggested[p.id]?.length;
      const score = (suggested ? 10 : 0) + (n.ring === "linked" && e ? 2 + e.confidence : p.orgEvidence ? 1 : 0);
      if (score <= 0) continue;
      const own = e && OWN_VIA.has(e.evidenceVia);
      const why = e ? `${RELATION_LABEL[e.relation]} with ${d.name}${own ? " (your own data)" : ""}` : `Also at ${d.org ?? "their org"}, near ${d.name}`;
      const src = e ? (own ? undefined : e.evidenceUrl) : p.orgEvidence?.url;
      const c: PersonCard = {
        kind: "person", id: `${snap.id}:${p.id}`, name: p.name, ...(p.headline ? { role: p.headline } : {}), ...(p.org ? { org: p.org } : {}),
        why: suggested ? `In your network · ${why}` : why, quote: e?.evidenceQuote ?? p.orgEvidence?.quote,
        ...(src ? { sourceUrl: src, sourceLabel: host(src) } : {}), runId: snap.id, personId: p.id, status: suggested ? "known" : "near",
        actions: ["know_well", "know_bit", "dismiss"], ...(p.photoUrl ? { photoUrl: p.photoUrl } : {}),
      };
      if ((best.get(p.id)?.score ?? -1) < score) best.set(p.id, { score, c });
    }
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, max).map(x => x.c);
}

export function pathCard(snap: RunSnapshot, p: Path): PathCard {
  const pub = p.edges.filter(e => !OWN_VIA.has(e.evidenceVia)).sort((a, b) => b.confidence - a.confidence)[0];
  const receiptUrl = pub?.evidenceUrl ?? p.orgEvidence?.url;
  return {
    kind: "path", id: `${snap.id}:${p.id}`, runId: snap.id, pathId: p.id, nodes: p.nodes.map(id => nameOf(snap, id)),
    receipt: p.weakest.label, ...(receiptUrl ? { receiptUrl } : {}), ...(p.why ? { why: p.why } : {}),
    ...(p.edges.some(e => e.evidenceVia === "linkedin") ? { own: true } : {}),
  };
}

export function messagesCard(snap: RunSnapshot, p: Path, m: Messages): MessagesCard {
  const names = p.nodes.map(id => nameOf(snap, id));
  const D = names.at(-1)!, B = names[1], C = names.length === 4 ? names[2] : undefined;
  const items: MessagesCard["items"] = [];
  if (m.toB) items.push({ label: `To ${B}`, text: m.toB });
  if (m.forwardable) items.push({ label: `For ${first(B)} to forward to ${C ?? D}`, text: m.forwardable });
  if (m.forwardableToD && C) items.push({ label: `For ${first(C)} to forward to ${D}`, text: m.forwardableToD });
  items.push({ label: `To ${D}${m.subjectLine ? ` · ${m.subjectLine}` : ""}`, text: m.toD });
  return { kind: "messages", id: `${snap.id}:${p.id}:m`, runId: snap.id, pathId: p.id, items };
}

/** What the model reads about a run: who was found, who's near them, taps, paths. Pure. */
export function runSummary(snap: RunSnapshot) {
  return {
    runId: snap.id, goal: snap.goal, status: snap.status,
    targets: snap.targets.slice(0, 6).map(t => {
      const m = storedMutuals(snap, [t.person.id])[0]?.mutuals ?? [];
      return { personId: t.person.id, name: t.person.name, role: t.person.headline, org: t.person.org, fit: Math.round(t.fit * 100) / 100, why: t.fitReason, source: host(t.sourceUrl),
        ...(m.length ? { linkedinMutuals: m.slice(0, 10).map(x => x.name) } : {}) };
    }),
    peopleNearTargets: nearCards(snap, 10).map(c => ({ personId: c.personId, name: c.name, role: c.role, org: c.org, link: c.why })),
    youKnow: Object.values(snap.knows).slice(0, 12).map(k => ({ personId: k.personId, name: snap.people[k.personId]?.name, closeness: k.closeness })),
    paths: (snap.paths ?? []).slice(0, PATH_CARDS).map(p => ({ pathId: p.id, route: p.nodes.map(id => nameOf(snap, id)).join(" → "), receipt: p.weakest.label, hasMessages: !!snap.messages[p.id] })),
    ...(snap.fallback?.steps.length ? { fallback: snap.fallback.steps.slice(0, 3).map(s => `${s.action} (${s.where})`) } : snap.fallback?.note ? { fallback: snap.fallback.note } : {}),
    stats: { pagesRead: snap.stats.pagesRead, linksVerified: snap.stats.edgesVerified, linksRejected: snap.stats.edgesRejected },
  };
}

// ---- LinkedIn mutuals a run holds, and the links StanLead knows for a person (pure) ----

const LI_PROFILE = /^https:\/\/([a-z]+\.)?linkedin\.com\/in\/[^/?#]+/i;
const MUTUAL_QUOTE = /^LinkedIn shows .+ as a mutual connection with /;

/**
 * A /in/ url is this person's only when its slug carries their surname or first name ("oskarac" is
 * Oskar Ahn-Clifford's; "byronwolcott" is not): a profile seen on someone's record can be someone else's.
 */
export function profileOf(name: string, url: string): boolean {
  if (!LI_PROFILE.test(url)) return false;
  const words = normName(name).split(" ").map(w => w.replace(/[^a-z]/g, "")).filter(w => w.length >= 3);
  const slug = (profileKey(url) ?? "").replace(/^linkedin\.com\/in\//, "").replace(/[^a-z]/g, "");
  return !!slug && [words[0], words.at(-1)].some(w => !!w && slug.includes(w));
}

export type StoredMutual = { personId: string; name: string; linkedin?: string; headline?: string; tapped: boolean };

/**
 * The LinkedIn mutuals a run holds for its targets (what earlier mutuals checks posted): each
 * target's people, with their LinkedIn profile (the url LinkedIn's card linked, kept on the A–B
 * receipt), never a guessed one. Pure.
 */
export function storedMutuals(snap: RunSnapshot, dIds?: string[]): { targetId: string; target: string; targetLinkedIn?: string; mutuals: StoredMutual[] }[] {
  return snap.targets.filter(t => !dIds || dIds.includes(t.person.id)).map(t => {
    const d = t.person.id;
    const ids = [...new Set(snap.edges.filter(e => e.evidenceVia === "linkedin" && MUTUAL_QUOTE.test(e.evidenceQuote) && (e.from === d || e.to === d))
      .map(e => (e.from === d ? e.to : e.from)))];
    const mutuals = ids.flatMap(pid => {
      const p = snap.people[pid];
      if (!p) return [];
      const receipt = snap.edges.find(e => e.evidenceVia === "linkedin" && ((e.from === "a" && e.to === pid) || (e.to === "a" && e.from === pid)) && LI_PROFILE.test(e.evidenceUrl));
      const linkedin = receipt?.evidenceUrl ?? p.urls.find(u => profileOf(p.name, u));
      return [{ personId: pid, name: p.name, ...(linkedin ? { linkedin } : {}), ...(p.headline ? { headline: p.headline } : {}), tapped: !!snap.knows[pid] }];
    });
    const li = linkedInUrlFor(snap, d);
    return { targetId: d, target: t.person.name, ...(li ? { targetLinkedIn: li } : {}), mutuals };
  });
}

/** One card per stored mutual: their LinkedIn as the source, labelled as her own data. Pure. */
export function mutualCards(snap: RunSnapshot, list: ReturnType<typeof storedMutuals>): PersonCard[] {
  return list.flatMap(t => t.mutuals.map(m => ({
    kind: "person" as const, id: `${snap.id}:li:${t.targetId}:${m.personId}`, name: m.name, ...(m.headline ? { role: m.headline } : {}),
    why: `LinkedIn shows them as a mutual connection with ${t.target} (your LinkedIn)`,
    ...(m.linkedin ? { sourceUrl: m.linkedin, sourceLabel: "linkedin.com" } : {}),
    runId: snap.id, personId: m.personId, status: m.tapped ? "known" as const : "near" as const, actions: [] as PersonCard["actions"],
    ...(snap.people[m.personId]?.photoUrl ? { photoUrl: snap.people[m.personId].photoUrl } : {}),
  })));
}

export type PersonLinks = { name: string; where: string; linkedin: string[]; links: { url: string; what: string }[] };

/**
 * Every url StanLead holds for a person, by name, in one run and her network: their LinkedIn
 * profile first (their own urls, a target's source, the profile the mutuals check used, a
 * LinkedIn mutual's card link), then the pages that name them. Only urls already in the data;
 * nothing is built or guessed.
 */
export function personLinks(snap: RunSnapshot | undefined, crm: { name: string; urls: string[]; evidence: { url: string; quote: string }[] }[], name: string): PersonLinks[] {
  const want = normName(name);
  const words = want.split(" ").filter(Boolean);
  const same = (n: string) => { const x = normName(n); return x === want || (words.length >= 2 && words.every(w => x.split(" ").includes(w))) || (words.length === 1 && x.split(" ").includes(want)); };
  const out: PersonLinks[] = [];
  const add = (who: string, where: string, cands: { url?: string; what: string; trusted?: boolean }[]) => {
    const seen = new Set<string>();
    const linkedin: string[] = [], links: PersonLinks["links"] = [];
    for (const c of cands) {
      if (!c.url || !/^https?:\/\//i.test(c.url)) continue;
      const k = c.url.replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
      if (seen.has(k)) continue;
      if (LI_PROFILE.test(c.url)) { if (!c.trusted && !profileOf(who, c.url)) continue; seen.add(k); linkedin.push(c.url); continue; }
      seen.add(k); links.push({ url: c.url, what: c.what });
    }
    if (linkedin.length || links.length) out.push({ name: who, where, linkedin, links });
  };
  if (snap) {
    for (const p of Object.values(snap.people)) {
      if (p.id === "a" || !same(p.name)) continue;
      const t = snap.targets.find(x => x.person.id === p.id);
      const mutual = storedMutuals(snap).flatMap(x => x.mutuals).find(m => m.personId === p.id);
      const edges = snap.edges.filter(e => (e.from === p.id || e.to === p.id) && !OWN_VIA.has(e.evidenceVia));
      add(p.name, t ? `a target of "${snap.goal}"` : `in the run "${snap.goal}"`, [
        ...(t ? [{ url: linkedInUrlFor(snap, p.id), what: "LinkedIn" }] : []),
        ...(mutual?.linkedin ? [{ url: mutual.linkedin, what: "LinkedIn", trusted: true }] : []),   // the link on LinkedIn's own card for them
        ...p.urls.map(url => ({ url, what: "a page about them" })),
        ...(t ? [{ url: t.sourceUrl, what: `where StanLead found them: "${t.sourceQuote.slice(0, 120)}"` }] : []),
        ...(p.orgEvidence ? [{ url: p.orgEvidence.url, what: `shows them at ${p.org ?? "their org"}` }] : []),
        ...edges.map(e => ({ url: e.evidenceUrl, what: `"${e.evidenceQuote.slice(0, 120)}"` })),
      ]);
    }
  }
  for (const r of crm) {
    if (!same(r.name)) continue;
    add(r.name, "your network", [...r.urls.map(url => ({ url, what: "saved with them" })), ...r.evidence.map(e => ({ url: e.url, what: `"${e.quote.slice(0, 120)}"` }))]);
  }
  return out;
}

// ---- Run tools ----

const normGoal = (g: string) => g.trim().replace(/\s+/g, " ").toLowerCase().replace(/[.!?]+$/, "");
const ownerLink = (owner: string) => (/^https?:\/\//i.test(owner) ? owner : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(owner) ? `https://${owner}` : undefined);

/**
 * The run body for a goal from the chat: the owner's own profile (her link and name from setup).
 * A goal she already ran reuses that run's profile and named people, so StanLead replays it
 * (startOrReplay's run key) instead of searching again.
 */
export function runBodyFor(ctx: Pick<ChatCtx, "owner" | "name" | "ownerKey">, a: { goal: string; links?: string[]; knows?: { name: string; closeness?: 1 | 2 | 3 }[] }): RunRequest {
  const same = !a.links?.length ? listRunsByOwner(ctx.ownerKey, 10).find(s => normGoal(s.goal) === normGoal(a.goal)) : undefined;
  const link = ownerLink(ctx.owner);
  const profile = same
    ? { ...(same.profile.name && same.profile.name !== "You" ? { name: same.profile.name } : {}), ...(same.profile.about ? { about: same.profile.about } : {}), links: same.profile.links }
    : { ...(ctx.name ? { name: ctx.name } : {}), links: [...new Set([...(link ? [link] : []), ...(a.links ?? [])])].slice(0, 5) };
  const knows = a.knows?.length ? a.knows : same?.knowsGiven;
  const v = RunRequest.safeParse({ profile, goal: same?.goal ?? a.goal, ...(knows?.length ? { knows } : {}) });
  if (!v.success) throw new ToolError(`Can't start a run: ${v.error.issues[0]?.message ?? "bad goal"}. Ask for the user's link or name in setup.`);
  return v.data;
}

async function startRun(ctx: ChatCtx, a: z.infer<typeof StartRunArgs>) {
  const body = runBodyFor(ctx, a);
  const h = await ctx.deps.startRun(body, ctx.ownerKey);
  if (!h) throw new ToolError("StanLead couldn't start that run");
  progress(ctx, h.snap.sourceRunId ? "Opening your earlier run" : "Reading your pages");
  const end = await follow(h, -1, e => e.type === "research.done", relay(ctx), ctx.signal, PHASE1_WAIT_MS);
  if (ctx.signal.aborted) return { runId: h.snap.id, note: "stopped by the user; the run keeps going in the background" };
  if (end?.type === "error") throw new ToolError(`The run failed: ${end.message}`);
  if (!end) return { runId: h.snap.id, status: h.snap.status, note: "still researching; check again with run_status" };
  for (const c of targetCards(h.snap)) card(ctx, c);
  for (const c of nearCards(h.snap)) card(ctx, c);
  const out: Record<string, unknown> = { ...runSummary(h.snap), replayed: !!h.snap.sourceRunId };
  // D55 auto work: with LinkedIn on, check her mutuals with the top targets and turn them into paths.
  if (ctx.linkedin && h.snap.targets.length) out.linkedin = await linkedinMutuals(ctx, { runId: h.snap.id }).catch(err => ({ error: (err as Error).message }));
  return out;
}

async function findPaths(ctx: ChatCtx, h: RunHandle) {
  if (!canStartPhase2(h)) throw new ToolError(`Can't find paths while the run is ${h.snap.status}`);
  const after = h.lastSeq;
  void phase2(h, {}, ...(ctx.deps.phase2Steps ? [ctx.deps.phase2Steps] : []));
  const end = await follow(h, after, e => e.type === "run.completed", relay(ctx), ctx.signal, PHASE2_WAIT_MS);
  if (end?.type === "error") throw new ToolError(`Ranking failed: ${end.message}`);
  if (!end) return { runId: h.snap.id, status: h.snap.status, note: ctx.signal.aborted ? "stopped" : "still ranking; check with run_status" };
  for (const p of (h.snap.paths ?? []).slice(0, PATH_CARDS)) card(ctx, pathCard(h.snap, p));
  return runSummary(h.snap);
}

async function writeFor(ctx: Pick<ChatCtx, "signal">, h: RunHandle, pathId: string): Promise<MessagesCard> {
  const path = h.snap.paths?.find(p => p.id === pathId);
  if (!path) throw new ToolError(`No path ${pathId} in this run; call find_paths first`);
  const have = h.snap.messages[msgKey(pathId, "mine")];
  if (have) return messagesCard(h.snap, path, have);
  const signal = anySignal(ctx.signal, timeoutSignal(MESSAGES_BUDGET_MS));
  await hooksFor(h, path.nodes.at(-1)!, signal);
  const out = await writeMessages(undefined, h.snap, path, { style: "mine", signal });
  if (!out) throw new ToolError("Couldn't write the messages this time");
  h.snap.messages[msgKey(pathId, "mine")] = out.messages;
  saveSnapshot(h.snap);
  return messagesCard(h.snap, path, out.messages);
}

// ---- Web leads: Smart Scout's search + verify, on the server (D53) ----

export function leadCard(k: Kept): PersonCard {
  const known = k.status === "already_known";
  return {
    kind: "person", id: `lead:${k.personKey}`, name: k.name, ...(k.title ? { role: k.title } : {}), ...(k.org ? { org: k.org } : {}),
    quote: k.quote, sourceUrl: k.url, sourceLabel: host(k.url), personKey: k.personKey,
    status: known ? "known" : "lead", actions: known ? [] : ["save", "know_well", "know_bit", "dismiss"],
  };
}

/** Where web_leads is: a results page (re-run from the cache, so a finding keeps its result's url) or a page it opened. */
type LeadView = { kind: "search"; query: string } | { kind: "page"; page: AgentPage };

async function webLeads(ctx: ChatCtx, goal: string) {
  const history: string[] = [];
  const kept: Kept[] = [];
  let dropped = 0;
  const step = (n: number, v: LeadView) =>
    agentStep(ctx.ownerKey, { owner: ctx.owner, mission: "leads", task: { goal }, history: [...history], step: n,
      ...(v.kind === "search" ? { search: v.query } : { observation: v.page }) } as Parameters<typeof agentStep>[1], { signal: ctx.signal });
  let view: LeadView = { kind: "search", query: goal };
  let shown: AgentPage | undefined;     // the page the model last saw (a results page or an opened page)
  const trail: LeadView[] = [];
  let r: Awaited<ReturnType<typeof agentStep>> = await step(0, view);
  history.push(`Searched '${goal}'`);
  for (let n = 1; r && n <= WEB_LEADS_STEPS; n++) {
    shown = view.kind === "page" ? view.page : r.page ?? shown;
    for (const k of r.kept) {
      // A finding's source is a real page: a result's own url, never StanLead's results page.
      if (k.url.startsWith("https://stanlead.local/")) continue;
      if (!kept.some(x => x.personKey === k.personKey)) { kept.push(k); card(ctx, leadCard(k)); }
      history.push(`Recorded lead: ${k.name}${k.org ? ` (${k.org})` : ""}`);
    }
    for (const d of r.dropped) { dropped++; history.push(`Dropped ${d.name}: ${d.why}. Quote the page exactly.`); }
    const a = r.action;
    if (a.say) progress(ctx, a.say);
    if (a.action === "done" || n === WEB_LEADS_STEPS || ctx.signal.aborted) break;
    if (a.action === "search") { trail.push(view); view = { kind: "search", query: a.query }; history.push(`Searched '${a.query}'`); r = await step(n, view); continue; }
    if (a.action === "record") { r = await step(n, view); continue; }
    if (a.action === "back") { const prev = trail.pop(); if (!prev) break; view = prev; r = await step(n, view); continue; }
    if (a.action !== "open_link" || !shown) break;
    const link: AgentPage["links"][number] | undefined = shown.links.find(l => l.i === a.index);
    if (!link) break;
    progress(ctx, `Reading ${host(link.href)}`);
    const blocked = await publicUrlBlockReason(link.href);
    const pg: WebPage | null = blocked ? null : await fetchPage(link.href, undefined, {}).catch(() => null);
    if (!pg || pg.text.length < 200) {
      history.push(`Couldn't open ${link.href}; try another result.`);
      r = await step(n, view);
      continue;
    }
    history.push(`Opened ${pg.url}`);
    trail.push(view);
    const linkText = (href: string) => { try { return host(href) + new URL(href).pathname.slice(0, 80); } catch { return href.slice(0, 100); } };
    view = { kind: "page", page: { url: pg.url, title: pg.title, text: pg.text.slice(0, 8_000), links: pg.links.slice(0, 60).map((href: string, i: number) => ({ i, text: linkText(href), href })) } };
    r = await step(n, view);
  }
  return {
    goal, leads: kept.map(k => ({ name: k.name, role: k.title, org: k.org, source: host(k.url), status: k.status === "already_known" ? "already in your network" : "saved as someone you may want to meet" })),
    droppedUnverified: dropped,
    ...(kept.length ? {} : { note: "No lead passed the check (a named person with their role, quoted from a page)." }),
  };
}

// ---- LinkedIn (D54): her own LinkedIn, read in her browser ----

const LiResult = z.object({
  targets: z.array(z.object({ dId: z.string(), name: z.string(), found: z.number(), paths: z.number(), note: z.string().optional() }).passthrough()).default([]),
  status: z.string().optional(),
}).passthrough();

export async function linkedinMutuals(ctx: ChatCtx, a: { runId?: string; target?: string }) {
  if (!ctx.linkedin) throw new ToolError("LinkedIn is off. The user can turn on \"Use my LinkedIn too\" in the menu.");
  const runs = runTargets(ctx.ownerKey, 3);
  if (a.runId) ownRun(ctx, a.runId);
  const run = a.runId ? runs.find(r => r.runId === a.runId) : runs[0];
  if (!run?.targets.length) throw new ToolError("No run with targets yet. Start a run for a goal first.");
  const want = a.target?.trim();
  const picked = want
    ? run.targets.filter(t => t.linkedinUrl === want || normName(t.name).includes(normName(want.split(",")[0])) || normName(want).includes(normName(t.name)))
    : run.targets.slice(0, AUTO_MUTUAL_TARGETS);
  if (!picked.length) throw new ToolError(`${want} isn't one of the targets of "${run.goal}"`);
  say(ctx, `Checking your LinkedIn mutuals with ${list(picked.map(t => first(t.name)))}…`);
  progress(ctx, `Checking mutuals on LinkedIn for ${list(picked.map(t => first(t.name)))}`);
  const r = await ctx.client("linkedin_mutuals", { targets: picked.map(t => ({ runId: run.runId, ...t })) });
  if (!r.ok) throw new ToolError(`LinkedIn: ${r.error}`);
  const res = LiResult.parse(r.result);
  const found = res.targets.reduce((n, t) => n + t.found, 0);
  const h = ownRun(ctx, run.runId);
  // Who they are, by name with their LinkedIn, from what the run now holds (not the model's memory).
  const held = storedMutuals(h.snap, res.targets.map(t => t.dId));
  for (const c of mutualCards(h.snap, held)) card(ctx, c);
  let paths: unknown;
  // Mutuals are taps (her own connections): with any, rank so they become paths she can act on.
  if (found && canStartPhase2(h)) paths = await findPaths(ctx, h).catch(err => ({ error: (err as Error).message }));
  // The names first: a long paths summary is what gets cut (RESULT_CHARS), never who the mutuals are.
  return {
    runId: run.runId, status: res.status,
    checked: res.targets.map(t => {
      const m = held.find(x => x.targetId === t.dId);
      return { name: t.name, ...(m?.targetLinkedIn ? { linkedin: m.targetLinkedIn } : {}), mutuals: t.found, newPaths: t.paths, ...(t.note ? { note: t.note } : {}),
        people: (m?.mutuals ?? []).map(x => ({ name: x.name, linkedin: x.linkedin ?? null, ...(x.headline ? { role: x.headline } : {}) })) };
    }),
    ...(paths ? { paths } : {}),
  };
}

/** A stored run as the app holds it now (the registry's copy can be ahead of the database's). */
const live = (s: RunSnapshot): RunSnapshot => getRun(s.id)?.snap ?? s;

async function runMutuals(ctx: ChatCtx, a: { runId?: string; target?: string }) {
  const runs = a.runId ? [] : listRunsByOwner(ctx.ownerKey, 10).map(live);
  const snap = a.runId ? ownRun(ctx, a.runId).snap : runs.find(s => storedMutuals(s).some(t => t.mutuals.length)) ?? runs[0];
  if (!snap) throw new ToolError("No run yet. Start a run for a goal first.");
  const want = a.target?.trim();
  const ids = want ? snap.targets.filter(t => normName(t.person.name).includes(normName(want)) || normName(want).includes(normName(t.person.name))).map(t => t.person.id) : undefined;
  if (want && !ids?.length) throw new ToolError(`${want} isn't one of the targets of "${snap.goal}"`);
  const held = storedMutuals(snap, ids);
  for (const c of mutualCards(snap, held)) card(ctx, c);
  return {
    runId: snap.id, goal: snap.goal,
    targets: held.map(t => ({ name: t.target, ...(t.targetLinkedIn ? { linkedin: t.targetLinkedIn } : {}),
      mutuals: t.mutuals.map(m => ({ name: m.name, linkedin: m.linkedin ?? null, ...(m.headline ? { role: m.headline } : {}) })) })),
    ...(held.some(t => t.mutuals.length) ? {} : { note: "No LinkedIn mutuals checked for this run yet (linkedin_mutuals reads them, with LinkedIn on)." }),
  };
}

// ---- The tool table ----

const runId = z.string().min(1).max(40);
const StartRunArgs = z.object({
  goal: z.string().trim().min(5).max(500),
  links: z.array(z.string().trim().url().max(2000)).max(4).optional(),
  knows: z.array(z.object({ name: z.string().trim().min(3).max(80), closeness: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional() })).max(10).optional(),
});
const closeness = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const httpUrl = z.string().trim().max(2000).url().refine(u => /^https?:\/\//i.test(u), "must be an http(s) URL");

const t = <A extends z.ZodTypeAny>(d: Omit<ToolDef, "args" | "run"> & { args: A; run(ctx: ChatCtx, a: z.infer<A>): Promise<unknown> }): ToolDef => d as unknown as ToolDef;

export const TOOLS: ToolDef[] = [
  t({ name: "start_run", sig: "goal, links?, knows?: {name, closeness?}[]", does: "Research a goal: finds the people who can say yes (targets) and the people around them, with sources. Takes 1-3 minutes; progress shows live.",
    args: StartRunArgs, run: startRun }),
  t({ name: "run_status", sig: "runId", does: "What a run found so far: targets, people near them, taps, paths.",
    args: z.object({ runId }), run: async (ctx, a) => runSummary(ownRun(ctx, a.runId).snap) }),
  t({ name: "tap", sig: "runId, personId, closeness: 3 well | 2 a bit | 1 barely", does: "Records that the user knows this person in the run (only when the user said so).",
    args: z.object({ runId, personId: z.string().min(1).max(120), closeness }),
    run: async (ctx, a) => {
      const h = ownRun(ctx, a.runId);
      const r = applyKnow(h, { personId: a.personId, closeness: a.closeness });
      if (!r.ok) throw new ToolError(r.error);
      return { ok: true, tapped: h.snap.people[a.personId]?.name, closeness: a.closeness };
    } }),
  t({ name: "find_paths", sig: "runId", does: "Ranks the warm paths from the user's taps to the targets and writes the messages for the top ones (phase 2).",
    args: z.object({ runId }), run: (ctx, a) => findPaths(ctx, ownRun(ctx, a.runId)) }),
  t({ name: "messages", sig: "runId, pathId", does: "The messages for one path (to the person in the middle, the forwardable note, the opener), shown with Copy buttons.",
    args: z.object({ runId, pathId: z.string().min(1).max(120) }),
    run: async (ctx, a) => {
      const c = await writeFor(ctx, ownRun(ctx, a.runId), a.pathId);
      card(ctx, c);
      return { ok: true, shown: c.items.map(i => i.label) };
    } }),
  t({ name: "go_deeper", sig: "runId", does: "Looks one step further out around the targets' people (about a minute).",
    args: z.object({ runId }),
    run: async (ctx, a) => {
      const h = ownRun(ctx, a.runId);
      if (!canStartDeeper(h)) throw new ToolError(`Can't look further while the run is ${h.snap.status}`);
      const after = h.lastSeq;
      void deeper(h, {}, ...(ctx.deps.deeperAfter ? [ctx.deps.deeperAfter] : []));
      const end = await follow(h, after, e => e.type === "deeper.done", relay(ctx), ctx.signal, PHASE2_WAIT_MS);
      const done = end?.type === "deeper.done" ? end : undefined;
      return { added: done?.added ?? 0, ...runSummary(h.snap) };
    } }),
  t({ name: "crm_people", sig: "query?", does: "Searches the user's own network (people they saved, tapped or connected with) by name, org or tag.",
    args: z.object({ query: z.string().trim().max(100).optional() }),
    run: async (ctx, a) => {
      const words = plain(a.query ?? "").split(" ").filter(w => w.length >= 2);
      const all = listPeople(ctx.ownerKey).filter(p => !p.suggested);
      const hits = all.filter(p => !words.length || words.every(w => plain([p.name, p.org, p.headline, p.note, ...p.tags].filter(Boolean).join(" ")).includes(w)));
      for (const p of hits.slice(0, CRM_CARDS)) {
        const src = p.evidence[0]?.url ?? p.urls[0];
        card(ctx, { kind: "person", id: `crm:${p.personKey}`, name: p.name, ...(p.headline ? { role: p.headline } : {}), ...(p.org ? { org: p.org } : {}),
          why: p.closeness ? `You know them ${p.closeness === 3 ? "well" : p.closeness === 2 ? "a bit" : "(connection)"}${p.note ? ` · ${p.note}` : ""}` : p.wantToMeet ? "Saved: you want to meet them" : p.note,
          ...(src ? { sourceUrl: src, sourceLabel: host(src) } : {}), personKey: p.personKey, status: p.closeness ? "known" : "saved", actions: [], ...(p.photoUrl ? { photoUrl: p.photoUrl } : {}) });
      }
      return { total: all.length, matches: hits.length, people: hits.slice(0, 15).map(p => ({ name: p.name, org: p.org, role: p.headline, closeness: p.closeness ?? null, wantToMeet: p.wantToMeet, how: p.note, source: p.source })) };
    } }),
  t({ name: "crm_save", sig: "name, url, org?, headline?, closeness?, wantToMeet?, note?", does: "Saves a person to the user's network (url = a page about them).",
    args: z.object({ name: z.string().trim().min(2).max(100), url: httpUrl, org: z.string().trim().max(120).optional(), headline: z.string().trim().max(300).optional(),
      closeness: closeness.optional(), wantToMeet: z.boolean().optional(), note: z.string().trim().max(500).optional() }),
    run: async (ctx, a) => {
      const r = savePerson(ctx.ownerKey, { owner: ctx.owner, person: { name: a.name, url: a.url, ...(a.org ? { org: a.org } : {}), ...(a.headline ? { headline: a.headline } : {}) },
        ...(a.closeness ? { closeness: a.closeness } : {}), ...(a.wantToMeet !== undefined ? { wantToMeet: a.wantToMeet } : {}), ...(a.note ? { note: a.note } : {}) });
      card(ctx, { kind: "person", id: `crm:${r.personKey}`, name: a.name, ...(a.headline ? { role: a.headline } : {}), ...(a.org ? { org: a.org } : {}),
        why: r.merged ? "Updated in your network" : "Saved to your network", sourceUrl: a.url, sourceLabel: host(a.url), personKey: r.personKey, status: "saved", actions: [] });
      return { ok: true, merged: r.merged };
    } }),
  t({ name: "crm_nudges", sig: "", does: "What changed in the user's network: job changes and new posts, newest first, each with its source.",
    args: z.object({}).passthrough(),
    run: async ctx => {
      const n = nudgesFor(ctx.ownerKey);
      for (const c of n.slice(0, NUDGE_CARDS)) card(ctx, c);
      return { changes: n.slice(0, 10).map(x => ({ name: x.name, change: x.text, source: host(x.url) })) };
    } }),
  t({ name: "scout_refresh", sig: "", does: "Re-reads the public pages of the user's 5 stalest saved people for job changes and new posts (about a minute).",
    args: z.object({}).passthrough(),
    run: async ctx => {
      const names = new Map(listCrmRows(ctx.ownerKey).map(r => [r.personKey, r.name]));
      const nudges: NudgeCard[] = [];
      const r = await scout(ctx.ownerKey, { limit: 5, signal: ctx.signal, emit: e => {
        if (e.type === "scout.page") progress(ctx, `Reading ${host(e.url)}`);
        if (e.type === "scout.nudge") nudges.push({ kind: "nudge", id: `nudge:${e.personKey}:${e.nudge.at}:${nudges.length}`, name: names.get(e.personKey) ?? e.personKey, text: e.nudge.text, url: e.nudge.url });
      } });
      for (const c of nudges.slice(0, NUDGE_CARDS)) card(ctx, c);
      return { peopleUpdated: r.updated, newChanges: nudges.map(x => ({ name: x.name, change: x.text })) };
    } }),
  t({ name: "web_leads", sig: "goal", does: "Searches the web for named people who can say yes to a goal (e.g. casting producers at MrBeast), keeps only ones a page quotes with their role, and saves them as people the user may want to meet.",
    args: z.object({ goal: z.string().trim().min(3).max(300) }), run: (ctx, a) => webLeads(ctx, a.goal) }),
  t({ name: "browse", sig: "url, goal?", does: "Opens a public page in the user's browser and reads it (a page the user gave you). With a goal, records any leads the page proves.",
    args: z.object({ url: httpUrl, goal: z.string().trim().min(3).max(300).optional() }), run: browse }),
  t({ name: "linkedin_mutuals", sig: "runId?, target?", does: "Reads, in the user's own LinkedIn, the mutual connections they share with a run's targets (the top 2 by default) and turns them into warm paths.",
    args: z.object({ runId: runId.optional(), target: z.string().trim().max(300).optional() }), linkedin: true, run: linkedinMutuals }),
  t({ name: "run_mutuals", sig: "runId?, target?", does: "The LinkedIn mutuals StanLead already holds for a run's targets (from earlier mutuals checks), each by name with their LinkedIn link. No browsing.",
    args: z.object({ runId: runId.optional(), target: z.string().trim().max(300).optional() }), run: runMutuals }),
  t({ name: "person_links", sig: "name, runId?", does: "The links StanLead holds for a person (their LinkedIn first, then pages that name them), from the newest run (or runId) and the user's network. Use it whenever the user asks for someone's LinkedIn or link.",
    args: z.object({ name: z.string().trim().min(2).max(100), runId: runId.optional() }),
    run: async (ctx, a) => {
      const newest = listRunsByOwner(ctx.ownerKey, 1)[0];
      const snap = a.runId ? ownRun(ctx, a.runId).snap : newest && live(newest);
      const found = personLinks(snap, listPeople(ctx.ownerKey), a.name);
      return found.length ? { name: a.name, matches: found }
        : { name: a.name, matches: [], note: `StanLead has no link for ${a.name}. Say so; never guess or build a url.` };
    } }),
  t({ name: "linkedin_sync_connections", sig: "cap?", does: "Reads the user's own LinkedIn connections list into their network (up to cap, default 500; several minutes).",
    args: z.object({ cap: z.number().int().min(1).max(2000).optional() }), linkedin: true,
    run: async (ctx, a) => {
      progress(ctx, "Reading your LinkedIn connections");
      const r = await ctx.client("linkedin_sync_connections", a.cap ? { cap: a.cap } : {});
      if (!r.ok) throw new ToolError(`LinkedIn: ${r.error}`);
      return r.result;
    } }),
  ...NETWORK_TOOLS,   // D56: her LinkedIn graph (lib/chat-network.ts)
];

// ---- browse: a page her browser reads ----

const BrowseResult = z.object({ url: z.string().url(), title: z.string().max(1000).default(""), text: z.string().max(40_000).default(""), links: z.array(z.string().max(2000)).max(200).default([]) }).passthrough();

async function browse(ctx: ChatCtx, a: { url: string; goal?: string }) {
  if (/(^|\.)linkedin\.com$/i.test(host(a.url)) && !ctx.linkedin) throw new ToolError("That's a LinkedIn page, and LinkedIn is off for this user.");
  const blocked = await publicUrlBlockReason(a.url);
  if (blocked) throw new ToolError(`Not a public page: ${blocked}`);
  progress(ctx, `Reading ${host(a.url)}`);
  const r = await ctx.client("browse", { url: a.url });
  if (!r.ok) throw new ToolError(r.error);
  const page = BrowseResult.parse(r.result);
  const out: Record<string, unknown> = { url: page.url, title: page.title, excerpt: page.text.slice(0, 2_500) };
  // A page about someone she saved feeds that person's receipts and nudges (browser Scout's step, D52).
  const row = findRow(listCrmRows(ctx.ownerKey), { name: "", urls: [a.url, page.url], handles: [] });
  if (row) {
    const ing = await ingestPage(ctx.ownerKey, row.personKey, { url: page.url, title: page.title, text: page.text.slice(0, 16_000), links: page.links }, { signal: ctx.signal }).catch(() => undefined);
    if (ing) out.updated = { person: row.name, changes: ing.changes, nudges: ing.nudges.map(n => n.text) };
  }
  if (a.goal) {
    const step = await agentStep(ctx.ownerKey, {
      owner: ctx.owner, mission: "leads", task: { goal: a.goal }, history: [], step: 0,
      observation: { url: page.url, title: page.title, text: page.text.slice(0, 8_000), links: page.links.slice(0, 60).map((href, i) => ({ i, text: host(href), href })) },
    } as Parameters<typeof agentStep>[1], { signal: ctx.signal });
    const kept = step?.kept ?? [];
    for (const k of kept) card(ctx, leadCard(k));
    out.leads = kept.map(k => ({ name: k.name, role: k.title, org: k.org }));
  }
  return out;
}

// ---- Nudges and the greeting ----

export function nudgesFor(ownerKey: string, since = 0): (NudgeCard & { at: number })[] {
  return listPeople(ownerKey).flatMap(p => p.nudges.filter(n => n.at >= since).map((n, i) => ({ kind: "nudge" as const, id: `nudge:${p.personKey}:${n.at}:${i}`, name: p.name, text: n.text, url: n.url, at: n.at })))
    .sort((a, b) => b.at - a.at);
}

const WEEK_MS = 7 * 86_400_000;

/** GET /api/chat/hello: the greeting the panel shows on open, from this week's nudges (no model). */
export function hello(ownerKey: string, hour: number, name?: string, now = Date.now()): { text: string; cards: NudgeCard[]; suggestions: string[] } {
  const greet = hour < 5 ? "Hi" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const who = name?.trim().split(/\s+/)[0];
  const n = nudgesFor(ownerKey, now - WEEK_MS);
  const head = `${greet}${who ? `, ${who}` : ""}.`;
  const text = n.length ? `${head} ${n.length} change${n.length === 1 ? "" : "s"} in your network this week.` : `${head} What can I find for you?`;
  return {
    text, cards: n.slice(0, NUDGE_CARDS).map(({ at: _at, ...c }) => c),
    suggestions: n.length ? ["What changed in my network this week?", "Get me a 20-minute chat with a PM at Shopify"] : ["Find casting producers at MrBeast", "Get me a 20-minute chat with a PM at Shopify"],
  };
}

// ---- Card buttons (POST /api/chat/act): no model, one action each ----

export const ActBody = z.discriminatedUnion("act", [
  z.object({ owner: z.string().trim().min(1).max(300), act: z.literal("tap"), runId, personId: z.string().min(1).max(120), closeness }).strict(),
  z.object({ owner: z.string().trim().min(1).max(300), act: z.literal("dismiss"), runId: runId.optional(), personId: z.string().min(1).max(120).optional(), personKey: z.string().min(1).max(200).optional() }).strict(),
  z.object({ owner: z.string().trim().min(1).max(300), act: z.literal("save"), personKey: z.string().min(1).max(200).optional(),
    person: z.object({ name: z.string().trim().min(2).max(100), headline: z.string().trim().max(300).optional(), org: z.string().trim().max(120).optional(), url: httpUrl }).strict(),
    wantToMeet: z.boolean().optional(), closeness: closeness.nullable().optional() }).strict(),
  z.object({ owner: z.string().trim().min(1).max(300), act: z.literal("messages"), runId, pathId: z.string().min(1).max(120) }).strict(),
]);
export type ActBody = z.infer<typeof ActBody>;

export type ActResult = { status: number; body: { ok: true; text?: string; card?: Card } | { error: string } };

const WELL: Record<1 | 2 | 3, string> = { 3: "well", 2: "a bit", 1: "a little" };

export async function act(ownerKey: string, b: ActBody, signal: AbortSignal): Promise<ActResult> {
  const ctx = { ownerKey };
  try {
    if (b.act === "tap") {
      const h = ownRun(ctx, b.runId);
      const r = applyKnow(h, { personId: b.personId, closeness: b.closeness });
      if (!r.ok) return { status: r.status, body: { error: r.error } };
      return { status: 200, body: { ok: true, text: `Noted: you know ${h.snap.people[b.personId].name} ${WELL[b.closeness]}.` } };
    }
    if (b.act === "dismiss") {
      if (b.runId && b.personId) {
        const h = ownRun(ctx, b.runId);
        const r = applyKnow(h, { personId: b.personId, dismiss: true });
        if (!r.ok) return { status: r.status, body: { error: r.error } };
        return { status: 200, body: { ok: true, text: "Dismissed." } };
      }
      const row = b.personKey ? listCrmRows(ownerKey).find(r => r.personKey === b.personKey) : undefined;
      if (!row) return { status: 404, body: { error: "Person not found in your network" } };
      if (!row.suggested) return { status: 409, body: { error: `${row.name} is someone you saved; remove them from the People view` } };
      forgetPeople(ownerKey, row.personKey);
      return { status: 200, body: { ok: true, text: "Dismissed." } };
    }
    if (b.act === "save") {
      const r = savePerson(ownerKey, { owner: "", person: b.person, ...(b.closeness !== undefined ? { closeness: b.closeness } : {}), ...(b.wantToMeet !== undefined ? { wantToMeet: b.wantToMeet } : {}) });
      const how = b.closeness ? `someone you know ${WELL[b.closeness]}` : "someone you want to meet";
      return { status: 200, body: { ok: true, text: `Saved ${b.person.name} as ${how}.` } };
    }
    const h = ownRun(ctx, b.runId);
    return { status: 200, body: { ok: true, card: await writeFor({ signal }, h, b.pathId) } };
  } catch (err) {
    if (err instanceof ToolError) return { status: /belongs/.test(err.message) ? 403 : /No run|No path/.test(err.message) ? 404 : 502, body: { error: err.message } };
    throw err;
  }
}

