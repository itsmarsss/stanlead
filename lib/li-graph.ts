// Her LinkedIn connection graph (D56): StanLead's search net. Her own LinkedIn, read in her own
// browser (D54), keeps three rings per owner: 1st degree (her connections, from the connections
// sync), 2nd degree around what matters (people search with LinkedIn's 2nd-degree filter for an
// org, a school or a name; each card's "X, Y & N other mutual connections" line says which of her
// connections know them: a `shared` link), and 3rd degree on demand. The extension runs the reads
// (jobs queued here, claimed by the extension); this module stores what it sent, answers lookups,
// and turns a run's 2nd-degree target into bridges the moment it is found. Everything is
// owner-scoped and her own data (D29): labelled "your LinkedIn", never counted as verified.
// The server never requests linkedin.com (rule 6).
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { applyLinkedInMutuals, linkedInEdge, type BoostEvent } from "./boosters";
import { canonicalOwner, claimLiJobs, getLiJob, insertLiJob, liCounts, listLiJobs, requeueStaleLiJobs, saveSnapshot, updateLiJob, type LiJobRow, type LiJobState } from "./db";
import { exactCounts } from "./graph";
import { graphMatch, hasGraph, LINKEDIN_IN } from "./li-store";
import { adoptPhoto, liPhotoField } from "./li-photo";
import { noteHash } from "./notes";
import { registry, type RunHandle } from "./registry";
import { applyKnow, rerankIfRanked, tapsOpen } from "./runner";

// ---- Limits ----

export const INGEST_PEOPLE_MAX = 200;
export const INGEST_LINKS_MAX = 1_000;
export const INGEST_BODY_BYTES = 256 * 1024;
export const DEFAULT_INDEX_PAGES = 5;
export const MAX_INDEX_PAGES = 10;
/** Jobs waiting per owner, and jobs created per owner per day. */
export const MAX_PENDING_JOBS = 20;
export const MAX_JOBS_PER_DAY = 40;
/** The same keyword at the same degree isn't indexed again within a week. */
export const INDEX_FRESH_MS = 7 * 86_400_000;
/** A sync isn't queued again within an hour of the last one. */
export const SYNC_FRESH_MS = 60 * 60_000;
/** A claimed job with no progress for this long goes back to pending (the browser closed mid-job). */
export const STALE_JOB_MS = 30 * 60_000;
/** After a run: its first targets' orgs and names are indexed. */
export const RUN_INDEX_TARGETS = 3;
export const RUN_INDEX_JOBS = 6;

export const GRAPH_NOTE = "Your LinkedIn connection";
export const graphQuote = (b: string, d: string) => `LinkedIn shows ${b} as a connection of ${d}`;
export const connectedQuote = (d: string) => `You're connected to ${d} on LinkedIn`;

// ---- Bodies ----

const profile = z.string().trim().max(2000).url().refine(u => LINKEDIN_IN.test(u), "must be a linkedin.com/in/ profile url");
const owner = z.string().max(300).optional();   // ignored (D67): the session is the owner
const degree = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const LiIngestBody = z.object({
  owner,
  people: z.array(z.object({
    url: profile, name: z.string().trim().min(2).max(100), headline: z.string().trim().max(300).optional(),
    org: z.string().trim().max(120).optional(), location: z.string().trim().max(120).optional(), degree,
    photo: liPhotoField,   // D62: their LinkedIn photo url, as her browser read it
  }).strict()).max(INGEST_PEOPLE_MAX),
  links: z.array(z.object({
    a: profile,
    b: profile.optional(), bName: z.string().trim().min(3).max(100).optional(),
    via: z.enum(["shared", "connection"]),
  }).strict().refine(l => !!l.b || !!l.bName, "a link needs b or bName")).max(INGEST_LINKS_MAX).default([]),
  jobId: z.string().trim().max(40).optional(),
}).strict();
export type LiIngest = z.infer<typeof LiIngestBody>;

