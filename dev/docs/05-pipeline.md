# 05 · Pipeline

The research and writing engine: the runner, the shared helpers it uses, and steps 1–8 in detail. Every prompt lives in `lib/prompts/<name>.ts` and exports `{ build(input): string, schema: ZodType }`.

Contents:
- [Runner](#runner-librunnerts)
- [LLM wrapper](#llm-wrapper-libllmts)
- [Web search](#web-search-libsearchts)
- [Page reading](#page-reading-libfetchpagets)
- [Quote verification](#quote-verification-libverifyts)
- [Steps 1–3: goal, target spec, candidates](#steps-13-goal-target-spec-candidates)
- [Step 4: circles and edge extraction](#step-4--circles-and-edge-extraction-4-circlests)
- [Step 5: entity resolution and path finding](#step-5--entity-resolution-and-path-finding-5-pathsts)
- [Entity resolution](#entity-resolution-libresolvets)
- [Graph and path finding](#graph-and-path-finding-libgraphts)
- [Step 6: confirmation and voice notes](#step-6--confirmation-and-voice-notes-6-confirmts)
- [Step 7: scoring and ranking](#step-7--scoring-and-ranking-7-rankts)
- [Scoring](#scoring-libscorets)
- [Step 8: message generation](#step-8--message-generation-8-messagests)

---

## Runner (`lib/runner.ts`)

### Step contract

```ts
type StepCtx = {
  run: RunHandle;
  snap: RunSnapshot;
  signal: AbortSignal;          // run abort + step deadline combined
  deadline: number;             // epoch ms
  timeLeft(): number;
  progress(msg: string, url?: string): void;   // emits step.progress
};

type Step = {
  id: StepId;
  label: string;                // shown in the feed: "Finding people who can say yes"
  budgetMs: number;
  run(ctx: StepCtx): Promise<void>;             // writes into ctx.snap, emits events
  onBudget?: (ctx: StepCtx) => Promise<void>;   // the fallback when the budget runs out
};
```

**Rule for every step:** write results into `snap` **as they arrive** (one candidate or edge at a time), not all at the end. That's what makes "carry on with whatever's finished when the budget runs out" work without extra code.

### Execution

```ts
const PHASE1: Step[] = [profile, spec, candidates, circles, paths, confirmCards];
const PHASE2: Step[] = [confirmParse, rank, messages];

export async function phase1(h: RunHandle, from: StepId = "profile") {
  h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 1 });
  h.snap.status = "phase1_running";
  for (const step of PHASE1.slice(PHASE1.findIndex(s => s.id === from))) {
    await runStep(h, step);
    if (h.abort.signal.aborted) return;
    db.saveSnapshot(h.snap);
  }
  h.snap.status = "awaiting_confirm";
  db.saveSnapshot(h.snap);
}

export async function phase2(h: RunHandle, confirmations: Confirmation[]) {
  h.phase = 2;
  h.snap.confirmations = confirmations;
  h.snap.status = "phase2_running";
  h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 2 });
  for (const step of PHASE2) { await runStep(h, step); db.saveSnapshot(h.snap); }
  h.snap.status = "completed";
  h.emit({ type: "run.completed" });
  db.saveSnapshot(h.snap);
}

async function runStep(h: RunHandle, step: Step) {
  const t0 = Date.now();
  const stepSignal = AbortSignal.any([h.abort.signal, AbortSignal.timeout(step.budgetMs)]);
  h.emit({ type: "step.started", step: step.id, label: step.label });
  const ctx = makeCtx(h, step, stepSignal, t0 + step.budgetMs);
  let partial = false;
  try {
    await step.run(ctx);
  } catch (err) {
    if (stepSignal.aborted && !h.abort.signal.aborted) {        // budget ran out, not a cancel
      partial = true;
      await step.onBudget?.(ctx);
    } else if (!h.abort.signal.aborted) {
      const fatal = isFatal(err);
      h.emit({ type: "error", step: step.id, message: String(err), recoverable: !fatal });
      if (fatal) { h.snap.status = "failed"; throw err; }
      // recoverable: the next step gets whatever is in snap (possibly empty)
    }
  }
  const ms = Date.now() - t0;
  h.snap.stepTimings[step.id] = ms;
  h.emit({ type: "step.completed", step: step.id, summary: summarize(step.id, h.snap), ms, partial });
}
```

`isFatal(err)`: OpenRouter 401 or 402, or a body that says credits are exhausted. Everything else is recoverable.

### Shared concurrency pools (`lib/limits.ts`)

```ts
import pLimit from "p-limit";
export const pools = {
  search: pLimit(5),
  page: pLimit(6),
  llmFast: pLimit(8),
  llmStrong: pLimit(3),
};
```

These pools are shared across the whole process, so two runs at once (say a live run and a replay) share them. That's fine because replays make no network calls.

---

## LLM wrapper (`lib/llm.ts`)

- Sends `response_format: { type: "json_object" }` where the model supports it, and always adds "Return only JSON" to the prompt.
- Parses the response and validates it against a zod schema per prompt. On a parse or validation failure, retries once with the error message appended; if that also fails, returns `null` and the caller skips that item.
- Logs model, tokens, time and cache hit per call as `debug` events, which the debug overlay displays.
- Two model tiers set by env variables (`MODEL_FAST`, `MODEL_STRONG`). Pick both from OpenRouter's current list on Saturday night and test them on 3 goals.

```ts
type Tier = "fast" | "strong";
type LlmOpts<T> = {
  tier: Tier; system?: string; prompt: string; schema: z.ZodType<T>;
  temperature?: number;     // default 0; message writing uses 0.4
  maxTokens?: number;       // default 1500 fast, 2500 strong
  signal?: AbortSignal;
  tag: string;              // prompt name, for logs and eval
};

export async function llm<T>(o: LlmOpts<T>, h?: RunHandle): Promise<T | null> {
  const model = o.tier === "fast" ? env.MODEL_FAST : env.MODEL_STRONG;
  const temperature = o.temperature ?? 0;
  const key = cacheKey("llm", { model, system: o.system, prompt: o.prompt, temperature });
  const hit = cache.get<T>(key);
  if (hit) { h?.emit({ type: "debug", kind: "llm", detail: { tag: o.tag, cache: true } }); return hit; }

  const pool = o.tier === "fast" ? pools.llmFast : pools.llmStrong;
  const timeout = o.tier === "fast" ? 20_000 : 40_000;
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await pool(() => callOpenRouter({
      model, temperature,
      max_tokens: o.maxTokens ?? (o.tier === "fast" ? 1500 : 2500),
      response_format: noJsonMode.has(model) ? undefined : { type: "json_object" },
      messages: [
        ...(o.system ? [{ role: "system" as const, content: o.system }] : []),
        { role: "user" as const, content: o.prompt + "\n\nReturn only JSON." +
            (lastErr ? `\n\nYour previous reply was invalid: ${lastErr}. Fix it.` : "") },
      ],
    }, AbortSignal.any([AbortSignal.timeout(timeout), ...(o.signal ? [o.signal] : [])])))
      .catch(e => ({ error: e }));

    if ("error" in res) {
      if (isFatal(res.error)) throw res.error;
      if (rejectsJsonMode(res.error)) { noJsonMode.add(model); continue; }
      if (isRetryable(res.error)) { await sleep([500, 1500][attempt] ?? 1500); continue; }   // 429, 5xx, timeout
      return null;
    }
    const v = o.schema.safeParse(safeJson(stripFences(res.content)));
    if (v.success) {
      cache.put(key, "llm", v.data);
      h?.emit({ type: "debug", kind: "llm", detail: {
        tag: o.tag, cache: false, model, ms: res.ms,
        inTok: res.usage.prompt_tokens, outTok: res.usage.completion_tokens } });
      return v.data;
    }
    if (lastErr) return null;            // already retried once on a validation error
    lastErr = v.error.issues.slice(0, 3).map(i => `${i.path.join(".")}: ${i.message}`).join("; ");
  }
  return null;
}
```

- `callOpenRouter` = the `openai` SDK with `baseURL: "https://openrouter.ai/api/v1"`, plus headers `HTTP-Referer` and `X-Title: Bridge`.
- `stripFences` removes ```` ```json ```` fences; some models add them even in JSON mode.
- **Never cache `null`.** A failure must not be replayed as if it were a result.
- Use `temperature: 0` for extraction and scoring so cached and fresh outputs agree.

---

## Web search (`lib/search.ts`)

```ts
type SearchResult = { url: string; title: string; snippet: string; publishedDate?: string; provider: string };
export async function search(q: string, n = 5, signal?: AbortSignal): Promise<SearchResult[]>
```

| Provider | Request | Maps to `SearchResult` |
|---|---|---|
| Exa | `POST https://api.exa.ai/search` with `{ query, numResults: n, type: "auto", contents: { text: { maxCharacters: 1500 } } }`, header `x-api-key` | `results[].{url, title, text→snippet, publishedDate}` |
| Tavily | `POST https://api.tavily.com/search` with `{ query, max_results: n, search_depth: "basic" }`, header `Authorization: Bearer <key>` | `results[].{url, title, content→snippet, published_date}` |
| Brave | `GET https://api.search.brave.com/res/v1/web/search?q=…&count=n`, header `X-Subscription-Token` | `web.results[].{url, title, description→snippet, page_age}` |

- **Cache key:** `search:{provider}:{q}:{n}`, with the query lowercased and whitespace collapsed.
- **Fallback:** on 429, 402 or 5xx from the primary (after 2 retries with 0.5 s then 1.5 s backoff), switch to `SEARCH_FALLBACK` for the rest of the process (a sticky flag) and log it to the debug overlay.
- **Blocked domains:** drop results from `BLOCK_DOMAINS` (linkedin.com, pinterest.*, quora.com, and search engines' own pages).
- **URL canonicalisation:** strip `utm_*`, `ref`, `fbclid` and the `#fragment`; force https; remove a trailing slash. The canonical URL is the key for de-duplication **and** for the page cache.

---

## Page reading (`lib/fetchPage.ts`)

```ts
type Page = { url: string; title: string; text: string; date: string | "unknown";
              domain: string; via: "direct" | "jina" | "snippet" };
export async function fetchPage(url: string, fallbackSnippet?: string, signal?: AbortSignal): Promise<Page | null>
```

1. **Cache:** `page:{canonicalUrl}`. A hit returns immediately.
2. If the domain is in `JINA_DOMAINS` (x.com, twitter.com, instagram.com, tiktok.com, youtube.com), skip to step 5.
3. **Direct fetch:** browser-like `User-Agent`, `Accept: text/html`, follow redirects, **8 s timeout**. Read the body with a **2 MB cap** (stop reading after 2 MB). Reject anything that isn't `text/html` or `text/plain`; PDFs are skipped.
4. **Parse:** `jsdom` + `@mozilla/readability`. If Readability returns `null` or under 300 characters, use `document.body.textContent`. **Extract the date** from the raw DOM before Readability strips it. Order: the search API's published date → `<meta property="article:published_time">` → JSON-LD `datePublished` → `<time datetime>` → `"unknown"`.
5. **Jina fallback:** `GET https://r.jina.ai/{url}` returns the page as markdown. Used when step 3 fails or gives under 300 characters.
6. **Last resort:** if `fallbackSnippet` has at least 200 characters, use it with `via: "snippet"`.
7. **Clean:** collapse whitespace; remove boilerplate (lines under 25 characters that repeat 3 or more times); cap at **12,000 characters**. For longer pages, keep the first 8,000 plus a 4,000-character window around the first mention of a focal name, so a person halfway down a long team page isn't cut off.
8. **Cache** the page. Cache failures as `{ failed: true }` for **1 hour only**, so a flaky page isn't dead for the rest of the weekend.

---

## Quote verification (`lib/verify.ts`)

This is the most important code in the project. It has its own unit tests ([07 § Unit tests](07-cache-ops-testing.md#unit-tests-vitest-pure-functions-only)).

**Every edge passes this check in code before it's stored or shown:**

1. Normalise the quote and the page text: lowercase, convert curly quotes and dashes to plain ones, strip accents, collapse whitespace.
2. Reject quotes under 20 characters; they prove nothing.
3. Accept if the quote is an exact substring of the page.
4. Otherwise accept if at least 90% of the quote's tokens appear, in order, within a single 400-character window of the page.
5. Otherwise drop the edge and log it as rejected for the evaluation set.
6. Both people must also appear on the page by name (last name at minimum, or a known alias), **and within 600 characters of where the quote matched**. This stops a quote about two other people being attached to the wrong pair.

```ts
export function norm(s: string): string {
  return s
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")    // strip accents
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/ /g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export const tok = (s: string) => s.split(/[^a-z0-9'@]+/).filter(Boolean);

export function verifyQuote(quote: string, pageText: string):
  { ok: boolean; how: "exact" | "fuzzy" | "none"; at?: number } {
  const q = norm(quote), p = norm(pageText);
  if (q.length < 20) return { ok: false, how: "none" };
  const at = p.indexOf(q);
  if (at >= 0) return { ok: true, how: "exact", at };

  // fuzzy: >= 90% of the quote's tokens appear IN ORDER inside one 400-char window
  const qt = tok(q);
  const anchor = qt.reduce((a, b) => (b.length > a.length ? b : a), "");   // longest token as anchor
  for (let i = p.indexOf(anchor); i >= 0; i = p.indexOf(anchor, i + 1)) {
    const wt = tok(p.slice(Math.max(0, i - 200), i + 200));
    let j = 0, hit = 0;
    for (const t of qt) { const k = wt.indexOf(t, j); if (k >= 0) { hit++; j = k + 1; } }
    if (hit / qt.length >= 0.9) return { ok: true, how: "fuzzy", at: i };
  }
  return { ok: false, how: "none" };
}

/** Returns the position of the name on the page nearest to `near`, or -1. */
export function findName(name: string, aliases: string[], pageText: string, near = 0): number {
  const p = norm(pageText);
  const variants = [name, ...aliases].map(norm);
  const last = tok(norm(name)).at(-1) ?? "";
  if (last.length >= 3) variants.push(last);
  let best = -1;
  for (const v of variants) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(v)}([^a-z0-9]|$)`, "g");
    for (const m of p.matchAll(re)) {
      if (best < 0 || Math.abs(m.index! - near) < Math.abs(best - near)) best = m.index!;
    }
  }
  return best;
}

export function acceptEdge(e: RawEdge, from: NameRef, to: NameRef, pageText: string): RejectedEdge["reason"] | null {
  if (norm(e.from) === norm(e.to)) return "self_edge";
  if (norm(e.quote).length < 20) return "quote_too_short";
  const v = verifyQuote(e.quote, pageText);
  if (!v.ok) return "quote_not_found";
  const a = findName(from.name, from.aliases, pageText, v.at);
  const b = findName(to.name, to.aliases, pageText, v.at);
  if (a < 0 || b < 0) return "name_missing";
  if (Math.abs(a - v.at!) > 600 || Math.abs(b - v.at!) > 600) return "names_far_from_quote";
  return null;   // accepted
}
```

Every rejected edge is pushed to `snap.rejected` with its reason. The debug overlay shows them, and the eval uses them.

---

## Steps 1–3: goal, target spec, candidates

These three steps turn a sentence into 5–8 real, named people worth reaching, each with a source. **Target run time: under 20 seconds combined.**

### Step 1 — profile and goal (`1-profile.ts`, budget 8 s)

- **Input:** `Profile` + the goal as a string (typed, or transcribed from voice in the browser).
- **Work:** fetch A's links (at most 3 pages, in parallel), then one fast-model call.
- **Output:** the normalised profile and goal, stored on the run as `snap.normalized`.
- **Failure:** if A's links can't be fetched, continue using just the name and bio.
- **Events:** `step.progress` "Reading {domain}" for each link.

Prompt (`prompts/profile.ts`, fast):

```
You summarise who the user is and what they want, from their own pages.
USER NAME: {profile.name}
BIO (typed by the user): {profile.bio or "none"}
GOAL (their words): {goal}
PAGES THEY LINKED:
--- {url1} ---
{text1}
--- {url2} ---
{text2}

Return JSON:
{
  "aboutA": "<= 60 words: who they are, their audience or role, their level",
  "goal": { "intent": "one sentence", "domain": "e.g. beauty creator brand deals",
            "constraints": ["e.g. based in Canada", "budget under X"] },
  "aliases": ["other names they go by on these pages: @handles, channel names, short names"],
  "orgs": ["organisations they belong or belonged to"],
  "isTechnical": true|false,
  "styleSamples": ["up to 5 passages THEY wrote, copied verbatim, each <= 400 chars"]
}
Use only what the pages and bio say. If unknown, leave the field empty.
```

After the call:
- Run `verifyQuote` on each style sample against its page and drop the ones that fail (only A's real writing is used as a style example).
- `aliases` always includes `profile.name` plus any `@handle` taken from the links' URL paths (e.g. `youtube.com/@kaybeauty` gives `@kaybeauty` and `kaybeauty`). This is how creators known by a handle still get an A circle ([D6](03-architecture.md#design-decisions-log)).

### Step 2 — target spec (`2-spec.ts`, budget 12 s)

One strong-model call. **The key judgement is choosing reachable decision-makers, not the most famous person in the field.**

```
SYSTEM: You plan who someone should contact to reach a goal.
USER:
About the user: {aboutA}
Goal: {goal.intent} (domain: {goal.domain}; constraints: {constraints})

Return JSON:
{
  "roles": [3-5 job titles of people who can say yes to this goal],
  "orgTypes": [2-4 kinds of organisation],
  "exampleOrgs": [5-10 real organisations that fit, favouring mid-size ones that
                  work with people at the user's level],
  "queries": [6-10 web search queries that would surface NAMED people in those
              roles at those orgs: team pages, "head of X at Y", interviews,
              podcast appearances, press releases],
  "queryIntent": [for each query, the role @ org it targets],
  "mustHave": [hard filters, e.g. "based in Canada"],
  "why": "one sentence"
}
Rules: prefer people who make the decision over executives far above it.
Never invent people. Queries must be specific enough to return names.
```

- **Clean-up in code:** remove duplicate queries, keep at most 10, and make sure at least 3 queries name a specific org from `exampleOrgs`.
- Emit `spec.ready`. The UI shows the spec as **editable chips** (roles, orgs). If the user edits a chip, step 3 runs again with the change (`POST /rerun { fromStep: "candidates" }`); steps 1–2 are not repeated.
- **Budget fallback:** retry once with the fast model (10 s). If that also fails and `exampleOrgs` is available, build a template spec (`roles = ["partnerships manager", "head of " + domain]`, `queries = exampleOrgs.map(o => o + " partnerships team")`). Otherwise emit a fatal error for this run.

### Step 3 — candidate discovery (`3-candidates.ts`, budget 25 s)

1. Run all `spec.queries` in parallel, taking the **top 5 results each**, then de-duplicate by canonical URL and keep **at most 15 pages**.
2. `fetchPage` each, **6 at a time**, with an 8-second timeout and the text capped at 12,000 characters.
3. Fast model, **one call per page**: extract the people on the page who match the spec.
4. Check each person's quote exists on the page; drop those that fail. Each survivor becomes a `Mention` and a feed line ("Found Maya Lee, Creator Partnerships at Glow Recipe").
5. **Filter in code:** drop A, people at A's own orgs, and anyone whose name has only one word.
6. Merge duplicates (`resolve.ts`, cheap pass only, no LLM).
7. Strong model, **one batched call** scoring all survivors at once, so the scores are relative to each other.
8. Keep the **top 8 with fit ≥ 0.5**. Emit `candidate.found` for each.

Candidates are only emitted after scoring, so the UI first shows mentions streaming in as feed lines, then the scored cards. A candidate never appears and then disappears.

**If there are fewer than 3 candidates:** generate 4 more queries from `exampleOrgs` (`"{org} partnerships team"`, `"{org} head of {role}"`) and run step 3 once more (`snap.retriedCandidates = true`), merging into the existing mentions.

**Budget fallback:** score whoever has been extracted so far. If nobody has, continue to step 4 with no Ds; step 5 will show the empty state.

Per-page people extraction prompt (`prompts/people.ts`, fast):

```
From this page, list real people who could match this target:
roles {spec.roles}; org types {spec.orgTypes}.
Return JSON {"people":[{"name","role","org","quote"}]}
"quote" = the exact sentence from the page naming them and their role, copied verbatim.
Only people explicitly named on the page. Return {"people":[]} if none.
PAGE ({url}):
{text}
```

Batched fit scoring prompt (`prompts/fit.ts`, strong):

```
User: {aboutA}. Goal: {goal.intent}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Return JSON {"scores":[{"id","fit","reason"}]}; reason <= 15 words.
PEOPLE: {id, name, role, org, quote}[]
```

---

## Step 4 — circles and edge extraction (`4-circles.ts`)

Step 4 builds two sets of sourced edges: **A's public circle** and **a circle for each of the top 5 Ds**. It reads **at most 45 pages in total** and streams `edge.found` events as it goes. **Budget: 40 s (target 30–40 s).**

### Queries

| Circle | Queries (top 4 results each) | Page cap |
|---|---|---|
| A | A's own links (already fetched in step 1); `"{name}"`; `"{name}" podcast OR interview`; `"{name}" collaboration OR "worked with"`; `"{name}" "{org}"` for up to 2 orgs from `aboutA`; `"{name}" site:github.com` (only if `isTechnical`), otherwise `"{best handle}" collab` | 15 |
| Each D (top 5 by fit) | `"{D}" "{org}"`; `"{D}" podcast OR interview OR panel`; `"{org}" team OR about`; `"{D}" partnered OR collaborated` | 6 per D |

### Scheduling

- All searches go out at once (about 6 + 4 × 5 = 26 queries, through the search pool of 5).
- Page work goes into a **priority queue**: A's pages first, then each D's pages in order of D's fit. If the budget runs out, A's circle is complete and the weakest Ds are the ones cut short.
- **De-duplicate URLs across all circles:** a page fetched once is extracted once, and its edges can count for either side. Its focal set is the union of everyone whose query found it.

### Edge extraction prompt (`prompts/edges.ts`, fast, one call per page)

The focal people are A (for A-side pages) or the D whose query found the page.

```
You extract relationships between real, named people from one web page.
Focus on relationships involving: {focalNames}.
The focal people may appear under these names: {focalAliases}. Treat these as the same person.
Also include relationships between other people on the page if they are stated directly.

Return JSON:
{"edges":[{"from":"Full Name","fromOrg":"...","to":"Full Name","toOrg":"...",
  "relation":"cofounded|worked_with|same_team|hosted|guest_of|coauthored|
              sponsored|collaborated|invested_in|mentored|other",
  "quote":"exact sentence from the page proving it"}]}

Rules:
- Only relationships the page states. Never infer friendship from proximity.
- The quote must be copied verbatim from the page.
- Full names only; skip people with only a first name or handle
  (the focal people's aliases above are the exception).
- Return {"edges":[]} if nothing qualifies.
PAGE ({url}, published {date or "unknown"}):
{text}
```

### Per edge

1. Map any focal alias in `from`/`to` back to the focal person's canonical name.
2. `acceptEdge(...)` ([Quote verification](#quote-verification-libverifyts)). On failure, push to `snap.rejected` and continue.
3. Create or reuse `Mention`s for both people, carrying `fromOrg`/`toOrg` and any role phrase from the quote.
4. Build the `Edge` with `confidence = relationWeight × recency(page.date)`.
5. Push to `snap.edges`, emit `edge.found`.

A person's org and headline are filled from the role text in any edge or quote that mentions them. When a quote places a person at an org (e.g. a team page), store it as `orgEvidence`. **This is what makes company-level paths possible in step 5.**

### Edge confidence

`confidence = relationWeight × recency`

| Relation | Weight |
|---|---|
| cofounded | 0.95 |
| coauthored | 0.90 |
| mentored | 0.85 |
| worked_with, collaborated, invested_in, hosted, guest_of | 0.80 |
| same_team | 0.75 |
| sponsored | 0.70 |
| other | 0.50 |

**Recency** is 1.0 if the page date is within 3 years or unknown, 0.8 for 3–6 years, and 0.6 for older.

**Output:** `{ people: Record<id, Person>, edges: Edge[] }` (still keyed by mention id until step 5).

**Budget fallback:** stop scheduling new pages and let the ones in flight finish (they have their own timeouts). Use the edges found so far.

---

## Step 5 — entity resolution and path finding (`5-paths.ts`)

Step 5 merges different spellings of the same person, then intersects A's neighbours with each D's neighbours. It's pure code apart from one optional LLM call. **Budget: 5 s (target under 2 s).**

1. `resolve(allMentions, seeds, { llm: timeLeft() > 3000 })`. If time is short, skip the LLM merge pass and merge exact name matches only.
2. Remap every edge's `from`/`to` from mention ids to stable ids. Drop edges that became self-edges. Emit `people.merged` for merges involving people already on screen.
3. Build the graph and run `findPaths(A, topDs)`.
4. **Provisional ranking:** `fit × min(public link strengths)`, where the A→B link uses the best A–B edge confidence and a company link uses 0.35.
5. Choose the confirmation cards (below) and emit `confirm.request`.

### Empty state

If no paths are found: emit a `step.progress` event saying "No public bridge found yet", then `confirm.request { cards: [], emptyState: true }`. The UI offers the voice brain-dump ("Name up to 10 people you know well"). The names arrive as `POST /rerun { fromStep: "circles", extraNames }`:

- Each name becomes an A-side node, pre-confirmed at closeness 2 (the user just said they know them).
- Run 2 queries per name (`"{name}"`, `"{name}" "{D.org}"` for the top D) through step 4's extraction.
- Run step 5 again. **One extra round only** (`snap.brainDumpUsed = true`).

---

## Entity resolution (`lib/resolve.ts`)

A union-find structure over every person seen in steps 3 and 4.

```ts
export function resolve(ms: Mention[], seeds: Seed[], opts: { llm: boolean }): Promise<{
  people: Record<string, Person>;
  midToId: Map<string, string>;
  merges: { into: string; from: string[] }[];
}>
```

1. **Normalise the name** (`nk`): lowercase, strip accents and punctuation, remove titles (Dr, Prof, Mr, Ms, Mrs) and suffixes (Jr, Sr, II, III, PhD, MD), drop middle names and single-letter initials, leaving `first last`.
2. **Normalise the org** (`ok`) the same way, also removing common suffixes (Inc, Ltd, LLC, Co, Corp, Labs, HQ, The, Group, Studio, Studios).
3. **Seeds first:** A and each D are seeded with their known aliases (from the profile, links and candidate record), so edges about them attach to the right node. A mention joins a seed if its name matches any alias, **unless** the seed has a known org and the mention has a different known org.
4. **Merge automatically** when the normalised names are equal **and** one of these is true: the same normalised org, a shared URL domain, or both appear on the same page.
5. **Nicknames:** merge using a small built-in map (Mike/Michael, Alex/Alexander, Kate/Katie/Katherine/Kathryn, Chris/Christopher, Sam/Samantha/Samuel, Dan/Daniel, Matt/Matthew, Liz/Beth/Elizabeth, Jen/Jennifer, Nick/Nicholas, Tony/Anthony, Will/Bill/William, Bob/Rob/Robert), **only when the last name and org also match**.
6. **Initial-only last names** ("Maya L."): merge into a full-name cluster when the first name matches, the initial matches the last name, the org matches, **and** there's exactly one such cluster.
7. **Ambiguous groups** (same name, different orgs, no shared page): one fast-model call per group, **at most 20 groups**, in parallel, returning `{"same": true|false, "reason"}` given each person's role, org and quotes. **Default to keeping them separate.**
8. **Stable ids:** `slug(canonicalName) + "@" + slug(bestOrg || "x")`, with `-2`, `-3` added on collisions. `canonicalName` is the longest full-name variant; `bestOrg` is the most frequent known org.

Ambiguous-group prompt (`prompts/same.ts`, fast):

```
Are these the same real person? Decide only from what is given.
A: {name}, {role} at {org}. Quotes: {quotes}
B: {name}, {role} at {org}. Quotes: {quotes}
Return JSON {"same": true|false, "reason": "<= 15 words"}.
If unsure, answer false.
```

---

## Graph and path finding (`lib/graph.ts`)

The graph is undirected: nodes are person ids, edges are verified `Edge`s (several edges may join the same pair).

```ts
type Graph = {
  people: Record<string, Person>;
  adj: Map<string, Map<string, Edge[]>>;
};
const neighbours = (g: Graph, x: string) => new Set(g.adj.get(x)?.keys() ?? []);

export function findPaths(g: Graph, A: string, Ds: string[]): Path[] {
  const NA = neighbours(g, A);                              // A's public circle
  const DS = new Set(Ds);
  const paths: Path[] = [];
  for (const D of Ds) {
    if (NA.has(D)) paths.push(path("known", [A, D]));       // A is already publicly connected to D
    const ND = neighbours(g, D);
    // 1) one person in between: A - B - D
    for (const B of intersect(NA, ND)) if (!DS.has(B)) paths.push(path("direct", [A, B, D]));
    // 2) company-level: B is in A's circle and works at D's org (with evidence)
    for (const B of NA) {
      if (!ND.has(B) && !DS.has(B) && sameOrg(g.people[B], g.people[D]) && g.people[B].orgEvidence)
        paths.push(path("company", [A, B, D]));             // B–D link = shared org
    }
    // 3) two people in between (P1, only when ENABLE_TWO_HOP=1): A - B - C - D
    if (env.ENABLE_TWO_HOP) for (const B of NA) for (const C of neighbours(g, B))
      if (C !== A && C !== D && !DS.has(B) && !DS.has(C) && ND.has(C))
        paths.push(path("two_hop", [A, B, C, D]));
  }
  return dedupe(paths);   // same nodes = same path; keep the best kind: known > direct > company > two_hop
}

const sameOrg = (b: Person, d: Person) => !!b.org && !!d.org && normOrg(b.org) === normOrg(d.org);
```

- **Company links:** the evidence is the quote that placed B at that org (for example a team page). It is labelled "works at {org}" in the UI and is **never shown as a personal relationship**. With no `orgEvidence`, there's no company path.
- **Two-hop** paths are shown only when every link has a verified edge; company links aren't allowed inside a two-hop.

### Choosing whom to ask about

Before step 6, rank paths provisionally by fit × min(edge confidence). Take the distinct first-hop people (the Bs) from the **top 12 paths**, up to **8 confirmation cards**. Each card lists the Ds it leads to, so the user understands why they're being asked.

```ts
function chooseCards(paths: Path[], g: Graph, A: string): ConfirmCard[] {
  const top = [...paths].filter(p => p.kind !== "known").sort(byProvisional).slice(0, 12);
  const byB = new Map<string, Path[]>();
  for (const p of top) {
    const B = p.nodes[1];
    if (!byB.has(B)) byB.set(B, []);
    byB.get(B)!.push(p);
  }
  return [...byB.entries()]
    .sort((a, b) => maxScore(b[1]) - maxScore(a[1]))
    .slice(0, 8)
    .map(([B, ps]) => ({
      personId: B, name: g.people[B].name, headline: g.people[B].headline,
      evidence: strongestEdges(g, A, B, 2),              // the A–B evidence chips
      leadsTo: [...new Set(ps.map(p => p.nodes.at(-1)!))]
        .map(d => `${g.people[d].name}${g.people[d].org ? ` (${g.people[d].org})` : ""}`),
    }));
}
```

---

## Step 6 — confirmation and voice notes (`6-confirm.ts`)

The run pauses here so A can say who they actually know. **This is where real relationship strength comes from, and the voice note supplies the personal detail the messages need.**

The card UI is specified in [06-frontend.md](06-frontend.md#confirmcard).

| Choice | Closeness | Effect |
|---|---|---|
| Know well | 3 | Full strength in step 7 |
| Know a bit | 2 | Reduced strength |
| Don't know | n/a | Every path through this person is removed |
| Skipped | — (public evidence only) | Path kept, labelled "unconfirmed" |

A **Continue** button is always available; the user doesn't have to answer every card. Unanswered cards are left out of the payload.

### Parsing voice notes (start of phase 2)

When `POST /confirm` arrives, every voice note is parsed in parallel with one fast-model call each:

```
The user described their relationship with {name} ({headline}).
Transcript: "{voiceNote}"
Return JSON:
{"closenessAdjust": -1|0|1,     // e.g. "haven't talked in years" = -1
 "sharedContext": "<= 12 words, e.g. 'did 2 collabs, met at VidCon 2025'",
 "lastContact": "recent|this_year|years_ago|unknown",
 "willingToAsk": true|false}    // false if the user signals hesitation
```

- **Final closeness** = the button's value + `closenessAdjust`, kept between 1 and 3.
- `sharedContext` is passed to step 8 as the personal detail for the message to B. At least 60% of its words must come from the transcript; otherwise use the transcript's first 12 words instead.
- If `willingToAsk` is false, the path still shows but drops to the bottom of the list with the label "you seemed unsure".
- Only the transcript reaches the server, never audio.

---

## Step 7 — scoring and ranking (`7-rank.ts`)

A path is only as good as its weakest link, so the score multiplies D's fit by the strength of the weakest link. **Budget: 15 s.**

### Link strength (0 to 1)

| Link | Formula |
|---|---|
| A → B, confirmed | closeness 3 → 1.0, closeness 2 → 0.7, closeness 1 → 0.45 |
| A → B, unconfirmed (skipped) | 0.4 × the highest confidence among the public A–B edges |
| B → D, or B → C and C → D (public evidence) | 1 − ∏(1 − confidenceᵢ) over every edge between the pair, capped at 0.95. Several independent pieces of evidence strengthen the link |
| B → D, company-level | fixed at 0.35 |
| A → D, known path | same formula as public evidence |

### Path score

**score = fit(D) × minᵢ sᵢ × h × w**

- sᵢ is the strength of each link in the path
- h is the hop penalty: 1.0 for one person in between (or none), 0.6 for two
- w is 0.5 when the voice note signalled hesitation, 1.0 otherwise

**Ties** are broken by the sum of link strengths, then by fewer hops.

**Variety in the top 5:** at most 2 paths to the same D and at most 2 through the same B, so the user isn't asking one friend for five favours.

### Worked example

| Path | Fit | Link strengths | Weakest | Score |
|---|---|---|---|---|
| A → Jordan → Maya | 0.94 | 1.0 (know well), 0.91 (panel 0.80 + older campaign 0.56) | 0.91 | **0.86** |
| A → Sam → Dev | 0.88 | 0.7 (know a bit), 0.80 (podcast guest) | 0.70 | **0.62** |
| A → Priya → Maya (company) | 0.94 | 1.0, 0.35 (works at Glow Recipe) | 0.35 | **0.33** |

Check: Jordan → Maya = 1 − (1 − 0.80)(1 − 0.56) = 1 − 0.2 × 0.44 = 0.912. The "older campaign" is `sponsored` 0.70 × recency 0.8 = 0.56.

### Explanations

One strong-model call for the top 5 paths returns a single sentence per path explaining why it works. The prompt passes in the evidence quotes and `sharedContext`, and forbids any claim that isn't in them:

```
For each path, write one sentence (<= 30 words) explaining why it is a good
route to the target. Use ONLY the facts given (evidence quotes, shared context).
Do not add facts.
Return JSON {"why":[{"pathId","text"}]}
PATHS: {pathId, nodes with name/role/org, edges with relation + quote, sharedContext}[]
```

**Budget fallback:** a template sentence: `"{B} {relation phrase A–B} and {relation phrase B–D} {D}."`

The UI shows the score as **"Fit 94%"** together with the weakest link, named with its evidence: *"Weakest link: Jordan → Maya, panel at Creator Week 2025"*. For a confirmed A→B link, it shows "you know them a bit" instead of a quote.

Emit `path.ranked` with the top 5.

---

## Scoring (`lib/score.ts`)

Pure functions. The worked example above is the unit test.

```ts
export const RELATION_WEIGHT: Record<Relation, number> = {
  cofounded: .95, coauthored: .9, mentored: .85,
  worked_with: .8, collaborated: .8, invested_in: .8, hosted: .8, guest_of: .8,
  same_team: .75, sponsored: .7, other: .5,
};

export function recency(date: string | "unknown", now = new Date()): number {
  if (date === "unknown") return 1;
  const t = new Date(date).getTime();
  if (Number.isNaN(t)) return 1;
  const yrs = (now.getTime() - t) / 3.156e10;
  return yrs <= 3 ? 1 : yrs <= 6 ? .8 : .6;
}

export const edgeConfidence = (rel: Relation, date: string | "unknown") =>
  RELATION_WEIGHT[rel] * recency(date);

export const publicStrength = (edges: Edge[]) =>
  Math.min(.95, 1 - edges.reduce((acc, e) => acc * (1 - e.confidence), 1));

export const COMPANY_LINK = .35;

export function aToB(closeness: 1 | 2 | 3 | undefined, publicEdges: Edge[]): number {
  if (closeness === undefined) return .4 * Math.max(0, ...publicEdges.map(e => e.confidence));
  return ({ 3: 1, 2: .7, 1: .45 } as const)[closeness];
}

export function scorePath(kind: Path["kind"], fit: number, s: number[], hesitant: boolean) {
  const h = kind === "two_hop" ? .6 : 1;
  const w = hesitant ? .5 : 1;
  return fit * Math.min(...s) * h * w;
}

export function pickTop(paths: Path[], n = 5): Path[] {
  const sorted = [...paths].sort((a, b) =>
    b.score - a.score ||
    sum(b.linkStrengths) - sum(a.linkStrengths) ||
    a.nodes.length - b.nodes.length);
  const perD = new Map<string, number>(), perB = new Map<string, number>();
  const out: Path[] = [];
  for (const p of sorted) {
    const D = p.nodes.at(-1)!, B = p.nodes[1];
    if ((perD.get(D) ?? 0) >= 2 || (p.kind !== "known" && (perB.get(B) ?? 0) >= 2)) continue;
    out.push(p);
    perD.set(D, (perD.get(D) ?? 0) + 1);
    if (p.kind !== "known") perB.set(B, (perB.get(B) ?? 0) + 1);
    if (out.length === n) break;
  }
  return out;
}
```

---

## Step 8 — message generation (`8-messages.ts`)

For each of the **top 3 paths**, Bridge writes three messages that hand off down the chain: the ask to B, a blurb B can forward to D without editing, and the opener for D once the intro happens. Messages for paths 4–5 are generated only when the user opens them (`POST /api/messages`). **Budget: 25 s per path, run in parallel.** Messages are shown as each path finishes.

### Gathering hooks for D

Before writing, run 2 searches per D (`"{D}" interview OR podcast OR post 2026` and `"{org}" campaign OR launch`), read up to 3 pages, and extract up to 3 hooks with one fast-model call. A hook is a recent, specific thing D said or did: `{ hook, url, date }`. **The same quote check applies.** Hooks are what make the opener feel personal rather than generic. Hooks are cached per D, so a second path to the same D reuses them.

```
From these pages, list up to 3 recent, specific things {D.name} ({D.headline}) said or did.
Return JSON {"hooks":[{"hook":"<= 20 words","quote":"verbatim sentence","url","date"}]}
Only things the pages state. Return {"hooks":[]} if none.
PAGES: ...
```

### Writing prompt (`prompts/messages.ts`, strong, temperature 0.4)

```
You write warm-introduction messages for {A.name}.
GOAL: {goal.intent}
ABOUT A: {aboutA}
PATH: {A} -> {B} ({B.headline}) -> {D} ({D.headline})
HOW A KNOWS B (from A, verbatim): "{sharedContext}"
HOW B KNOWS D (evidence): {edges with relation + quote + url}
HOOKS ABOUT D: {hooks}
A'S WRITING SAMPLES: {styleSamples}   // copy tone and length, not content

Write JSON {"toB","forwardable","toD","subjectLine"}:
- toB (<= 90 words): to B, from A. Open with the shared context. Say exactly
  what A wants (an intro to D) and why D. Offer something back to B that fits
  A's profile. Give B an easy way to say no. Mention the blurb below.
- forwardable (<= 70 words): written by A in the third person, so B can paste it
  as-is: who A is, the one-line ask, why it's worth D's time. No mention of B.
- toD (<= 120 words): to D after the intro. Open with a hook, state the ask in
  one sentence, give a concrete next step (15-minute call, a deck, a sample).
- subjectLine: for an email to D, <= 8 words.
Rules: use only the facts given. No flattery, no "I hope this finds you well".
Write like A writes.
```

Variants:
- **Two-hop paths (P1):** add a `toC` field, a blurb B forwards to C, asking C to pass along the forwardable blurb.
- **Known paths:** only `toD` and `subjectLine`, with *"A and D have a public connection: {edge}. Write as a re-connection; no intro is needed."*
- **Company paths:** `toB` asks B for an internal intro to a colleague, and must not claim B knows D personally.
- **`tone`** from `POST /api/messages`: "casual" or "formal" is added as one line to the prompt.
- **No style samples** (style matching is P1, or none were found): drop that line.

### After generation

- **Check claims in code:** every proper noun in the output must appear in the prompt's inputs. If one doesn't, regenerate once with "Do not mention: {words}"; if it still fails, emit the message with `flagged` set, and the UI highlights those words for review.
- **UI:** each message gets a copy button and a regenerate button (`POST /api/messages` with a tone option), and the text is editable inline.
- **Send (P1):** builds a `mailto:` link with the subject and body, or opens D's profile URL so the user can paste the message. **Bridge never sends anything on the user's behalf.**

```ts
const COMMON_CAPS = new Set(["I", "Hi", "Hey", "Hello", "Thanks", "Thank", "Best", "Cheers",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
  "LinkedIn", "Instagram", "TikTok", "YouTube", "Twitter", "X", "Zoom", "Google", "Gmail"]);

export function unknownProperNouns(m: Messages, inputs: string): string[] {
  const allowed = new Set(tok(norm(inputs)));
  const text = [m.toB, m.forwardable, m.toC, m.toD, m.subjectLine].filter(Boolean).join("\n");
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
    sentence.split(/\s+/).forEach((w, i) => {
      const clean = w.replace(/[^\p{L}\p{N}'@-]/gu, "");
      if (i === 0 || !/^\p{Lu}/u.test(clean) || COMMON_CAPS.has(clean)) return;
      if (!allowed.has(norm(clean))) out.add(clean);
    });
  }
  return [...out];
}
```

After all three paths finish (or time out), emit `run.completed`.
