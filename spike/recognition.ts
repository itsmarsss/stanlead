// Spike #2: recognition yield. Throwaway, standalone (no imports from lib/).
// Usage: npx tsx spike/recognition.ts [--goal N] [--dry-run]
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const SPIKE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SPIKE, "..");
const CACHE_DIR = join(SPIKE, ".cache");

// ---------- args and env ----------

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run") || argv.includes("--offline");
const goalArg = argv.indexOf("--goal") >= 0 ? Number(argv[argv.indexOf("--goal") + 1]) : undefined;

function loadEnv() {
  const p = join(ROOT, ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m || process.env[m[1]]) continue;
    // Strip inline comments ("KEY=  # note") and surrounding quotes.
    const v = m[2].replace(/\s+#.*$/, "").replace(/^#.*$/, "").trim().replace(/^(['"])(.*)\1$/, "$2");
    if (v) process.env[m[1]] = v;
  }
}

type Env = { orKey: string; fast: string; strong: string; provider: "exa" | "tavily"; searchKey: string; jinaKey?: string };

function readEnv(): Env {
  if (DRY) return { orKey: "dry", fast: "dry-fast", strong: "dry-strong", provider: "exa", searchKey: "dry" };
  loadEnv();
  process.env.SEARCH_API_KEY ||= process.env.EXA_API_KEY;   // Exa's own variable name works too
  const need = ["OPENROUTER_API_KEY", "MODEL_FAST", "MODEL_STRONG", "SEARCH_API_KEY"];
  const missing = need.filter((k) => !process.env[k]);
  if (missing.length) {
    console.error(`Missing env vars: ${missing.join(", ")}.`);
    console.error(`Copy dev/env.example to .env.local at the repo root and fill them in (SEARCH_API_KEY is an Exa or Tavily key, matching SEARCH_PROVIDER).`);
    console.error(`Or run with --dry-run to smoke-test the harness offline.`);
    process.exit(1);
  }
  const provider = process.env.SEARCH_PROVIDER ?? "exa";
  if (provider !== "exa" && provider !== "tavily") {
    console.error(`The spike supports Exa or Tavily search (SEARCH_PROVIDER=${provider}). Set SEARCH_PROVIDER=exa or tavily.`);
    process.exit(1);
  }
  return {
    orKey: process.env.OPENROUTER_API_KEY!, fast: process.env.MODEL_FAST!, strong: process.env.MODEL_STRONG!,
    provider, searchKey: process.env.SEARCH_API_KEY!, jinaKey: process.env.JINA_API_KEY || undefined,
  };
}

// ---------- copied from 05 § Quote verification ----------

function norm(s: string): string {
  return s
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/ /g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- copied from 05 § LinkedIn search results ----------

function parseLinkedInTitle(title: string): { name: string; headline?: string; org?: string } | null {
  const t = title.replace(/\s*\|\s*LinkedIn.*$/i, "").trim();
  const parts = t.split(/\s+[-–—]\s+/);
  const name = parts[0]?.trim() ?? "";
  if (!/^\S+\s+\S+/.test(name) || name.length > 60) return null;
  if (parts.length === 1) return { name };
  if (parts.length === 2) {
    const m = parts[1].match(/^(.*)\s+at\s+(.*)$/i);
    return m ? { name, headline: m[1].trim(), org: m[2].trim() } : { name, org: parts[1].trim() };
  }
  return { name, headline: parts.slice(1, -1).join(" - ").trim(), org: parts.at(-1)!.trim() };
}

// ---------- small utils ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isLinkedIn = (url: string) => /(^|\.)linkedin\.com$/i.test(hostOf(url));
const BLOCKED = /(^|\.)(pinterest\.[a-z.]+|quora\.com)$/i;
function hostOf(url: string) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } }
function slugify(s: string) { return norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); }
const nameKey = (n: string) => norm(n).replace(/[^a-z0-9 ]/g, "");

function pool(limit: number) {
  let active = 0;
  const q: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    while (active >= limit) await new Promise<void>((r) => q.push(r));
    active++;
    try { return await fn(); } finally { active--; q.shift()?.(); }
  };
}
const llmPool = pool(4);
const searchPool = pool(4);

function parseJsonLoose(s: string): any {
  const t = s.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch {} }
  return null;
}