const keyword = z.string().trim().min(2).max(100);
export const LiJobCreate = z.object({
  owner,
  kind: z.enum(["sync_connections", "index"]),
  keyword: keyword.optional(),
  degree: z.union([z.literal(2), z.literal(3)]).optional(),
  target: z.string().trim().min(3).max(100).optional(),
  maxPages: z.number().int().min(1).max(MAX_INDEX_PAGES).optional(),
  source: z.enum(["web", "chat", "onboarding", "run", "extension"]).default("web"),
}).strict().refine(j => j.kind !== "index" || !!j.keyword, "an index job needs a keyword");
export const LiJobUpdate = z.object({
  owner,
  id: z.string().trim().min(1).max(40),
  state: z.enum(["pending", "running", "done", "failed"]),   // pending: the extension gives back a job it didn't start
  pages: z.number().int().min(0).max(1000).optional(),
  found: z.number().int().min(0).max(100_000).optional(),
  note: z.string().trim().max(300).optional(),
}).strict();
export type LiJobCreate = z.infer<typeof LiJobCreate>;

// ---- A run's targets in her graph (D56 § 7a) ----

export type GraphApplied = { dId: string; degree?: 1 | 2 | 3; bridges: number; tapped: number };

// The run's owner as her graph is keyed: a run started under a link she later linked (D57) reads the canonical graph.
const runOwner = (h: RunHandle): string | undefined => (h.snap.ownerKey ? canonicalOwner(h.snap.ownerKey) : undefined);

/**
 * Applies her graph to one target: a 1st-degree target is tapped as hers (closeness 1, "Your
 * LinkedIn connection", a labelled A–D edge: a direct, known path); a 2nd-degree target's bridges
 * go through the mutuals booster (applyLinkedInMutuals: B–D edge "LinkedIn shows B as a connection
 * of D", A–B receipt, a closeness-1 tap; rule 2: B is her own connection). Emits the events,
 * refreshes the stats (her own data: edgesVerified unchanged). Idempotent.
 */
export function applyGraph(h: RunHandle, dId: string): GraphApplied {
  const owner = runOwner(h);
  const d = h.snap.people[dId];
  const none = { dId, bridges: 0, tapped: 0 };
  if (!owner || !d || !tapsOpen(h) || !h.snap.targets.some(t => t.person.id === dId)) return none;
  const m = graphMatch(owner, d);
  if (!m) return none;
  if (m.degree === 1) {
    const photo = adoptPhoto(h.snap, dId, m.photoUrl);   // D62: sent with the suggestion below
    if (h.snap.knows[dId] || h.snap.dismissed.includes(dId)) { if (photo) saveSnapshot(h.snap); return { ...none, degree: 1 }; }
    h.snap.parsedNotes[dId] = { closenessAdjust: 0, sharedContext: GRAPH_NOTE, lastContact: "unknown", willingToAsk: true, hash: noteHash(GRAPH_NOTE) };
    const tap = applyKnow(h, { personId: dId, closeness: 1, voiceNote: GRAPH_NOTE });
    if (!tap.ok) { delete h.snap.parsedNotes[dId]; return { ...none, degree: 1 }; }
    const edge = linkedInEdge(h, "a", dId, m.url, connectedQuote(d.name));
    h.snap.aLinked[dId] ??= edge.id;
    const list = (h.snap.suggested[dId] ??= []);
    if (!list.some(s => s.dId === dId)) list.push({ dId, edgeId: edge.id });
    h.emit({ type: "person.suggested", personId: dId, dId, edgeId: edge.id, edge, ...(photo ? { person: structuredClone(d) } : {}) });
    h.emit({ type: "step.progress", step: "orbit", message: `Your LinkedIn: you're connected to ${d.name}` });
    saveSnapshot(h.snap);
    return { dId, degree: 1, bridges: 0, tapped: 1 };
  }
  // D62: a 2nd/3rd-degree target's photo is kept on the run (sent with path.ranked and on reload).
  if (adoptPhoto(h.snap, dId, m.photoUrl)) saveSnapshot(h.snap);
  if (m.degree !== 2 || !m.bridges.length) return { ...none, degree: m.degree };
  const r = applyLinkedInMutuals(h, dId, m.bridges.map(b => ({ name: b.name, url: b.url ?? "", ...(b.headline ? { headline: b.headline } : {}), ...(b.photoUrl ? { photo: b.photoUrl } : {}) })), m.url, {
    bd: graphQuote, ab: (b, t) => `${b} is your LinkedIn connection (LinkedIn shows them as a connection of ${t})`, note: GRAPH_NOTE,
  });
  for (const e of r.events as BoostEvent[]) h.emit(e);
  if (r.people.length) {
    const names = r.people.map(pid => h.snap.people[pid]?.name).filter(Boolean);
    h.emit({ type: "step.progress", step: "orbit", message: `Your LinkedIn: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""} ${names.length === 1 ? "knows" : "know"} ${d.name}` });
  }
  Object.assign(h.snap.stats, exactCounts(h.snap));
  h.emit({ type: "stats", stats: { ...h.snap.stats } });
  saveSnapshot(h.snap);
  return { dId, degree: 2, bridges: r.people.length, tapped: r.tapped };
}

