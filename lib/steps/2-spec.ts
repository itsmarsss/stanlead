// Step 2 · Target spec (dev/docs/05-pipeline.md § Step 2, #12). One strong-model call that
// picks reachable decision-makers, cleaned up in code. If it fails: the fast model, then a
// template built from the goal. A fatal error (bad key, no credits) still ends the run.
import { savedTargets } from "../crm";
import { anySignal, timeoutSignal } from "../http";
import { llm } from "../llm";
import { specPrompt, type SpecInput, type SpecOut } from "../prompts/spec";
import type { Goal, Offer, RunSnapshot, TargetSpec } from "../types";
import { normName } from "../people";
import { soft } from "./shared";
import { DEFAULT_TIES, MAX_TIES } from "./ties";
import type { Step, StepCtx } from "./types";

const MAX_QUERIES = 10;
const MAX_LINKEDIN = 2;
const MIN_ORG_QUERIES = 3;
const MAX_PREFER = 3;

export const spec: Step = {
  id: "spec",
  label: "Working out who can say yes",
  timeoutMs: 12_000,
  run,
};

// The strong call stops this long into the step, so the fast retry still has time to answer
// (live spec calls take 6-8 s; without a cap a slow strong call used the whole 12 s).
export const STRONG_MS = 8_500;

async function run(ctx: StepCtx) {
  const { aboutA, goal, offers, audience } = inputs(ctx.snap);
  const ask = (tier: "strong" | "fast", signal: AbortSignal) => soft(() => llm({
    tier, tag: "spec", signal,
    system: specPrompt.system, prompt: specPrompt.build({ aboutA, goal, offers, audience }), schema: specPrompt.schema,
  }, ctx.run), null);
  // Anything but a fatal error ends in a spec (the template at worst): step 3 and the UI need one.
  const out = (await ask("strong", anySignal(ctx.signal, timeoutSignal(STRONG_MS)))) ?? (await ask("fast", ctx.signal));
  if (!out) ctx.progress("The planner didn't answer, using a spec built from your goal");
  const s = out ? cleanSpec(out, { audience, offers, goal, locations: ctx.snap.normalized?.locations }) : templateSpec(goal);
  ctx.snap.spec = withSavedTargets(s, soft0(() => savedTargets(ctx.snap.ownerKey, [goal.intent, goal.domain, ...goal.constraints, ...s.roles, ...s.exampleOrgs, ...s.orgTypes])));
  ctx.run.emit({ type: "spec.ready", spec: ctx.snap.spec });
}

export function inputs(snap: RunSnapshot): SpecInput {
  return {
    aboutA: snap.normalized?.aboutA ?? snap.profile.about ?? "",
    goal: snap.normalized?.goal ?? { intent: snap.goal, domain: "", constraints: [] },
    offers: snap.normalized?.offers, audience: snap.normalized?.audience,   // A's Stan Store (D43)
  };
}

const qkey = (q: string) => q.trim().replace(/\s+/g, " ").toLowerCase();
const isLinkedIn = (q: string) => /site:(https?:\/\/)?(www\.)?linkedin\.com/i.test(q);

/** What A sells and for whom (D44), so code can tell A's own audience from a real must-have. */
export type OwnAudience = { audience?: string; offers?: Pick<Offer, "title">[]; goal?: Goal; locations?: string[] };

/**
 * Code clean-up of the model's spec: duplicate queries removed, at most 2 site:linkedin.com
 * queries, at least 3 queries naming an org from exampleOrgs (added from the roles if needed),
 * and at most 10 queries, dropping queries that name no org first. A must-have about A's own
 * audience moves to `prefer` (splitAudience).
 */
export function cleanSpec(s: SpecOut, own: OwnAudience = {}): TargetSpec {
  const exampleOrgs = uniq(s.exampleOrgs.flatMap(o => { const c = cleanOrg(o); return c ? [c] : []; }));
  const roles = uniq(s.roles);
  const namesOrg = (q: string) => exampleOrgs.some(o => q.toLowerCase().includes(o.toLowerCase()));

  const seen = new Set<string>();
  let linkedin = 0;
  const queries: string[] = [];
  for (const raw of s.queries) {
    const q = cleanQuoted(raw.trim().replace(/\s+/g, " "));
    if (!q || seen.has(qkey(q))) continue;
    if (isLinkedIn(q) && ++linkedin > MAX_LINKEDIN) continue;
    seen.add(qkey(q));
    queries.push(q);
  }

  const unnamed = exampleOrgs.filter(o => !queries.some(q => q.toLowerCase().includes(o.toLowerCase())));
  for (const org of unnamed) {
    if (queries.filter(namesOrg).length >= MIN_ORG_QUERIES) break;
    const q = `"${org}" ${roles[0] ?? "partnerships"}`;
    if (!seen.has(qkey(q))) { seen.add(qkey(q)); queries.push(q); }
  }

  while (queries.length > MAX_QUERIES) {
    let drop = -1;
    for (let i = queries.length - 1; i >= 0; i--) if (!namesOrg(queries[i])) { drop = i; break; }
    queries.splice(drop >= 0 ? drop : queries.length - 1, 1);
  }

  const { mustHave, prefer } = splitAudience(uniq(s.mustHave), uniq(s.prefer ?? []), audienceTerms(own));
  return {
    namedTargets: s.namedTargets
      .filter(t => t.name.trim())
      .map(t => { const org = t.org ? cleanOrg(t.org) : null; return { name: t.name.trim(), ...(org ? { org } : {}), why: t.why }; }),
    roles, orgTypes: uniq(s.orgTypes), exampleOrgs, queries,
    mustHave, why: s.why, ties: cleanTies(s.ties), ...(prefer.length ? { prefer } : {}),
  };
}