// ---------- cached HTTP ----------

const stats = {
  llmCalls: 0, llmCacheHits: 0, llmFailures: 0,
  tokens: { prompt: 0, completion: 0 },        // includes usage recorded in cached responses
  freshTokens: { prompt: 0, completion: 0 },   // only calls made in this run
  searchCalls: 0, searchCacheHits: 0, jinaCalls: 0,
};

async function cachedJson(kind: string, url: string, init: { method: string; headers: Record<string, string>; body?: any }, fake: () => any):
  Promise<{ data: any; cached: boolean } | null> {
  if (DRY) return { data: fake(), cached: false };
  const key = createHash("sha256").update(JSON.stringify({ kind, url, body: init.body ?? null })).digest("hex").slice(0, 32);
  const file = join(CACHE_DIR, kind, `${key}.json`);
  if (existsSync(file)) return { data: JSON.parse(readFileSync(file, "utf8")), cached: true };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: init.method, headers: init.headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(kind === "llm" ? 60_000 : 20_000),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) { await sleep([500, 1500, 3000][attempt]); continue; }
      if (!res.ok) { console.warn(`  [${kind}] HTTP ${res.status}: ${text.slice(0, 200)}`); return null; }
      const data = kind === "jina" ? { text } : JSON.parse(text);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(data));   // never cache failures: only reached on 2xx
      return { data, cached: false };
    } catch (e: any) {
      if (attempt === 2) { console.warn(`  [${kind}] ${e?.name ?? "error"}: ${String(e?.message ?? e).slice(0, 200)}`); return null; }
      await sleep([500, 1500][attempt]);
    }
  }
  return null;
}

// ---------- LLM (OpenRouter) ----------

let ENV: Env;

async function llm(tier: "fast" | "strong", tag: string, system: string | undefined, prompt: string): Promise<any | null> {
  const model = tier === "fast" ? ENV.fast : ENV.strong;
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const body = {
      model, temperature: 0, max_tokens: tier === "fast" ? 1500 : 2500,
      response_format: { type: "json_object" },
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: prompt + "\n\nReturn only JSON." + (lastErr ? `\n\nYour previous reply was invalid: ${lastErr}. Fix it.` : "") },
      ],
    };
    const r = await llmPool(() => cachedJson("llm", "https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${ENV.orKey}`, "Content-Type": "application/json", "X-Title": "Bridge spike" },
      body,
    }, () => fakeLlm(tag, prompt)));
    stats.llmCalls++;
    if (!r) { stats.llmFailures++; return null; }
    if (r.cached) stats.llmCacheHits++;
    const u = r.data?.usage ?? {};
    stats.tokens.prompt += u.prompt_tokens ?? 0; stats.tokens.completion += u.completion_tokens ?? 0;
    if (!r.cached) { stats.freshTokens.prompt += u.prompt_tokens ?? 0; stats.freshTokens.completion += u.completion_tokens ?? 0; }
    const parsed = parseJsonLoose(r.data?.choices?.[0]?.message?.content ?? "");
    if (parsed && typeof parsed === "object") return parsed;
    lastErr = "reply was not a JSON object";
  }
  stats.llmFailures++;
  return null;
}

// ---------- search (Exa or Tavily) ----------

type Result = { url: string; title: string; text: string; publishedDate?: string; snippetOnly: boolean };