/**
 * The runner's hook (called where network memory is wired, before phase 1): each target is looked
 * up in her graph the moment it is found; when research ends, the run's targets' orgs and names are
 * queued for indexing (the extension reads them in her browser). Nothing happens without a graph.
 */
export function watchGraph(h: RunHandle): void {
  if (!hasGraph(runOwner(h))) return;
  const un = h.subscribe(h.lastSeq, e => {
    if (e.type === "research.done") { un(); queueMicrotask(() => { try { queueAfterRun(h); } catch (err) { console.error("[li-graph] queue:", (err as Error).message); } }); return; }
    if (e.type === "error" && !e.recoverable) { un(); return; }
    if (e.type !== "target.found") return;
    const dId = e.target.person.id;
    queueMicrotask(() => { try { applyGraph(h, dId); } catch (err) { console.error("[li-graph] apply:", (err as Error).message); } });
  });
}

/** After a run: index each target's org (2nd degree) and each target not yet 1st/2nd by name (then 3rd). */
export function queueAfterRun(h: RunHandle, now = Date.now()): LiJobRow[] {
  const owner = runOwner(h);
  if (!owner || !hasGraph(owner)) return [];
  const out: LiJobRow[] = [];
  const targets = h.snap.targets.slice(0, RUN_INDEX_TARGETS).map(t => t.person);
  const orgs = [...new Map(targets.filter(p => p.org).map(p => [p.org!.toLowerCase(), p.org!])).values()];
  const tryQueue = (j: Omit<LiJobCreate, "owner">) => {
    if (out.length >= RUN_INDEX_JOBS) return;
    const r = queueJob(owner, j, now);
    if ("job" in r && r.queued) out.push(r.job);
  };
  for (const org of orgs) tryQueue({ kind: "index", keyword: org, degree: 2, source: "run" });
  for (const p of targets) {
    const m = graphMatch(owner, p);
    if (m && m.degree <= 2) continue;
    tryQueue({ kind: "index", keyword: [p.name, p.org].filter(Boolean).join(" "), degree: 2, target: p.name, source: "run" });
  }
  return out;
}

/** After an ingest: her live runs' targets get whatever the new rows say (taps → re-rank a ranked run). */
export function refreshRuns(ownerKey: string): GraphApplied[] {
  const out: GraphApplied[] = [];
  const runs = [...registry.values()].filter(h => runOwner(h) === ownerKey).sort((a, b) => b.snap.createdAt - a.snap.createdAt).slice(0, 3);
  for (const h of runs) {
    let tapped = 0;
    for (const t of h.snap.targets) {
      const r = applyGraph(h, t.person.id);
      if (r.degree) out.push(r);
      tapped += r.tapped;
    }
    if (tapped) void rerankIfRanked(h);
  }
  return out;
}

// ---- Jobs ----

export type QueueResult = { queued: true; job: LiJobRow } | { queued: false; job: LiJobRow; why: string } | { queued: false; why: string };
const ACTIVE: LiJobState[] = ["pending", "claimed", "running"];
const sameJob = (a: Pick<LiJobRow, "kind" | "keyword" | "degree" | "target">, b: typeof a) =>
  a.kind === b.kind && (a.keyword ?? "").toLowerCase() === (b.keyword ?? "").toLowerCase() && (a.degree ?? 2) === (b.degree ?? 2) && (a.target ?? "") === (b.target ?? "");

/**
 * Queues a job for her extension: the same job already waiting (or done recently: a week for an
 * index, an hour for a sync) isn't queued twice; at most MAX_PENDING_JOBS waiting and
 * MAX_JOBS_PER_DAY created a day.
 */
