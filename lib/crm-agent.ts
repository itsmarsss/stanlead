// Smart Scout (D53): a goal-driven browser agent. The user's own Chrome shows a page; this picks the
// next action with the model and stores what the model recorded, but only findings that pass the
// same checks as everything else StanLead stores (rule 1): the quote is verbatim in the page text
// her browser sent, and the person is named in full beside it (nameNearQuote); a connection passes
// acceptEdge on both names. A lead is saved as someone she wants to meet, never as someone she
// knows (rule 2); a connection's new person is a `suggested` row until she saves them.
import { z } from "zod";
import { refusedLink } from "./agent-guard";
import { findRow } from "./crm";
import { ingestPage } from "./crm-scout";
import { addEvidence, addNudge, listCrmRows, putCrmRows, type CrmRow, type EvidenceRow } from "./db";
import { llm } from "./llm";
import { MAX_KNOWN, personKeyFor } from "./memory";
import { normName, sameOrg } from "./people";
import { scoutAgentPrompt, type AgentAction, type AgentFinding, type Mission } from "./prompts/scoutAgent";
import { search, type SearchResult } from "./search";
import { acceptEdge, nameNearQuote, pageNamesOrg, REJECT_LABEL } from "./verify";

// ---- Contract (dev/docs/04-api-and-events.md § Routes) ----

export const AGENT_TEXT_MAX = 8_000;
export const AGENT_LINKS_MAX = 60;
export const AGENT_STEPS_MAX = 10;
export const AGENT_BODY_BYTES = 64 * 1024;
/** Results a search step shows the model, and the most of each snippet it sees. */
export const AGENT_SEARCH_N = 8;
export const AGENT_SNIPPET_MAX = 700;