async function search(q: string, n: number): Promise<Result[]> {
  const li = /site:linkedin\.com(\/in)?/i.test(q);
  const query = q.replace(/site:linkedin\.com(\/in)?\/?/gi, "").replace(/\s+/g, " ").trim();
  const tavily = ENV.provider === "tavily";
  let url: string, headers: Record<string, string>, body: any;
  if (tavily) {
    // Tavily: raw page text comes back with the result (no Jina needed); LinkedIn gets titles only.
    url = "https://api.tavily.com/search";
    headers = { Authorization: `Bearer ${ENV.searchKey}`, "Content-Type": "application/json" };
    body = { query, max_results: n, search_depth: "basic", ...(li ? { include_domains: ["linkedin.com"] } : { include_raw_content: true }) };
  } else {
    url = "https://api.exa.ai/search";
    headers = { "x-api-key": ENV.searchKey, "Content-Type": "application/json" };
    body = { query, numResults: n, type: "auto" };
    if (li) body.includeDomains = ["linkedin.com"];          // titles only: no contents requested
    else body.contents = { text: { maxCharacters: 12000 } };
  }
  const r = await searchPool(() => cachedJson("search", url, { method: "POST", headers, body }, () => fakeSearch(q, n)));
  stats.searchCalls++;
  if (!r) return [];
  if (r.cached) stats.searchCacheHits++;
  return (r.data?.results ?? [])
    .map((x: any) => ({
      url: String(x.url ?? ""), title: String(x.title ?? ""), publishedDate: x.publishedDate ?? x.published_date ?? undefined,
      snippetOnly: isLinkedIn(String(x.url ?? "")),
      // never use LinkedIn page text
      text: isLinkedIn(String(x.url ?? "")) ? "" : String((tavily ? x.raw_content || x.content : x.text) ?? ""),
    }))
    .filter((x: Result) => x.url && !BLOCKED.test(hostOf(x.url)) && (!li || x.url.includes("/in/")));
}

// Jina reader fallback when Exa returned no text. Never for linkedin.com.
async function pageText(r: Result): Promise<string> {
  if (r.snippetOnly || isLinkedIn(r.url)) return "";
  if (r.text.trim().length >= 300) return r.text.slice(0, 12000);
  const headers: Record<string, string> = { Accept: "text/plain" };
  if (ENV.jinaKey) headers.Authorization = `Bearer ${ENV.jinaKey}`;
  const j = await searchPool(() => cachedJson("jina", `https://r.jina.ai/${r.url}`, { method: "GET", headers },
    () => ({ text: r.text })));
  stats.jinaCalls++;
  const t = String(j?.data?.text ?? "");
  return (t.length > r.text.length ? t : r.text).slice(0, 12000);
}

// ---------- prompts (05 § Step 2, 3, 4) ----------

const specSystem = "You plan who someone should contact to reach a goal.";
const specPrompt = (about: string, goal: string) => `About the user: ${about}
Goal: ${goal} (domain: not specified; constraints: none stated)

Return JSON:
{
  "namedTargets": [people the goal names explicitly: {"name","org","why"}],
  "roles": [3-5 job titles of people who can say yes to this goal],
  "orgTypes": [2-4 kinds of organisation],
  "exampleOrgs": [5-10 real organisations that fit, favouring mid-size ones that
                  work with people at the user's level],
  "queries": [6-10 web search queries that surface NAMED people in those roles at
              those orgs: team pages, "head of X at Y", interviews, podcast
              appearances, press releases. Include 2 of the form
              site:linkedin.com/in "<role>" "<org>"],
  "mustHave": [hard filters, e.g. "based in Canada"],
  "why": "one sentence"
}
Rules:
- Prefer the person who makes the decision over an executive far above it.
- If the goal names a person, put them in namedTargets AND add queries for 1-2
  reachable people who decide for them (producer, guest booker, partnerships lead,
  chief of staff).
- Never invent people. Queries must be specific enough to return names.`;

const peoplePrompt = (roles: string[], orgTypes: string[], url: string, text: string) =>
  `From this page, list real people who could match this target:
roles ${JSON.stringify(roles)}; org types ${JSON.stringify(orgTypes)}.
Return JSON {"people":[{"name","role","org","quote"}]}
"quote" = the exact sentence from the page naming them and their role, copied verbatim.
Only people explicitly named on the page. Return {"people":[]} if none.
PAGE (${url}):
${text}`;

const fitPrompt = (about: string, goal: string, people: any[]) => `User: ${about}. Goal: ${goal}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Return JSON {"scores":[{"id","fit","reason"}]}; reason <= 15 words.
PEOPLE: ${JSON.stringify(people)}`;

