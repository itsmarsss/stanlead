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
import { acceptEdge, nameNearQuote, pageNamesOrg, REJECT_LABEL } from "./verify";

// ---- Contract (dev/docs/04-api-and-events.md § Routes) ----

export const AGENT_TEXT_MAX = 8_000;
export const AGENT_LINKS_MAX = 60;
export const AGENT_STEPS_MAX = 10;
export const AGENT_BODY_BYTES = 64 * 1024;

const httpUrl = z.string().trim().max(2000).url().refine(u => /^https?:\/\//i.test(u), "must be an http(s) URL");

export const AgentStepBody = z.object({
  owner: z.string().trim().min(1).max(300),
  mission: z.enum(["enrich", "leads", "connections"]),
  task: z.object({
    goal: z.string().trim().min(3).max(300).optional(),
    personKey: z.string().trim().min(1).max(200).optional(),
  }),
  observation: z.object({
    url: httpUrl,
    title: z.string().trim().max(500).default(""),
    // The extension caps at AGENT_TEXT_MAX; a little slack for its line joins.
    text: z.string().max(AGENT_TEXT_MAX + 500).default(""),
    links: z.array(z.object({ i: z.number().int().min(0).max(200), text: z.string().max(300), href: z.string().max(2000) })).max(AGENT_LINKS_MAX).default([]),
  }),
  history: z.array(z.string().trim().max(300)).max(40).default([]),
  step: z.number().int().min(0).max(AGENT_STEPS_MAX).default(0),
}).refine(b => (b.mission === "leads" ? !!b.task.goal : !!b.task.personKey), { message: "leads needs task.goal; enrich and connections need task.personKey" });
export type AgentStep = z.infer<typeof AgentStepBody>;

export type Kept = {
  kind: AgentFinding["kind"]; name: string; otherName?: string; org?: string; title?: string; quote: string; url: string;
  personKey: string; status: "saved" | "updated" | "already_known" | "already_saved";
};
export type Dropped = { kind: string; name: string; why: string };
export type StepReply = { action: AgentAction; kept: Kept[]; dropped: Dropped[] };

// ---- Verification (pure) ----

const fullName = (n: string) => normName(n).split(" ").length >= 2;
const clean = (s?: string | null) => s?.replace(/\s+/g, " ").trim() || undefined;

export type Checked = { ok: AgentFinding[]; dropped: Dropped[] };

/**
 * Which of the model's findings this page proves (rule 1). Kind must fit the mission; names are
 * full names; the quote is in `text` with the person named beside it (a role or post: the saved
 * person; a lead: the lead; a connection: both, through acceptEdge). Everything else is dropped
 * with a reason the extension shows.
 */
export function checkFindings(mission: Mission, person: { name: string } | undefined, text: string, findings: AgentFinding[]): Checked {
  const want: Record<Mission, AgentFinding["kind"][]> = { enrich: ["role", "post"], leads: ["lead"], connections: ["connection"] };
  const ok: AgentFinding[] = [], dropped: Dropped[] = [];
  const drop = (f: AgentFinding, why: string) => dropped.push({ kind: f.kind, name: f.name, why });
  for (const f of findings) {
    const name = clean(f.name) ?? "";
    if (!want[mission].includes(f.kind)) { drop(f, `a ${f.kind} isn't part of this mission`); continue; }
    if (!fullName(name)) { drop(f, "not a full name"); continue; }
    if (f.kind === "role" || f.kind === "post") {
      if (!person || normName(name) !== normName(person.name)) { drop(f, `not about ${person?.name ?? "this person"}`); continue; }
      const v = nameNearQuote(person.name, f.quote, text);
      if (!v.ok) { drop(f, REJECT_LABEL[v.reason]); continue; }
    } else if (f.kind === "lead") {
      const v = nameNearQuote(name, f.quote, text);
      if (!v.ok) { drop(f, REJECT_LABEL[v.reason]); continue; }
    } else {
      if (!person) { drop(f, "no saved person to connect to"); continue; }
      const e = acceptEdge(f.quote, { name: person.name, aliases: [] }, { name, aliases: [] }, text);
      if (!e.ok) { drop(f, REJECT_LABEL[e.reason]); continue; }
    }
    ok.push({ ...f, name, quote: f.quote.trim(), ...(f.kind === "connection" ? { otherName: person!.name } : {}) });
  }
  return { ok, dropped };
}

/** The links the model may choose from: the extension's own list minus anything refusedLink stops. */
export const allowedLinks = (links: AgentStep["observation"]["links"]) => links.filter(l => !refusedLink(l.text, l.href));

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
  const page = { ...b.observation, text: b.observation.text.slice(0, AGENT_TEXT_MAX), links: allowedLinks(b.observation.links) };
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
  if (!action) return { action: { action: "done", reason: "StanLead couldn't decide a next step", say: "Stopping: no answer from the model" }, kept: [], dropped: [] };
  if (action.action !== "record") return { action, kept: [], dropped: [] };
  const checked = checkFindings(b.mission, row, page.text, action.findings);
  const kept = await store(ownerKey, b, row, checked.ok, { url: page.url, title: page.title, text: page.text }, { now, signal: o.signal });
  return { action, kept, dropped: checked.dropped };
}