const httpUrl = z.string().trim().max(2000).url().refine(u => /^https?:\/\//i.test(u), "must be an http(s) URL");

export const AgentStepBody = z.object({
  owner: z.string().max(300).optional(),   // ignored (D67)
  mission: z.enum(["enrich", "leads", "connections"]),
  task: z.object({
    goal: z.string().trim().min(3).max(300).optional(),
    personKey: z.string().trim().min(1).max(200).optional(),
  }),
  // A page her browser shows (observation), or a web search StanLead runs itself (search): the
  // model's "search" action, or a task's first step. Exactly one.
  search: z.string().trim().min(2).max(200).optional(),
  observation: z.object({
    url: httpUrl,
    title: z.string().trim().max(500).default(""),
    // The extension caps at AGENT_TEXT_MAX; a little slack for its line joins.
    text: z.string().max(AGENT_TEXT_MAX + 500).default(""),
    links: z.array(z.object({ i: z.number().int().min(0).max(200), text: z.string().max(300), href: z.string().max(2000) })).max(AGENT_LINKS_MAX).default([]),
  }).optional(),
  history: z.array(z.string().trim().max(300)).max(40).default([]),
  step: z.number().int().min(0).max(AGENT_STEPS_MAX).default(0),
}).refine(b => (b.mission === "leads" ? !!b.task.goal : !!b.task.personKey), { message: "leads needs task.goal; enrich and connections need task.personKey" })
  .refine(b => !!b.search !== !!b.observation, { message: "send either observation or search" });
export type AgentStep = z.infer<typeof AgentStepBody>;

export type Kept = {
  kind: AgentFinding["kind"]; name: string; otherName?: string; org?: string; title?: string; quote: string; url: string;
  personKey: string; status: "saved" | "updated" | "already_known" | "already_saved";
};
export type Dropped = { kind: string; name: string; why: string };
export type Page = { url: string; title: string; text: string; links: { i: number; text: string; href: string }[] };
/** `page`: the results page StanLead built when the step was a search (the extension shows it and opens its links). */
export type StepReply = { action: AgentAction; kept: Kept[]; dropped: Dropped[]; page?: Page };

// ---- Verification (pure) ----

const fullName = (n: string) => normName(n).split(" ").length >= 2;
const clean = (s?: string | null) => s?.replace(/\s+/g, " ").trim() || undefined;

// "MysticArt Pictures (Beast Games, Amazon Prime/MrBeast Youtube)" is a page's wording, not an org:
// keep the name before any bracket (live, Dec 6: one lead stored twice under two such spellings).
export const shortOrg = (s?: string) => clean(s?.split(/\s*[([]/)[0]);

const ORG_STOP = new Set(["the", "and", "inc", "llc", "ltd", "co", "company", "group", "studio", "studios", "pictures", "media", "productions", "youtube", "amazon", "prime", "video"]);
const orgWords = (s?: string) => new Set((s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !ORG_STOP.has(w)));

/**
 * A lead or connection already saved under the same full name, whose org text (brackets included)
 * shares a distinctive word with this one: "Beast Games (Prime Video)" and "MysticArt Pictures
 * (Beast Games, …)" are the same Katy Wallin. Never surname-only (D35): the full name must match.
 */
export function sameNameRelatedOrg(rows: CrmRow[], name: string, rawOrg?: string): CrmRow | undefined {
  const n = normName(name);
  if (!n || n.split(" ").length < 2) return undefined;
  const mine = orgWords(rawOrg);
  return rows.find(r => normName(r.name) === n && (!r.org || !rawOrg || [...orgWords(r.org)].some(w => mine.has(w))));
}

export type Checked = { ok: AgentFinding[]; dropped: Dropped[] };

/**
 * Which of the model's findings this page proves (rule 1). Kind must fit the mission; names are
 * full names; the quote is in `text` with the person named beside it (a role or post: the saved
 * person; a lead: the lead; a connection: both, through acceptEdge). Everything else is dropped
 * with a reason the extension shows.
 */
export function checkFindings(mission: Mission, person: { name: string } | undefined, text: string, findings: AgentFinding[]): Checked {
  const ok: AgentFinding[] = [], dropped: Dropped[] = [];
  for (const f of findings) {
    const why = checkOne(mission, person, text, f);
    if (why) { dropped.push({ kind: f.kind, name: f.name, why }); continue; }
    const name = clean(f.name)!;
    ok.push({ ...f, name, quote: f.quote.trim(), ...(f.kind === "connection" ? { otherName: person!.name } : {}) });
  }
  return { ok, dropped };
}

/** Why one finding isn't proven by `text`, or null when it is. */
function checkOne(mission: Mission, person: { name: string } | undefined, text: string, f: AgentFinding): string | null {
  const want: Record<Mission, AgentFinding["kind"][]> = { enrich: ["role", "post"], leads: ["lead"], connections: ["connection"] };
  const name = clean(f.name) ?? "";
  if (!want[mission].includes(f.kind)) return `a ${f.kind} isn't part of this mission`;
  if (!fullName(name)) return "not a full name";
  if (f.kind === "role" || f.kind === "post") {
    if (!person || normName(name) !== normName(person.name)) return `not about ${person?.name ?? "this person"}`;
    const v = nameNearQuote(person.name, f.quote, text);
    return v.ok ? null : REJECT_LABEL[v.reason];
  }
  if (f.kind === "lead") {
    const v = nameNearQuote(name, f.quote, text);
    return v.ok ? null : REJECT_LABEL[v.reason];
  }
  if (!person) return "no saved person to connect to";
  const e = acceptEdge(f.quote, { name: person.name, aliases: [] }, { name, aliases: [] }, text);
  return e.ok ? null : REJECT_LABEL[e.reason];
}

// ---- Search results as a page (D53 follow-up) ----

/** Not a web address: the results page exists only in this step. Evidence uses the result's own url. */
export const searchPageUrl = (q: string) => `https://stanlead.local/search?q=${encodeURIComponent(q)}`;

/**
 * StanLead's own search results as a page the model reads like any other: one block per result
 * (number, title, url, snippet), the result urls as its links. Snippet-only results (LinkedIn) say
 * so: the model may record from the snippet, and the extension opens them only when she allowed it.
 */
export function searchPage(q: string, results: SearchResult[]): { page: Page; blocks: { url: string; text: string }[] } {
  const blocks = results.map((r, i) => ({
    url: r.url,
    text: [`[${i}] ${r.title.replace(/\s+/g, " ").trim() || r.url}`, r.url, r.snippet.replace(/\s+/g, " ").trim().slice(0, AGENT_SNIPPET_MAX) + (r.snippetOnly ? " (snippet only: this site isn't opened)" : "")].join("\n"),
  }));
  const text = [`Web search results for: ${q}`, ...(blocks.length ? blocks.map(b => b.text) : ["No results."])].join("\n\n").slice(0, AGENT_TEXT_MAX);
  const links = results.map((r, i) => ({ i, text: (r.title.replace(/\s+/g, " ").trim() || r.url).slice(0, 200), href: r.url }));
  return { page: { url: searchPageUrl(q), title: `Search: ${q}`, text, links }, blocks };
}

/** The links the model may choose from: the extension's own list minus anything refusedLink stops. */
export const allowedLinks = (links: Page["links"]) => links.filter(l => !refusedLink(l.text, l.href));

// ---- One step ----

/**
 * One agent step for the page her browser is showing: stores what the previous action's page
 * proves (when the model records), and returns the model's next action. Undefined when the task's
 * saved person isn't in this owner's CRM. A failed model call ends the task ("done").
 */
export async function agentStep(ownerKey: string, b: AgentStep, o: { signal?: AbortSignal; now?: number } = {}): Promise<StepReply | undefined> {
  const now = o.now ?? Date.now();
  const rows = listCrmRows(ownerKey);
  const row = b.task.personKey ? rows.find(r => r.personKey === b.task.personKey) : undefined;
  if (b.mission !== "leads" && !row) return undefined;
  let page: Page;
  let blocks: { url: string; text: string }[] | undefined;
  if (b.search) {
    // StanLead runs the search itself (cache, breaker, blocked domains, snippet-only LinkedIn, all
    // as in a run): a search engine's results page shows an automated tab a bot check.
    let results: SearchResult[];
    try { results = await search(b.search, AGENT_SEARCH_N, o.signal); }
    catch (err) {
      if (o.signal?.aborted) throw err;
      console.warn("[crm.agent-step] search failed:", (err as Error).message);
      return { action: { action: "done", reason: "web search isn't available right now", say: "Stopping: search failed" }, kept: [], dropped: [] };
    }
    ({ page, blocks } = searchPage(b.search, results));
    page = { ...page, links: allowedLinks(page.links) };
  } else {
    const obs = b.observation!;
    page = { ...obs, text: obs.text.slice(0, AGENT_TEXT_MAX), links: allowedLinks(obs.links) };
  }
  const shown = blocks ? { page } : {};
  const action = await llm({
    // Fast tier: one call per page, up to 40 a session, each on the critical path of a visible
    // browser; choosing a link is a small judgment, and nothing it records is stored unchecked.
    tier: "fast", tag: "scoutAgent", temperature: 0, signal: o.signal, schema: scoutAgentPrompt.schema, maxTokens: 1200,
    prompt: scoutAgentPrompt.build({
      mission: b.mission, goal: b.task.goal,
      person: row ? { name: row.name, org: row.org, headline: row.headline } : undefined,
      page, history: b.history.slice(-20), stepsLeft: Math.max(1, AGENT_STEPS_MAX - b.step),
    }),
  });
  if (!action) return { action: { action: "done", reason: "StanLead couldn't decide a next step", say: "Stopping: no answer from the model" }, kept: [], dropped: [], ...shown };
  if (action.action !== "record") return { action, kept: [], dropped: [], ...shown };
  const checked = checkFindings(b.mission, row, page.text, action.findings);
  let ok = checked.ok.map(f => ({ ...f, url: page.url }));
  if (blocks) {
    // A finding from search results is proven by one result's own block (title, url, snippet), and
    // that result's url is its evidence: never the results page, never two snippets stitched together.
    ok = [];
    for (const f of checked.ok) {
      const hit = blocks.find(x => !checkOne(b.mission, row, x.text, f));
      if (hit) ok.push({ ...f, url: hit.url });
      else checked.dropped.push({ kind: f.kind, name: f.name, why: "quote spans two search results" });
    }
  }
  const kept = await store(ownerKey, b, row, ok, { url: page.url, title: page.title, text: page.text, fromSearch: !!blocks }, { now, signal: o.signal });
  return { action, kept, dropped: checked.dropped, ...shown };
}

type ObservedPage = { url: string; title: string; text: string; fromSearch: boolean };
type Found = AgentFinding & { url: string };

async function store(ownerKey: string, b: AgentStep, row: CrmRow | undefined, found: Found[], page: ObservedPage, o: { now: number; signal?: AbortSignal }): Promise<Kept[]> {
  const out: Kept[] = [];
  const via = page.fromSearch ? "smart-search" as const : "smart" as const;
  const ev = (personKey: string, f: Found): EvidenceRow => ({ ownerKey, personKey, url: f.url, quote: f.quote, via, at: o.now });
  const enrich = found.filter(f => f.kind === "role" || f.kind === "post");
  if (row && enrich.length) {
    // A real page goes through browser Scout's per-page step too (D52): receipts, new_post /
    // job_change nudges. A results page isn't a page anyone can open, so only the receipt is kept.
    if (!page.fromSearch) await ingestPage(ownerKey, row.personKey, { url: page.url, title: page.title, text: page.text }, { signal: o.signal, now: o.now }).catch(() => undefined);
    for (const f of enrich) {
      addEvidence([ev(row.personKey, f)]);
      const org = clean(f.org), title = clean(f.title);
      // A new current org counts only when the checked quote itself names it.
      if (f.kind === "role" && org && pageNamesOrg({ text: f.quote }, org) && !(row.org && sameOrg(row.org, org))) {
        const next: CrmRow = { ...row, org, ...(title ? { headline: title.includes(org) ? title : `${title} at ${org}` } : {}) };
        putCrmRows([next], MAX_KNOWN);
        if (row.org) addNudge({ ownerKey, personKey: row.personKey, kind: "job_change", text: `${row.name} may have moved from ${row.org} to ${org}`, url: f.url, at: o.now });
        out.push({ ...keptOf(f, f.url, row.personKey), status: "updated" });
      } else {
        out.push({ ...keptOf(f, f.url, row.personKey), status: "saved" });
      }
    }
  }
  for (const f of found.filter(x => x.kind === "lead" || x.kind === "connection")) {
    const all = listCrmRows(ownerKey);
    const rawOrg = clean(f.org), org = shortOrg(rawOrg), title = clean(f.title);
    const prev = findRow(all, { name: f.name, org, urls: [], handles: [] }) ?? sameNameRelatedOrg(all, f.name, rawOrg);
    if (prev) {
      addEvidence([ev(prev.personKey, f), ...(f.kind === "connection" && row ? [ev(row.personKey, f)] : [])]);
      out.push({ ...keptOf(f, f.url, prev.personKey), status: prev.closeness ? "already_known" : "already_saved" });
      continue;
    }
    const lead = f.kind === "lead";
    const personKey = uniqueKey(all, f.name, org);
    const fresh: CrmRow = {
      ownerKey, personKey, name: f.name, source: "smart", firstSeen: o.now, lastSeen: o.now, urls: [f.url], suggested: true,
      // Never a closeness: she hasn't said she knows them (rule 2). A lead is someone she wants to meet.
      ...(lead ? { wantToMeet: true, note: `Smart Scout lead for "${b.task.goal}"` } : { note: `publicly connected to ${row!.name}` }),
      ...(org ? { org } : {}), ...(title ? { headline: title } : {}),
    };
    putCrmRows([fresh], MAX_KNOWN);
    addEvidence([ev(personKey, f), ...(!lead && row ? [ev(row.personKey, f)] : [])]);
    out.push({ ...keptOf(f, f.url, personKey), status: "saved" });
  }
  return out;
}

const keptOf = (f: AgentFinding, url: string, personKey: string): Omit<Kept, "status"> => ({
  kind: f.kind, name: f.name, quote: f.quote, url, personKey,
  ...(clean(f.otherName) ? { otherName: clean(f.otherName) } : {}), ...(clean(f.org) ? { org: clean(f.org) } : {}), ...(clean(f.title) ? { title: clean(f.title) } : {}),
});

function uniqueKey(rows: CrmRow[], name: string, org?: string): string {
  const base = personKeyFor({ name, org }) || "person";
  let k = base;
  for (let n = 2; rows.some(r => r.personKey === k); n++) k = `${base}#${n}`;
  return k;
}