const orbitPrompt = (f: { name: string; headline: string; org?: string }, url: string, date: string, text: string) =>
  `You find people connected to ${f.name} (${f.headline}) on one web page.
${f.name} may appear as: ${f.name}.

Return JSON:
{"people":[{
  "name": "Full Name",
  "handle": "@handle if the page shows one, else null",
  "role": "their role if stated, else null",
  "org": "their organisation if stated, else null",
  "ring": "linked" | "org",
  "relation": "cofounded|worked_with|same_team|hosted|guest_of|coauthored|
               sponsored|collaborated|invested_in|mentored|other",
  "quote": "the exact sentence from the page that proves it, copied verbatim"
}]}

- "linked": the page states a direct relationship between this person and
  ${f.name}: hosted, interviewed, co-authored, ran a campaign together, spoke
  on the same panel, worked together.
- "org": the page only shows this person works at ${f.org ?? "their organisation"} (e.g. a team page).
  Use relation same_team only if the page says they work on the same team as ${f.name}; otherwise other.
- Full names only. A first name plus a handle is fine for creators.
- Never infer a relationship from two names appearing on the same page.
- Return {"people": []} if nothing qualifies.
PAGE (${url}, published ${date}):
${text}`;

// ---------- types ----------

type Goal = { who: string; about: string; links?: string[]; goal: string; type?: string };
type Mention = { name: string; role?: string; org?: string; url: string; quote: string; via: "linkedin" | "page" | "named" };
type Target = Mention & { fit: number; fitReason: string; named: boolean; belowThreshold?: boolean; sensible?: boolean; known?: boolean };
type QueryType = "name" | "podcast" | "campaign" | "team";
type Found = { query: string; queryType: QueryType; url: string; quote: string; relation: string; ring: string };
type OrbitPerson = { name: string; role?: string; org?: string; target: string; found: Found[]; known?: boolean };

// ---------- steps ----------

async function step2Spec(g: Goal) {
  const s = await llm("strong", "spec", specSystem, specPrompt(g.about, g.goal))
    ?? await llm("fast", "spec", specSystem, specPrompt(g.about, g.goal));
  if (!s) {
    console.warn("  spec failed twice; using template spec");
    return { namedTargets: [], roles: ["partnerships manager"], orgTypes: [], exampleOrgs: [], queries: [`${g.goal} partnerships manager`, `${g.goal} team`] };
  }
  const arr = (x: any) => (Array.isArray(x) ? x : []);
  const seen = new Set<string>();
  let li = 0;
  const queries = arr(s.queries).map(String).filter((q: string) => {
    const k = norm(q);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    if (/site:linkedin\.com/i.test(q)) return ++li <= 2;
    return true;
  }).slice(0, 10);
  return {
    namedTargets: arr(s.namedTargets).filter((t: any) => t?.name).map((t: any) => ({ name: String(t.name), org: t.org ? String(t.org) : undefined })),
    roles: arr(s.roles).map(String), orgTypes: arr(s.orgTypes).map(String), exampleOrgs: arr(s.exampleOrgs).map(String), queries,
  };
}