export function queueJob(ownerKey: string, j: Omit<LiJobCreate, "owner">, now = Date.now()): QueueResult {
  const want = { kind: j.kind, keyword: j.kind === "index" ? j.keyword?.trim() : undefined, degree: j.kind === "index" ? (j.degree ?? 2) as 2 | 3 : undefined, target: j.target?.trim() };
  const recent = listLiJobs(ownerKey, { since: now - INDEX_FRESH_MS, limit: 1000 });
  const fresh = want.kind === "index" ? INDEX_FRESH_MS : SYNC_FRESH_MS;
  const dup = recent.find(r => sameJob(r, want) && (ACTIVE.includes(r.state) || (r.state === "done" && now - r.updatedAt < fresh)));
  if (dup) return { queued: false, job: dup, why: ACTIVE.includes(dup.state) ? "already queued" : "indexed recently" };
  if (recent.filter(r => ACTIVE.includes(r.state)).length >= MAX_PENDING_JOBS) return { queued: false, why: `${MAX_PENDING_JOBS} jobs are already waiting` };
  if (recent.filter(r => r.createdAt > now - 86_400_000).length >= MAX_JOBS_PER_DAY) return { queued: false, why: `the ${MAX_JOBS_PER_DAY}-a-day cap is reached` };
  const job: LiJobRow = {
    ownerKey, id: `lij_${randomBytes(6).toString("hex")}`, kind: want.kind, source: j.source ?? "web", state: "pending",
    pages: 0, maxPages: want.kind === "index" ? Math.min(MAX_INDEX_PAGES, j.maxPages ?? DEFAULT_INDEX_PAGES) : 0, found: 0, createdAt: now, updatedAt: now,
    ...(want.keyword ? { keyword: want.keyword } : {}), ...(want.degree ? { degree: want.degree } : {}), ...(want.target ? { target: want.target } : {}),
  };
  insertLiJob(job);
  return { queued: true, job };
}

/** The extension claims up to `n` waiting jobs (stale claims go back to waiting first). */
export function claimJobs(ownerKey: string, n: number, now = Date.now()): JobView[] {
  requeueStaleLiJobs(ownerKey, now - STALE_JOB_MS, now);
  return claimLiJobs(ownerKey, Math.max(1, Math.min(5, n)), now).map(view);
}

export function reportJob(ownerKey: string, u: Omit<z.infer<typeof LiJobUpdate>, "owner">, now = Date.now()): LiJobRow | undefined {
  if (!updateLiJob(ownerKey, u.id, { state: u.state, pages: u.pages, found: u.found, note: u.note }, now)) return undefined;
  return getLiJob(ownerKey, u.id);
}

export type JobView = Pick<LiJobRow, "id" | "kind" | "state" | "pages" | "maxPages" | "found" | "source" | "createdAt" | "updatedAt"> & { keyword?: string; degree?: 2 | 3; target?: string; note?: string; label: string };

/** "Indexing your network around Shopify: 3 of 5 pages", "Reading your connections: 120 so far". */
export function jobLabel(j: Pick<LiJobRow, "kind" | "state" | "keyword" | "degree" | "pages" | "maxPages" | "found">): string {
  if (j.kind === "sync_connections") {
    return j.state === "done" ? `Read your LinkedIn connections: ${j.found}` : j.state === "failed" ? "Reading your connections stopped"
      : j.state === "running" ? `Reading your LinkedIn connections: ${j.found} so far` : "Waiting to read your LinkedIn connections";
  }
  const around = `your network around ${j.keyword}${j.degree === 3 ? " (3rd degree)" : ""}`;
  return j.state === "done" ? `Indexed ${around}: ${j.found} people` : j.state === "failed" ? `Indexing ${around} stopped`
    : j.state === "running" ? `Indexing ${around}: ${j.pages} of ${j.maxPages} pages` : `Waiting to index ${around}`;
}

const view = (j: LiJobRow): JobView => {
  const { ownerKey: _o, ...rest } = j;
  return { ...rest, label: jobLabel(j) };
};

/** GET /api/li/status: counts by degree, last sync, the jobs waiting or running and the last few finished. */
export function status(ownerKey: string, now = Date.now()) {
  const c = liCounts(ownerKey);
  const jobs = listLiJobs(ownerKey, { since: now - 3 * 86_400_000, limit: 500 });
  const active = jobs.filter(j => ACTIVE.includes(j.state));
  const finished = jobs.filter(j => !ACTIVE.includes(j.state)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  return {
    people: c.byDegree, links: c.links, ...(c.lastSync ? { lastSync: c.lastSync } : {}), ...(c.lastIndex ? { lastIndex: c.lastIndex } : {}),
    queued: active.filter(j => j.state === "pending").length, running: active.filter(j => j.state !== "pending").length,
    jobs: active.map(view), recent: finished.map(view),
  };
}

export const listJobs = (ownerKey: string, now = Date.now()) => listLiJobs(ownerKey, { since: now - 3 * 86_400_000, limit: 200 }).map(view);