type ObservedPage = { url: string; title: string; text: string };

async function store(ownerKey: string, b: AgentStep, row: CrmRow | undefined, found: AgentFinding[], page: ObservedPage, o: { now: number; signal?: AbortSignal }): Promise<Kept[]> {
  const out: Kept[] = [];
  const ev = (personKey: string, quote: string): EvidenceRow => ({ ownerKey, personKey, url: page.url, quote, via: "smart", at: o.now });
  const enrich = found.filter(f => f.kind === "role" || f.kind === "post");
  if (row && enrich.length) {
    // The page goes through browser Scout's per-page step too (D52): receipts, new_post / job_change nudges.
    await ingestPage(ownerKey, row.personKey, { url: page.url, title: page.title, text: page.text }, { signal: o.signal, now: o.now }).catch(() => undefined);
    for (const f of enrich) {
      addEvidence([ev(row.personKey, f.quote)]);
      const org = clean(f.org), title = clean(f.title);
      // A new current org counts only when the checked quote itself names it.
      if (f.kind === "role" && org && pageNamesOrg({ text: f.quote }, org) && !(row.org && sameOrg(row.org, org))) {
        const next: CrmRow = { ...row, org, ...(title ? { headline: title.includes(org) ? title : `${title} at ${org}` } : {}) };
        putCrmRows([next], MAX_KNOWN);
        if (row.org) addNudge({ ownerKey, personKey: row.personKey, kind: "job_change", text: `${row.name} may have moved from ${row.org} to ${org}`, url: page.url, at: o.now });
        out.push({ ...keptOf(f, page.url, row.personKey), status: "updated" });
      } else {
        out.push({ ...keptOf(f, page.url, row.personKey), status: "saved" });
      }
    }
  }
  for (const f of found.filter(x => x.kind === "lead" || x.kind === "connection")) {
    const all = listCrmRows(ownerKey);
    const org = clean(f.org), title = clean(f.title);
    const prev = findRow(all, { name: f.name, org, urls: [], handles: [] });
    if (prev) {
      addEvidence([ev(prev.personKey, f.quote), ...(f.kind === "connection" && row ? [ev(row.personKey, f.quote)] : [])]);
      out.push({ ...keptOf(f, page.url, prev.personKey), status: prev.closeness ? "already_known" : "already_saved" });
      continue;
    }
    const lead = f.kind === "lead";
    const personKey = uniqueKey(all, f.name, org);
    const fresh: CrmRow = {
      ownerKey, personKey, name: f.name, source: "smart", firstSeen: o.now, lastSeen: o.now, urls: [page.url], suggested: true,
      // Never a closeness: she hasn't said she knows them (rule 2). A lead is someone she wants to meet.
      ...(lead ? { wantToMeet: true, note: `Smart Scout lead for "${b.task.goal}"` } : { note: `publicly connected to ${row!.name}` }),
      ...(org ? { org } : {}), ...(title ? { headline: title } : {}),
    };
    putCrmRows([fresh], MAX_KNOWN);
    addEvidence([ev(personKey, f.quote), ...(!lead && row ? [ev(row.personKey, f.quote)] : [])]);
    out.push({ ...keptOf(f, page.url, personKey), status: "saved" });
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