async function step3Targets(g: Goal, spec: Awaited<ReturnType<typeof step2Spec>>, pages: Set<string>) {
  const queries = [...spec.queries];
  for (const t of spec.namedTargets) {
    queries.push(`"${t.name}"`);
    queries.push(t.org ? `"${t.name}" "${t.org}"` : `"${t.name}" interview OR podcast`);
  }
  const results = (await Promise.all(queries.map((q) => search(q, 5)))).flat();
  const byUrl = new Map<string, Result>();
  for (const r of results) if (!byUrl.has(r.url)) byUrl.set(r.url, r);

  const mentions: Mention[] = [];
  let quoteFails = 0;
  for (const r of byUrl.values()) {
    if (!r.snippetOnly) continue;
    const p = parseLinkedInTitle(r.title);
    if (p) mentions.push({ name: p.name, role: p.headline, org: p.org, url: r.url, quote: r.title, via: "linkedin" });
  }
  const toRead = [...byUrl.values()].filter((r) => !r.snippetOnly).slice(0, 12);
  await Promise.all(toRead.map(async (r) => {
    const text = await pageText(r);
    if (text.length < 200) return;
    pages.add(r.url);
    const out = await llm("fast", "people", undefined, peoplePrompt(spec.roles, spec.orgTypes, r.url, text));
    for (const p of Array.isArray(out?.people) ? out.people : []) {
      if (!p?.name || !p?.quote) continue;
      const q = norm(String(p.quote));
      if (q.length < 20 || !norm(text).includes(q)) { quoteFails++; continue; }
      mentions.push({ name: String(p.name), role: p.role ?? undefined, org: p.org ?? undefined, url: r.url, quote: String(p.quote), via: "page" });
    }
  }));

  // Filters: drop the user and one-word names; one mention per person (prefer one with a role).
  const self = nameKey(g.who);
  const distinct = new Map<string, Mention>();
  for (const m of mentions) {
    const k = nameKey(m.name);
    if (!/\S+\s+\S+/.test(k) || k === self) continue;
    const prev = distinct.get(k);
    if (!prev || (!prev.role && m.role)) distinct.set(k, m);
  }

  // Named targets are always included, even with no verified mention (then sourced from a result naming them).
  const named: Mention[] = spec.namedTargets.map((t) => {
    const hit = distinct.get(nameKey(t.name));
    if (hit) return hit;
    const r = results.find((x) => norm(x.title + " " + x.text).includes(norm(t.name)));
    const sentence = r ? (r.title + ". " + r.text).split(/(?<=[.!?])\s+/).find((s) => norm(s).includes(norm(t.name))) ?? r.title : "";
    return { name: t.name, org: t.org, url: r?.url ?? "", quote: sentence, via: "named" as const };
  });
  const namedKeys = new Set(named.map((n) => nameKey(n.name)));
  const pool = [...distinct.values()].filter((m) => !namedKeys.has(nameKey(m.name)))
    .sort((a, b) => Number(!!b.role) - Number(!!a.role)).slice(0, 25 - named.length);
  const scoring = [...named, ...pool];

  const scores = new Map<number, { fit: number; reason: string }>();
  if (scoring.length) {
    const fit = await llm("strong", "fit", undefined, fitPrompt(g.about, g.goal,
      scoring.map((m, id) => ({ id, name: m.name, role: m.role ?? null, org: m.org ?? null, quote: m.quote, named: namedKeys.has(nameKey(m.name)) }))));
    for (const s of Array.isArray(fit?.scores) ? fit.scores : []) {
      const id = Number(s?.id), f = Number(s?.fit);
      if (Number.isInteger(id) && Number.isFinite(f)) scores.set(id, { fit: f, reason: String(s.reason ?? "") });
    }
  }
  const scored: Target[] = scoring.map((m, i) => ({
    ...m, fit: scores.get(i)?.fit ?? 0, fitReason: scores.get(i)?.reason ?? "(not scored)", named: namedKeys.has(nameKey(m.name)),
  }));
  const rest = scored.filter((t) => !t.named).sort((a, b) => b.fit - a.fit);
  const targets = scored.filter((t) => t.named);
  for (const t of rest) if (targets.length < 3 && t.fit >= 0.5) targets.push(t);
  // Spike only: fill to 3 with below-threshold people so the orbit is still measured; flagged in the output.
  for (const t of rest) if (targets.length < 3 && !targets.includes(t)) targets.push({ ...t, belowThreshold: true });
  return { targets: targets.slice(0, Math.max(3, named.length)), candidates: scoring.length, quoteFails };
}

function orbitQueries(t: Target): { q: string; type: QueryType }[] {
  return t.org
    ? [
        { q: `"${t.name}" "${t.org}"`, type: "name" },
        { q: `"${t.name}" podcast OR interview OR panel`, type: "podcast" },
        { q: `"${t.name}" partnered OR collaborated OR campaign`, type: "campaign" },
        { q: `"${t.org}" team OR about`, type: "team" },
      ]
    : [
        { q: `"${t.name}"`, type: "name" },
        { q: `"${t.name}" podcast OR interview`, type: "podcast" },
        { q: `"${t.name}" collab OR "worked with" OR featuring`, type: "campaign" },
        { q: `"${t.name}" team OR manager OR agency`, type: "team" },
      ];
}