// ---- A's audience is a preference, never a must-have (D44 follow-up 2). Live, Erin (a coach for
// "Founders ready to step into more visibility…") got mustHave "customers include women founders
// and entrepreneurs", and fit capped nearly every skincare candidate at 0.3. The prompt says so;
// this is the deterministic safety net.

// Words that say nothing about who the audience is.
const FILLER = new Set(("about also and are based but buy buyers can for from have help helps into just less like looking " +
  "love more need next only other over people ready seeking self step than that their them they this those under want " +
  "what when who with your yours level").split(" "));

const words = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)
  .map(w => (w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w))
  .filter(w => w.length >= 4 && !FILLER.has(w));

/**
 * The words that mark A's own audience: from `normalized.audience` and the offer titles, minus
 * every word of the goal and of A's locations (the goal's "skincare" or a "Toronto" constraint is
 * the goal's, even when the audience shares it).
 */
export function audienceTerms(own: OwnAudience): Set<string> {
  const goal = own.goal ? [own.goal.intent, own.goal.domain, ...own.goal.constraints] : [];
  const not = new Set([...goal, ...(own.locations ?? [])].flatMap(words));
  return new Set([own.audience ?? "", ...(own.offers ?? []).map(o => o.title)].flatMap(words).filter(w => !not.has(w)));
}

/** Moves every must-have that shares a word with A's audience terms into prefer (moved first, at most 3). */
export function splitAudience(mustHave: string[], prefer: string[], terms: Set<string>): { mustHave: string[]; prefer: string[] } {
  const own = (m: string) => words(m).some(w => terms.has(w));
  const moved = mustHave.filter(own);
  return { mustHave: mustHave.filter(m => !own(m)), prefer: uniq([...moved, ...prefer]).slice(0, MAX_PREFER) };
}

/**
 * An org name as the model wrote it, made fit for a quoted search query. Live, the model wrote
 * "Cleveroad (not Canadian, skip)", "Fuze (Toronto)" and "Rangle.io (Toronto)", and they went
 * verbatim into queries. A trailing note in brackets is removed; an org the note rules out
 * ("skip", "not ...") is dropped (null).
 */
export function cleanOrg(raw: string): string | null {
  let org = raw.replace(/\s+/g, " ").trim();
  for (let m; (m = /\s*[([]([^()[\]]*)[)\]]\s*$/.exec(org)); org = org.slice(0, m.index).trim()) {
    if (/\b(skip|not)\b/i.test(m[1])) return null;
  }
  return org || null;
}

// The same notes inside a query's quoted phrases: '"Fuze (Toronto)" team' → '"Fuze" team'; a query for a skipped org is dropped ("").
function cleanQuoted(q: string): string {
  let skip = false;
  const out = q.replace(/"([^"]+)"/g, (_, x: string) => { const c = cleanOrg(x); if (!c) skip = true; return `"${c ?? ""}"`; });
  return skip ? "" : out;
}

// The CRM is a hint: a database error must never cost the run its spec.
const soft0 = <T>(f: () => T[]): T[] => { try { return f(); } catch { return []; } };

/**
 * Saved "want to meet" people that fit the goal (lib/crm.ts savedTargets, at most 2) join the
 * named targets, after the model's, so step 3 searches them by name (D51). A name already there is skipped.
 */
export function withSavedTargets(spec: TargetSpec, saved: TargetSpec["namedTargets"]): TargetSpec {
  const have = new Set(spec.namedTargets.map(t => normName(t.name)));
  const add = saved.filter(t => !have.has(normName(t.name)));
  return add.length ? { ...spec, namedTargets: [...spec.namedTargets, ...add] } : spec;
}

/** The last resort when both model calls fail (05 § Step 2). */
export function templateSpec(goal: Goal): TargetSpec {
  const domain = goal.domain.trim() || goal.intent.trim();
  return {
    namedTargets: [],
    roles: ["partnerships manager", `head of ${domain}`],
    orgTypes: [], exampleOrgs: [],
    queries: [`${goal.intent} partnerships manager`, `${goal.intent} team`],
    mustHave: [], why: "Built from your goal because the planner didn't answer.",
  };
}

function uniq(xs: string[]): string[] {
  const seen = new Set<string>();
  return xs.map(x => x.trim()).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
}

/**
 * The spec's tie phrases: trimmed, de-duplicated, at most 2 (the wave has two tie queries; a
 * third query would only split the same 7 wave pages) of at most 80 characters; the generic
 * default when none are usable.
 */
export function cleanTies(ties: string[] | null | undefined): string[] {
  const out = [...new Set((ties ?? []).map(t => t.replace(/\s+/g, " ").trim()).filter(t => t && t.length <= 80))].slice(0, MAX_TIES);
  return out.length ? out : [...DEFAULT_TIES];
}