async function step4Orbit(t: Target, pages: Set<string>) {
  const people = new Map<string, OrbitPerson>();
  let passed = 0, failed = 0;
  const focal = { name: t.name, headline: [t.role, t.org].filter(Boolean).join(" @ ") || "unknown role", org: t.org };
  await Promise.all(orbitQueries(t).map(async ({ q, type }) => {
    const results = await search(q, 4);
    await Promise.all(results.map(async (r) => {
      const text = await pageText(r);
      if (text.length < 200) return;
      pages.add(r.url);
      const out = await llm("fast", "orbit", undefined, orbitPrompt(focal, r.url, r.publishedDate ?? "unknown", text));
      const page = norm(text);
      for (const p of Array.isArray(out?.people) ? out.people : []) {
        if (!p?.name || !p?.quote) continue;
        const k = nameKey(String(p.name));
        if (k === nameKey(t.name)) continue;
        const qn = norm(String(p.quote));
        if (qn.length < 20 || !page.includes(qn)) { failed++; continue; }
        passed++;
        const found: Found = { query: q, queryType: type, url: r.url, quote: String(p.quote), relation: String(p.relation ?? "other"), ring: String(p.ring ?? "linked") };
        const prev = people.get(k);
        if (prev) { prev.found.push(found); prev.role ??= p.role ?? undefined; prev.org ??= p.org ?? undefined; }
        else people.set(k, { name: String(p.name), role: p.role ?? undefined, org: p.org ?? undefined, target: t.name, found: [found] });
      }
    }));
  }));
  return { people: [...people.values()], passed, failed };
}

// ---------- interactive ----------

function lineReader() {
  const rl = createInterface({ input: process.stdin, terminal: false });
  const lines: string[] = [];
  const waiting: ((s: string | null) => void)[] = [];
  let closed = false;
  rl.on("line", (l) => (waiting.length ? waiting.shift()!(l) : lines.push(l)));
  rl.on("close", () => { closed = true; while (waiting.length) waiting.shift()!(null); });
  const ask = async (prompt: string): Promise<boolean> => {
    process.stdout.write(prompt);
    const l = lines.length ? lines.shift()! : closed ? null : await new Promise<string | null>((r) => waiting.push(r));
    if (l === null) process.stdout.write("(no input, N)\n");
    else if (!process.stdin.isTTY) process.stdout.write(l + "\n");
    return /^\s*y/i.test(l ?? "");
  };
  return { ask, close: () => rl.close() };
}

// ---------- main ----------

const fmt = (p: { name: string; role?: string; org?: string }) =>
  `${p.name} — ${[p.role, p.org].filter(Boolean).join(" @ ") || "role unknown"}`;

async function runGoal(g: Goal, n: number, ask: (p: string) => Promise<boolean>) {
  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const pages = new Set<string>();
  console.log(`\n=== Goal ${n}: ${g.goal}\n    (${g.who}: ${g.about})`);

  let t = Date.now();
  const spec = await step2Spec(g);
  timings.specMs = Date.now() - t;
  console.log(`  spec: roles ${spec.roles.join(", ")} | ${spec.queries.length} queries | named: ${spec.namedTargets.map((x) => x.name).join(", ") || "none"}`);

  t = Date.now();
  const { targets, candidates, quoteFails: targetQuoteFails } = await step3Targets(g, spec, pages);
  timings.targetsMs = Date.now() - t;

  t = Date.now();
  const orbits = await Promise.all(targets.map((x) => step4Orbit(x, pages)));
  timings.orbitMs = Date.now() - t;
  timings.totalMs = Date.now() - t0;

  console.log(`\nTARGETS (${targets.length}, from ${candidates} candidates):`);
  targets.forEach((x, i) => console.log(`  D${i + 1}. ${fmt(x)} — fit ${x.fit.toFixed(2)}${x.named ? " (named)" : ""}${x.belowThreshold ? " (below 0.5)" : ""} — ${x.fitReason}\n      ${x.url || "(no source)"}`));
  targets.forEach((x, i) => {
    console.log(`\nORBIT of D${i + 1} ${x.name} (${orbits[i].people.length} people, quotes ok ${orbits[i].passed}, failed ${orbits[i].failed}):`);
    for (const p of orbits[i].people) console.log(`  ${fmt(p)} — ${p.found[0].relation} — ${hostOf(p.found[0].url)}`);
  });

  console.log(`\n--- Ask ${g.who} ---`);
  for (const x of targets) x.known = await ask(`Know ${fmt(x)}? [y/N] `);
  for (const x of targets) x.sensible = await ask(`Is ${x.name} a sensible person to reach for your goal? [y/N] `);
  // Recognition is asked once per distinct person, even if they're in several orbits.
  const answers = new Map<string, boolean>();
  for (const o of orbits) for (const p of o.people) {
    const k = nameKey(p.name);
    if (!answers.has(k)) answers.set(k, await ask(`Know ${fmt(p)}? [y/N] `));
    p.known = answers.get(k);
  }

  const passed = orbits.reduce((a, o) => a + o.passed, 0), failed = orbits.reduce((a, o) => a + o.failed, 0);
  return {
    n, goal: g, ranAt: new Date().toISOString(), dryRun: DRY,
    models: { fast: ENV.fast, strong: ENV.strong },
    spec,
    targets: targets.map((x) => ({ name: x.name, role: x.role, org: x.org, url: x.url, quote: x.quote, via: x.via, fit: x.fit, fitReason: x.fitReason, named: x.named, belowThreshold: !!x.belowThreshold, known: x.known, sensible: x.sensible })),
    orbit: orbits.flatMap((o) => o.people.map((p) => ({
      name: p.name, role: p.role, org: p.org, target: p.target, known: p.known,
      quote: p.found[0].quote, url: p.found[0].url, relation: p.found[0].relation, ring: p.found[0].ring,
      query: p.found[0].query, queryType: p.found[0].queryType, foundBy: p.found,
    }))),
    timings, pagesRead: pages.size,
    tokens: { ...stats.tokens, total: stats.tokens.prompt + stats.tokens.completion },
    freshTokens: { ...stats.freshTokens },
    calls: { llm: stats.llmCalls, llmCacheHits: stats.llmCacheHits, llmFailures: stats.llmFailures, search: stats.searchCalls, searchCacheHits: stats.searchCacheHits, jina: stats.jinaCalls },
    quoteCheck: { orbitPassed: passed, orbitFailed: failed, orbitFailureRate: passed + failed ? failed / (passed + failed) : 0, targetFailed: targetQuoteFails },
  };
}

function loadGoals(): Goal[] {
  const real = join(SPIKE, "goals.json"), example = join(SPIKE, "goals.example.json");
  if (existsSync(real)) return JSON.parse(readFileSync(real, "utf8"));
  if (DRY) return JSON.parse(readFileSync(example, "utf8"));
  console.error("spike/goals.json not found. Copy spike/goals.example.json to spike/goals.json and fill in real teammate goals.");
  process.exit(1);
}

async function main() {
  ENV = readEnv();
  const goals = loadGoals();
  const pick = goalArg ? [goalArg] : goals.map((_, i) => i + 1);
  const bad = pick.find((n) => !Number.isInteger(n) || n < 1 || n > goals.length);
  if (bad !== undefined) { console.error(`--goal must be 1..${goals.length}`); process.exit(1); }
  const todo = pick.map((n) => ({ n, g: goals[n - 1] }));
  const unfilled = todo.filter(({ g }) => !DRY && (/^TODO/i.test(g.who) || /^TODO/i.test(g.goal)));
  if (unfilled.length) { console.error(`Goal(s) ${unfilled.map((x) => x.n).join(", ")} still have TODO placeholders in spike/goals.json.`); process.exit(1); }

  const outDir = DRY ? join(CACHE_DIR, "dry-run", "results") : join(SPIKE, "results");
  if (DRY) console.log("DRY RUN: canned responses, no network. Output goes to spike/.cache/dry-run/results/.");
  const { ask, close } = lineReader();
  for (const { n, g } of todo) {
    Object.assign(stats, { llmCalls: 0, llmCacheHits: 0, llmFailures: 0, searchCalls: 0, searchCacheHits: 0, jinaCalls: 0,
      tokens: { prompt: 0, completion: 0 }, freshTokens: { prompt: 0, completion: 0 } });
    const result = await runGoal(g, n, ask);
    mkdirSync(outDir, { recursive: true });
    const file = join(outDir, `${String(n).padStart(2, "0")}-${slugify(g.type ?? g.goal) || "goal"}.json`);
    writeFileSync(file, JSON.stringify(result, null, 2));
    const known = new Set(result.orbit.filter((p) => p.known).map((p) => nameKey(p.name))).size;   // distinct people
    console.log(`\nSaved ${file}`);
    console.log(`Goal ${n}: ${result.targets.filter((x) => x.sensible).length}/${result.targets.length} sensible · orbit ${result.orbit.length} (${new Set(result.orbit.map((p) => nameKey(p.name))).size} distinct) · recognised ${known} · ${(result.timings.totalMs / 1000).toFixed(1)} s · ${result.pagesRead} pages · ${result.tokens.total} tokens (${result.calls.llm} LLM calls, ${result.calls.llmCacheHits} cached) · quote fails ${result.quoteCheck.orbitFailed}/${result.quoteCheck.orbitPassed + result.quoteCheck.orbitFailed}`);
  }
  close();
}

// ---------- dry-run canned responses (clearly fake, example.com) ----------

function firstQuoted(q: string) { return q.match(/"([^"]+)"/)?.[1]; }

function fakePage(focal: string) {
  return `${focal} is Head of Partnerships at Example Co, a fictional company used for testing. ` +
    `In 2024 ${focal} hosted Sam Sample on the Example Podcast to talk about creator campaigns. ` +
    `Jamie Placeholder worked with ${focal} on the Example Co spring campaign. ` +
    `Casey Dummy is a Partnerships Coordinator at Example Co. ` +
    `This page is canned dry-run data and describes no real people. `;
}

function fakeSearch(q: string, n: number) {
  if (/site:linkedin\.com/i.test(q)) {
    return { results: [{ url: "https://www.linkedin.com/in/example-riley-fake", title: "Riley Fake - Creator Partnerships Manager - Example Co | LinkedIn" }] };
  }
  const focal = firstQuoted(q) && !/example co/i.test(firstQuoted(q)!) ? firstQuoted(q)! : "Alex Example";
  const slug = slugify(q) || "q";
  return { results: Array.from({ length: Math.min(n, 2) }, (_, i) => ({
    url: `https://example.com/${slug}/${i + 1}`, title: `Example page ${i + 1} about ${focal}`,
    text: fakePage(focal), publishedDate: "2024-05-01",
  })) };
}

function fakeLlm(tag: string, prompt: string) {
  const usage = { prompt_tokens: Math.ceil(prompt.length / 4), completion_tokens: 120 };
  const reply = (o: any) => ({ choices: [{ message: { content: "```json\n" + JSON.stringify(o) + "\n```" } }], usage });
  if (tag === "spec") return reply({
    namedTargets: [], roles: ["Head of Partnerships", "Creator Partnerships Manager"], orgTypes: ["fictional test company"],
    exampleOrgs: ["Example Co"], mustHave: [], why: "dry run",
    queries: ["Example Co head of partnerships", "Example Co creator partnerships interview", 'site:linkedin.com/in "Creator Partnerships Manager" "Example Co"'],
  });
  if (tag === "people") return reply({ people: [
    { name: "Alex Example", role: "Head of Partnerships", org: "Example Co", quote: "Alex Example is Head of Partnerships at Example Co, a fictional company used for testing." },
    { name: "Casey Dummy", role: "Partnerships Coordinator", org: "Example Co", quote: "Casey Dummy is a Partnerships Coordinator at Example Co." },
  ] });
  if (tag === "fit") {
    const people = JSON.parse(prompt.slice(prompt.indexOf("PEOPLE: ") + 8));
    return reply({ scores: people.map((p: any, i: number) => ({ id: p.id, fit: [0.9, 0.7, 0.4][i] ?? 0.2, reason: "canned dry-run score" })) });
  }
  // Quote whoever the canned page is about, so only the deliberate bad quote fails.
  const focal = prompt.slice(prompt.lastIndexOf("PAGE (")).split("\n")[1]?.match(/^(.+?) is Head of/)?.[1] ?? "Alex Example";
  return reply({ people: [
    { name: "Sam Sample", handle: null, role: "guest", org: null, ring: "linked", relation: "guest_of",
      quote: `In 2024 ${focal} hosted Sam Sample on the Example Podcast to talk about creator campaigns.` },
    { name: "Jamie Placeholder", handle: null, role: null, org: "Example Co", ring: "linked", relation: "worked_with",
      quote: `Jamie Placeholder worked with ${focal} on the Example Co spring campaign.` },
    // Deliberately not on the page, so the quote check has something to reject.
    { name: "Morgan Madeup", handle: null, role: null, org: null, ring: "linked", relation: "collaborated",
      quote: `Morgan Madeup co-founded a studio with ${focal} in 2019.` },
  ] });
}

main().catch((e) => { console.error(e?.stack ?? e); process.exit(1); });
