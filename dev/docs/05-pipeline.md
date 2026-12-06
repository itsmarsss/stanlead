# 05 · Pipeline

The research and writing engine, spec **v3 (recognition flow)**. Every prompt lives in `lib/prompts/<name>.ts` and exports `{ build(input): string, schema: ZodType }`.

- **Phase 1 · research** (`POST /api/run`): `profile` → `spec` → `targets` → `orbit`. It streams people onto the screen and ends with `research.done`. **The user taps people they know while it runs.**
- **Phase 2 · paths** (`POST /api/run/:id/paths`, when the user presses **Find my path**): `notes` → `rank` → `messages`, or `fallback` when there's no path. It can run again after more taps.

Contents:
- [Runner](#runner-librunnerts)
- [LLM wrapper](#llm-wrapper-libllmts)
- [Web search](#web-search-libsearchts)
- [LinkedIn search results](#linkedin-search-results-liblinkedints)
- [Page reading](#page-reading-libfetchpagets)
- [Quote verification](#quote-verification-libverifyts)
- [Step 1 · Profile and link-in-bio pivot](#step-1--profile-and-link-in-bio-pivot-1-profilets)
- [Step 2 · Target spec](#step-2--target-spec-2-spects)
- [Step 3 · Targets](#step-3--targets-3-targetsts)
- [Step 4 · Orbit research](#step-4--orbit-research-4-orbitts)
- [People index](#people-index-libpeoplets)
- [Know taps and voice notes](#know-taps-and-voice-notes)
- [Step 5 · Notes](#step-5--notes-5-notests)
- [Step 6 · Rank](#step-6--rank-6-rankts)
- [Graph](#graph-libgraphts)
- [Scoring](#scoring-libscorets)
- [Step 7 · Messages and things to talk about](#step-7--messages-and-things-to-talk-about-7-messagests)
- [Step 8 · Earn a link](#step-8--earn-a-link-8-fallbackts)

---

## Runner (`lib/runner.ts`)

### Step contract

```ts
type StepCtx = {
  run: RunHandle;
  snap: RunSnapshot;
  signal: AbortSignal;                      // phase abort + step timeout, combined
  progress(msg: string, url?: string): void;   // emits step.progress
  bumpStats(d: Partial<RunStats>): void;        // honesty counter; emits `stats` at most every 500 ms
};

type Step = {
  id: StepId;
  label: string;          // shown in the feed, e.g. "Mapping who's around them"
  timeoutMs: number;
  run(ctx: StepCtx): Promise<void>;
};
```

**Rule for every step:** write results into `snap` (and emit events) **as they arrive**, not at the end. When a step times out or research is stopped, the run carries on with whatever is already in `snap`. There is no separate fallback code path.

Every network helper (`llm`, `search`, `fetchPage`) takes `signal`, so an abort unwinds within about a second.

### Execution

```ts
export const PHASE1: Step[] = [profile, spec, targets, orbit];
export const PHASE2: Step[] = [notes, rank, messages, fallback];   // messages and fallback each no-op when not applicable

export async function phase1(h: RunHandle) {
  h.phase = 1;
  h.snap.status = "researching";
  h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 1 });
  for (const step of PHASE1) {
    if (h.research.signal.aborted) break;           // the user pressed Find my path early
    await runStep(h, step, h.research.signal);
    db.saveSnapshot(h.snap);
  }
  h.snap.status = "ready";
  h.emit({ type: "research.done", stats: h.snap.stats });
  db.saveSnapshot(h.snap);
}

export async function phase2(h: RunHandle, opts: { focusD?: string } = {}) {
  if (h.snap.status === "researching") { h.research.abort(); await h.phase1Done; }
  h.phase = 2;
  h.snap.status = "ranking";
  h.snap.focusD = opts.focusD ?? h.snap.focusD;
  h.emit({ type: "run.started", runId: h.snap.id, replay: false, phase: 2 });
  const never = new AbortController().signal;       // phase 2 isn't cancellable from the UI
  for (const step of PHASE2) { await runStep(h, step, never); db.saveSnapshot(h.snap); }
  h.snap.status = "completed";
  h.emit({ type: "run.completed" });
  db.saveSnapshot(h.snap);
}

async function runStep(h: RunHandle, step: Step, phaseSignal: AbortSignal) {
  const t0 = Date.now();
  const signal = AbortSignal.any([phaseSignal, AbortSignal.timeout(step.timeoutMs)]);
  h.emit({ type: "step.started", step: step.id, label: step.label });
  let partial = false;
  try {
    await step.run(makeCtx(h, step, signal));
  } catch (err) {
    if (signal.aborted) partial = true;                       // timeout or research stopped: keep what we have
    else if (isFatal(err)) {
      h.snap.status = "failed";
      h.emit({ type: "error", step: step.id, message: String(err), recoverable: false });
      throw err;
    } else h.emit({ type: "error", step: step.id, message: String(err), recoverable: true });
  }
  const ms = Date.now() - t0;
  h.snap.stepTimings[step.id] = ms;
  h.emit({ type: "step.completed", step: step.id, summary: summarize(step.id, h.snap), ms, partial });
}
```

- `h.research` is the phase-1 `AbortController`; `h.phase1Done` is a promise that resolves when `phase1` returns.
- `isFatal(err)`: OpenRouter 401 or 402, or a body saying credits are exhausted. Everything else is recoverable.
- Phase 2 can run several times on one run (the user taps more people and presses Find my path again). `seq` keeps counting across all phases.

### Headless runs

`createRun(profile, goal)` returns a `RunHandle` with no HTTP subscriber. `scripts/run-cli.ts` subscribes, prints events, and can tap people by name, so a whole run can be driven from the terminal: `pnpm cli --goal "…" --about "…" --know "Jordan Park"`.

### Shared concurrency pools (`lib/limits.ts`)

```ts
import pLimit from "p-limit";
export const pools = { search: pLimit(5), page: pLimit(6), llmFast: pLimit(8), llmStrong: pLimit(3) };
```

The pools are process-wide, so two runs at once share them. That's fine, because replays make no network calls.

---

## LLM wrapper (`lib/llm.ts`)

- Sends `response_format: { type: "json_object" }` where the model supports it, and always adds "Return only JSON" to the prompt.
- Validates every response with the prompt's zod schema. On a parse or validation failure, it retries once with the error appended. If that also fails, it returns `null` and the caller skips that item.
- Logs model, tokens, time and cache hit per call as `debug` events.
- Two tiers set by env (`MODEL_FAST`, `MODEL_STRONG`). Never hard-code a model id.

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

- `callOpenRouter` = the `openai` SDK with `baseURL: "https://openrouter.ai/api/v1"`, plus headers `HTTP-Referer: <PUBLIC_BASE_URL>` and `X-Title: StanLead`.
- `stripFences` removes ```` ```json ```` fences; some models add them even in JSON mode.
- **Never cache `null`.** A failure must not be replayed as if it were a result.
- `temperature: 0` for extraction and scoring, so cached and fresh outputs agree.
- `llmVision` (P1, the mutuals screenshot booster) is the same wrapper with an `images: string[]` (data URLs) option. With images it uses `MODEL_VISION` (the strong pool and timeout) and sends the prompt plus `image_url` parts. **A vision call is never cached** (neither read nor written), so the image and anything keyed on it never reach the disk (D29).

---

## Web search (`lib/search.ts`)

```ts
type SearchResult = {
  url: string; title: string; snippet: string; publishedDate?: string;
  provider: string; snippetOnly: boolean;   // true for SNIPPET_ONLY_DOMAINS (linkedin.com): never fetch
};
export async function search(q: string, n = 5, signal?: AbortSignal): Promise<SearchResult[]>
```

| Provider | Request | Maps to `SearchResult` |
|---|---|---|
| Exa | `POST https://api.exa.ai/search` with `{ query, type: "auto", numResults: n, objective?, includeDomains?, contents: { highlights: true } }`, header `x-api-key` (`SEARCH_API_KEY`, or `EXA_API_KEY`) | `results[].{url, title, highlights→snippet (joined with " … "), publishedDate}` |
| Tavily | `POST https://api.tavily.com/search` with `{ query, max_results: n, search_depth: "basic", include_domains? }`, header `Authorization: Bearer <key>` | `results[].{url, title, content→snippet, published_date}` |
| Brave | `GET https://api.search.brave.com/res/v1/web/search?q=…&count=n`, header `X-Subscription-Token` | `web.results[].{url, title, description→snippet, page_age}` |

- **Exa `objective`** (build-with-exa guidance): every pipeline search passes the goal it serves (which pages should rank first, which to exclude, what to pull), built in `lib/objectives.ts`. It's part of Exa's cache key. `numResults` (the page caps) and `includeDomains` (only for explicit `site:` queries) are deliberate; no `category`, no date or freshness filters.
- **`site:` operators:** queries may contain `site:linkedin.com/in`. Brave understands `site:` natively. For Exa and Tavily, strip the token from the query, pass the domain as `includeDomains` / `include_domains`, and filter results to URLs that contain the path part (`/in/`).
- **Cache key:** `search:{provider}:{q}:{n}`, with the query lowercased and whitespace collapsed.
- **Fallback:** on 429, 402 or 5xx from the primary (after 2 retries with 0.5 s then 1.5 s backoff), answer from `SEARCH_FALLBACK`. Two such failures in a row open a circuit breaker: the fallback answers for 60 s, then one probe (no retries) tries the primary and closes or re-opens it. A primary cache hit always answers first. State changes are `debug` events (07 § Hosting, Search breaker).
- **Blocked domains** (`BLOCK_DOMAINS`): pinterest.*, quora.com, and search engines' own pages are dropped. People-data brokers (RocketReach, ZoomInfo, Spokeo …; `DATA_BROKERS` in `lib/search.ts`) are always dropped, including from cached results (D31).
- **Snippet-only domains** (`SNIPPET_ONLY_DOMAINS`, default `linkedin.com`): kept, marked `snippetOnly: true`, and **never fetched** (D17).
- **URL canonicalisation:** strip `utm_*`, `ref`, `fbclid` and the `#fragment`; force https; remove a trailing slash. The canonical URL is the key for de-duplication and for the page cache.

---

## LinkedIn search results (`lib/linkedin.ts`)

LinkedIn profiles are the best public evidence of "who holds this role at this org", and search engines show their titles publicly. **We read the search result only. We never request a linkedin.com page.**

```ts
// "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn"
// "Maya Lee – Glow Recipe | LinkedIn"
// "Maya Lee - Creator Partnerships at Glow Recipe | LinkedIn"
export function parseLinkedInTitle(title: string): { name: string; headline?: string; org?: string } | null {
  const t = title.replace(/\s*\|\s*LinkedIn.*$/i, "").trim();
  const parts = t.split(/\s+[-–—]\s+/);
  const name = cleanName(parts[0] ?? "");   // drops trailing credentials (", MBA", ", CPA, CA"), keeps Jr/Sr/II/III, title-cases all-lowercase names
  if (!/^\S+\s+\S+/.test(name) || name.length > 60) return null;      // need at least first + last name
  if (parts.length === 1) return { name };
  if (parts.length === 2) {
    const m = parts[1].match(/^(.*)\s+at\s+(.*)$/i);
    return m ? { name, headline: m[1].trim(), org: m[2].trim() } : { name, org: parts[1].trim() };
  }
  return { name, headline: parts.slice(1, -1).join(" - ").trim(), org: parts.at(-1)!.trim() };
}
```

- The evidence quote is the result title. It's verified against `title + "\n" + snippet` (the same `verifyQuote` check as every other source).
- The source chip reads **"LinkedIn · search result"**. Its link goes to the profile URL without a text fragment; opening it is the user's choice.
- Unit tests: the three title shapes above, a title with no org, a company page title (`Glow Recipe | LinkedIn` → `null`), a single-name title → `null`.
- **`@` reads like `at`** ("VP, Managing Director @ Cossette / Executive Leader / …" → org Cossette), and a spaced ` / ` separates headline segments like `|`. **A place is never the org** (D41 follow-up): an org slot that reads "… Area", "Greater …", "…, ON" (a province or state code after a comma), or "Canada", "United States", "Ontario" (alone or after a comma) is returned as `location` (additive) instead, also when it is the last " - " part ("Name - Role @ Acme - Toronto, ON"). "Bank of Canada" and "Government of Ontario" stay orgs. The 60-character cap, the tagline guard and credential stripping apply as before.
- **"Role, Org" and "Org Role"** (live round 4). "Director of Brand Marketing, cocokind" → org cocokind: the last comma segment is the org when the part before it reads like a role and the segment isn't a credential ("…, MBA"), a place ("…, Toronto, ON", "…, Canada") or a job area ("VP, Product"); a trailing "Inc." keeps the segment before it. "Naturium Influencer Marketing Manager" → org Naturium, headline "Influencer Marketing Manager", only when the first 1–3 words are one of the optional `knownOrgs` (third argument; step 3 passes the spec's example orgs and named targets' orgs, compared with `normOrg`) and the rest reads like a role. An unknown leading word is never guessed to be an org.
- `knownOrgIn(text, knownOrgs)` finds the earliest known org the text names as a whole phrase (normOrg words), returned in the spec's spelling; a one-word org must match a capitalised word or its exact spelling ("well versed" never names Versed). `snippetHeadline(snippet)` is the part of a search snippet before the first `## ` section, minus "ex-" / "former" / "Prev." clauses, so a past employer is never read as the org.

---

## Page reading (`lib/fetchPage.ts`)

```ts
type Page = {
  url: string; title: string; text: string; date: string | "unknown";
  domain: string; via: "direct" | "jina" | "snippet";
  links: string[];          // absolute hrefs from the raw DOM (first 200); used by the link-in-bio pivot
  ownText?: string;         // whole body text with every short line; only with { keepShort: true } (step 1, A's own pages)
};
export async function fetchPage(url: string, fallbackSnippet?: string, signal?: AbortSignal): Promise<Page | null>
```

1. **Cache:** `page:{canonicalUrl}`. A hit returns immediately.
2. **Snippet-only domains** (linkedin.com): never fetched. Return `{ text: fallbackSnippet, via: "snippet" }`, or `null` if there's no snippet.
3. **Blocked hosts** (`isBlocked`: `BLOCK_DOMAINS`, data brokers per D31, search-engine pages): never requested; return `null` (not cached, it's a rule, not a failure).
4. If the domain is in `JINA_DOMAINS` (x.com, twitter.com, instagram.com, tiktok.com, youtube.com), skip the direct fetch: Jina starts at once.
5. **Direct fetch:** browser-like `User-Agent`, `Accept: text/html`, follow redirects by hand, **5 s to the final headers, 8 s in all**. Read the body with a **2 MB cap**. Reject anything that isn't `text/html` or `text/plain`; PDFs are skipped.
6. **Parse:** `jsdom` + `@mozilla/readability`. First a line break goes inside every block element (`p`, `h1`–`h6`, `li`, `td`, `div`, …; `separateBlocks`), because `textContent` joins siblings with nothing between them and a team card read as "Jamal HaymourCRO" (D42). If Readability returns `null` or under 300 characters, use `document.body.textContent`. **Before Readability runs,** collect `links` (`a[href]`, made absolute) and the **date**, in this order: the search API's published date → `<meta property="article:published_time">` → JSON-LD `datePublished` → `<time datetime>` → `"unknown"`.
7. **Jina, hedged (D37):** `GET https://r.jina.ai/{url}` returns markdown (links stay inline as `[text](url)`, which is enough for the pivot). It starts **3 s** after the direct fetch, or at once if the direct fetch fails or gives under 300 characters. The **first body of 300+ characters wins** (direct and Jina are equal; whichever lands first) and the other request is aborted.
8. **Per-page deadline: 10 s.** If neither has a good body by then, both are aborted and the read goes to step 9. The read also resolves `null` at once when `signal` aborts, even if a request ignores its signal, so a slow host never holds a page slot or the step.
9. **Last resort:** if `fallbackSnippet` has at least 200 characters, use it with `via: "snippet"`.
10. **Clean:** collapse whitespace; remove boilerplate (lines under 25 characters that repeat 3 or more times); cap at **12,000 characters**. For longer pages, keep the first 8,000 plus a 4,000-character window around the first mention of a focal name (pass `focal?: string[]` in options).
   - **`keepShort` (A's own pages, step 1 only):** the page also gets `ownText`, the whole body text (not Readability's article) cleaned without dropping short lines; for a Jina body it is the same markdown. Readability keeps a Stan Store's product grid and drops the bio above it, and a creator's short lines are writing, not a menu. `text` is identical with or without the flag, so every other step and the eval see the same page. Same cache entry: a cached page without `ownText` is read again for `keepShort` and cached with both.
11. **Cache** the page. Cache failures (including a deadline with no snippet) as `{ failed: true }` for **1 hour only**, and a snippet stand-in for 1 hour too, so the real page is retried. A read cut short by `signal` (step timeout, Find my path) is not cached at all.

---

## Quote verification (`lib/verify.ts`)

The most important code in the project. Unchanged from v2 except D35 (no bare surnames) and D42 (the author's own page). Unit tests in [07 § Unit tests](07-cache-ops-testing.md#unit-tests-vitest).

**Every edge passes this check in code before it's stored, emitted or shown:**

1. Normalise the quote and the page text: lowercase, convert curly quotes and dashes to plain ones, strip accents, collapse whitespace.
2. Reject quotes under 20 characters.
3. Accept if the quote is an exact substring of the page.
4. Otherwise accept if at least 90% of the quote's tokens appear, in order, within a single 400-character window.
5. Otherwise drop the edge and record it as rejected.
6. Both people must appear on the page by name (the full name, "first last" without a middle name, the initial form "F. Last", or a known alias or handle; a bare surname or first name does not count, D35), **within 600 characters of where the quote matched**.
7. **The author's own page (D42).** Step 6 has one exception, for person `a` only, and only when code has shown that `a` wrote the page (`pageAuthorMatch`, below): if `a`'s name is missing or far, the quote still passes when it is `a` speaking in the first person ("I", "me", "my", "we" and contractions), carries no other voice (no double quotes, no "says"/"said") and names `b` inside the quote itself. The edge records `authorMatch`. Either end of a link may be the author (D42 follow-up): step 4 calls `acceptEdge` with the author as `a`, so on the other person's own post the focal person must be named inside the quote, and the edge is stored **from the author** (the eval re-derives the match for an edge's `from`).
8. **Short quotes are widened, not loosened.** Before step 2 rejects a quote, step 4 tries `widenQuote(fragment, page.text, ends)` (pure, `lib/verify.ts`): the shortest run of whole sentences on the page (split as for `displayQuote`: `. ! ?` and newlines) that contains the fragment verbatim after normalising, names **both** ends in full (`findName`, D35: never a bare surname) and is at most 320 characters. A one-word fragment is never widened. If such a run exists, it replaces the quote and the **unchanged** `acceptEdge` checks it (the org ring: the unchanged `orgEvidenceOk`); otherwise the original quote is rejected as `quote_too_short` with its detail, as before. A linked run stays inside one line or paragraph, so a roster (one name per line) never becomes a link; an org-ring run may span lines and must name the target and the person, with the org still within 600 characters. An edge accepted this way stores `quoteWidened: true` (additive; also on `orgEvidence`), and `evidenceQuote` is the widened text, so the eval re-runs `acceptEdge` on exactly that. Live, run `r_c8761d1d3fe9` ("Get featured in a MrBeast video"): 9 of 12 rejections were bare names from a LinkedIn "BEAST TEAM" roster; replayed from the cached snippet, all 9 widen to a roster run naming Kyle Rohrmann and the person and pass `orgEvidenceOk` (org-ring entries, not links). The orbit prompt now asks for "the whole sentence that proves it, at least 8 words, as it appears on the page".

**`pageAuthorMatch(page, person)`** returns `"handle"`, `"byline"` or `null`:

| Match | When |
|---|---|
| `handle` | the URL's handle is one of the person's known handles. URL handles: LinkedIn `/in/<slug>` and `/posts/<slug>_…`, `handleFromUrl` profiles (x, Instagram, TikTok, YouTube `@h`, Threads, …), `<h>.medium.com`, `<h>.substack.com`, `<h>.kit.com`, `<h>.ck.page`, `<h>.beehiiv.com`, `medium.com/@h`, `bsky.app/profile/<h>`. Known handles: `person.handles`, plus a LinkedIn `/in/` slug from `person.urls` only if it is spelled from their name (`firstlast`, `lastfirst`, `flast`, `firstl`, optional `-1a2b` suffix), so a profile where someone else mentioned them never counts |
| `byline` | the full name (D35 forms, never a bare surname) as "by {name}" in the title, ending there or at a separator; a LinkedIn profile result's title names them (`parseLinkedInTitle`); a LinkedIn post result's title is "{name} on LinkedIn: …", "{name}'s Post" or "… \| {name}"; or, among the first six lines of the text (`textByline`), "By {name}", or a line that is only the full name followed by a date line ("Mike Arnone" / "June 2, 2026", also "2026-06-02" or "5 min read"), as Kit, Substack and Medium print a byline |
| `handle` (spelled) | checked after `byline`: the URL's own handle (as above), or a personal domain's name (`anthonywolfwriter.com`, `name.co.uk`; never a subdomain of another site), is spelled from the full name: `firstlast`, `lastfirst` or every name part joined, at least 6 letters (`anthonylwolf.medium.com` for Anthony L. Wolf, `linkedin.com/posts/zachary-letter-0769b893_…`). Never `flast`, a first name or a surname alone (D42 follow-up) |
| `null` | always on team, people, staff, about, company or directory pages (`isTeamPage`, by path segment or title) and listing pages (`/search`, `/tag/`, `/topics/`, `/category/`, `/hashtag/`, …), and whenever neither row matches |

LinkedIn is still never fetched (rule 6): the handle comes from the result URL, the title from the result, the text from the snippet.

```ts
export function norm(s: string): string {
  return s
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/ /g, " ")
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
  const qt = tok(q);
  const anchor = qt.reduce((a, b) => (b.length > a.length ? b : a), "");
  for (let i = p.indexOf(anchor); i >= 0; i = p.indexOf(anchor, i + 1)) {
    const wt = tok(p.slice(Math.max(0, i - 200), i + 200));
    let j = 0, hit = 0;
    for (const t of qt) { const k = wt.indexOf(t, j); if (k >= 0) { hit++; j = k + 1; } }
    if (hit / qt.length >= 0.9) return { ok: true, how: "fuzzy", at: i };
  }
  return { ok: false, how: "none" };
}

/** Position of the name (or an alias / handle / "F. Last" form) nearest to `near`, or -1. */
export function findName(name: string, aliases: string[], pageText: string, near = 0): number {
  const p = norm(pageText);
  const variants = [name, ...aliases].filter(Boolean).map(norm);
  variants.push(...nameForms(norm(name)));   // "first last" (no middle name), "f. last"; never a bare surname (D35)
  let best = -1;
  for (const v of variants) {
    const re = new RegExp(`(^|[^a-z0-9@])${escapeRe(v)}([^a-z0-9]|$)`, "g");
    for (const m of p.matchAll(re)) {
      if (best < 0 || Math.abs(m.index! - near) < Math.abs(best - near)) best = m.index!;
    }
  }
  return best;
}

type NameRef = { name: string; aliases: string[] };

// `author` (D42) is set only from pageAuthorMatch(page, a); see step 7. Without it, exactly this:
export function acceptEdge(quote: string, a: NameRef, b: NameRef, pageText: string, author?: AuthorMatch | null):
  { ok: true; at: number; authorMatch?: AuthorMatch } | { ok: false; reason: RejectedEdge["reason"] } {
  if (norm(a.name) === norm(b.name)) return { ok: false, reason: "self_edge" };
  if (norm(quote).length < 20) return { ok: false, reason: "quote_too_short" };
  const v = verifyQuote(quote, pageText);
  if (!v.ok) return { ok: false, reason: "quote_not_found" };
  const pa = findName(a.name, a.aliases, pageText, v.at);
  const pb = findName(b.name, b.aliases, pageText, v.at);
  if (pa < 0 || pb < 0) return { ok: false, reason: "name_missing" };
  if (Math.abs(pa - v.at!) > 600 || Math.abs(pb - v.at!) > 600) return { ok: false, reason: "names_far_from_quote" };
  return { ok: true, at: v.at! };
}
```

Every rejection is pushed to `snap.rejected` and counted in `stats.edgesRejected`.

**Rejection detail.** Each rejection also carries `detail`, a plain-English reason of at most ~20 words from `explainReject(reason, quote, pageText, a, b)` (pure, no model calls; `reject()` in `lib/steps/shared.ts` fills it from the page text and the two ends the check saw). It only explains; it never changes what passes.

| Reason | Detail |
|---|---|
| `name_missing` | a run of page words within 2 edits per word of the missing full name (0 for 1-3 letters, 1 for 4-5, 2 from 6; nearest the quote on ties): "the page spells the name 'Paul Nuhort', not Neuhart; we don't guess". Else "the page never names X"; with both names near, "the quote never names X" (a roster line) |
| `names_far_from_quote` | "the page names X, but 900 characters away from the quote" (rounded to 10) |
| `quote_not_found` | "that sentence isn't on the page" |
| `quote_too_short` | "the quote is too short to check (under 20 characters)" |
| `not_about_a` | "the page doesn't mention your org, handle or links" |
| `target_no_org` | "no org on the page to tell X from namesakes" |
| `self_edge` | "both ends are the same person" |

With no page text, or a sentence over 20 words, it falls back to the short code label (`REJECT_LABEL`). Older runs have no `detail`. The Text StanLead result adds one line when there are rejections: "I threw out N links I couldn't prove, e.g. {detail}."

---

## Step 1 · Profile and link-in-bio pivot (`1-profile.ts`)

**Timeout 8 s.** Input: `Profile { name, about?, links[] }` and the goal. With no name given (D48: a goal plus one link) the run's name is the placeholder `"You"` until step 1 reads one (1a).

1. Fetch A's links (at most 3, in parallel).
2. **Link-in-bio pivot:** if a link is on a link-in-bio domain (`stan.store`, `linktr.ee`, `beacons.ai`, `bio.link`, `lnk.bio`, `solo.to`, `hoo.be`), also read its `links` and treat the social profiles it points to as A's.
3. **Handles from URLs** (code, not the LLM): `instagram.com/<h>`, `tiktok.com/@<h>`, `youtube.com/@<h>`, `x.com/<h>`, `twitter.com/<h>`, `threads.net/@<h>`, `twitch.tv/<h>`, `github.com/<h>`, `<h>.substack.com`, `stan.store/<h>`, `linktr.ee/<h>`. Skip reserved paths (`p`, `reel`, `reels`, `explore`, `watch`, `channel`, `c`, `user`, `home`, `share`, `intent`, `hashtag`). Store as `@h`.
1a. **A's name from A's pages (D48, `nameFromPages` / `verifiedName` in `lib/handles.ts`, pure):** only when the name is missing or the `"You"` placeholder. In code first, from page titles, best kind first: a Stan Store (`Name (@h) | Stan`), a link-in-bio page (`Name | Linktree`, Beacons; Linktree's "Selena Gomez Songs, Instagram & Twitter Links" is cut at the comma and the first non-name word), a profile on a known platform (`Name (@h) • Instagram photos and videos`, `Name (@h) | TikTok`, `Name - YouTube`), then a personal site's title. A name is 2–4 capitalised words with no brand or page words (Co, Studio, Beauty, Podcast, Official, …). Outside Stan it must share a word with the handle; on a personal site only the words that are in the host count (`Paul Graham Essays` on paulgraham.com is "Paul Graham"), so a business site's title is not a name. A's own pages are read first, so a store behind them is checked against that name (4a); a store under no name gives its own display name. Else the profile prompt is asked for `name` (the line `"name": "their full name exactly as written on these pages…"` and `USER: (no name given)`, only in this case), and the reply's name is kept only if it is written on one of A's pages (text or title). The name replaces `"You"` in `snap.profile.name` and `snap.people.a.name` (not an alias of itself) and the feed says "Reading your page… you're {Name}". A name A typed is never replaced. A replay takes the name from the source's `people.a`. With no name read the run goes on as "You": the A-side search skips one-word names, the store check has nothing to contradict, and `messagesInput` gives `aName: ""` (never "You" in a message someone else reads; the lint's `a_name` rule and the invented-claim names skip an empty name). Known limits: a brand whose title shares a word with its handle ("Morning Brew" at morningbrewdaily) reads as a name; a personal site on initials (jvns.ca) needs the model.
4. **Booking URL:** A's first `stan.store/<h>` link, else the first `calendly.com` or `cal.com` link, else none. This is the "Book a call" button on the Path Card.
4a. **Whose store is it (D44 follow-up, `storeOwner`, code):** before anything on a Stan Store is used, code checks it is A's. It is when the store's display name (page title `Name (@h) | Stan`) is A's name (the same `normName` of two or more words, or A's whole name inside it: "Erin" in "Erin Tremont Coaching"), when A's about line names the handle, when one of A's other links (not a link-in-bio page, not the store's own links) has the handle, or when the handle is A's name spelled out (`firstlast`, `lastfirst`). With no name for A (Text StanLead's "You") or none on the store there is nothing to contradict, so it is used. Otherwise the store is **someone else's**: it is dropped from the pages (the model never sees it), and its URLs from A's links, so no offers, samples, alias, handle, booking link or platforms come from it. A `debug` event (`kind: "page"`, tag `profile:not-own`, note "Link stan.store/h looks like someone else's page (name mismatch); ignored") and a `step.progress` line ("stan.store/h looks like Erin Tremont's page, not yours; skipped") say why. Known limit: a store under a brand name ("Glow Studio") with a handle not spelled from A's name and not in A's about or other links is treated as someone else's; A can name the handle in the about line.
4b. **Stan Store offers (D44):** when one of A's links, or a link on A's link-in-bio page, is a `stan.store/<h>` storefront, read that page too (if it isn't one of A's links, it is fetched after the link-in-bio page with a 3 s budget, so the profile call still answers inside 8 s). `parseStorefront` (`lib/handles.ts`, pure) reads it in code. fetchPage keeps text and links, not HTML, so the parse works on those: every product card links to `stan.store/<h>/p/<slug>`, and the slug is the title as first written (lower case, letters and digits, `-` for spaces, sometimes a random suffix like `-fx59873h`). Code finds each slug's letters in the page text and takes the exact text span (the whole line, when fetchPage kept the card on its own line) as the title. A card whose slug was renamed is found by layout instead: a line of prices with its title one line up, or two lines up when the line between (the description) is longer. The price is the first of the run of prices that ends the card (`$17$27`: sale, then regular; a "$20,000 PER MONTH" in the description is not it). The kind (`digital product | coaching | course | community | membership | event | freebie`) comes from keywords in the title, then the description. The display name comes from the page title (`Name (@h) | Stan`) and becomes an alias when it differs from A's name. Template cards ("Get My [Template/eBook/Course] Now!") are skipped. At most 8 offers, in page order, but the first of each kind always makes it. The offers and audience also reach the Path Card's media kit (`creator`, D45).
   - **Nothing invented:** before anything is stored, `offersOnPages` keeps an offer only if its title is in one of A's page texts (case and spacing aside), and its price only if that page shows it. Offers code read are written to `normalized.offers` right away, before the model call.
   - The profile prompt (below) gets the store's offers and asks for **missed offers** (up to 5, copied verbatim) and **`audience`**, one line on who the offers are for. These lines are added only when there is a Stan Store; otherwise the prompt is byte-for-byte what it was. The model's offers go through the same substring check and are merged after code's (duplicates by title dropped).
5. One fast-model call (`prompts/profile.ts`):

```
You summarise who the user is and what they want, from their own words and pages.
USER: {profile.name}
ABOUT (their one line): {profile.about or "none"}
GOAL (their words): {goal}
PAGES THEY LINKED:
--- {url} ---
{text}

Return JSON:
{
  "aboutA": "<= 60 words: who they are, their audience or role, their level",
  "goal": { "intent": "one sentence", "domain": "e.g. creator brand deals", "constraints": ["e.g. based in Canada"] },
  "aliases": ["other names they go by on these pages: channel names, short names"],
  "orgs": ["organisations they belong or belonged to"],
  "styleSamples": ["up to 5 passages THEY wrote, copied verbatim, each <= 400 chars"],
  "schools": ["schools or universities they attend or attended"],
  "locations": ["cities or regions they are based in, e.g. Toronto"],
  "platforms": ["platforms they publish on, e.g. YouTube, TikTok, Instagram, podcast, newsletter"],
  "topics": ["up to 5 short topics of their work or niche, e.g. oily skin, skincare reviews"]
}
Use only what the pages and the user's words say. Leave unknown fields empty.
```

The four world fields (D39) are optional in the schema, so an older reply still parses. They feed lead affinity (Step 4 → Lead affinity).

5a. **`isCreator` is decided in code (D45 follow-up, `isCreatorOf`), not asked of the model** (the schema keeps it optional so an older reply parses; it is ignored). Live, a Waterloo CS student with only a GitHub link came back `true`. A is a creator only when (1) A's own links (step 1's own set: A's links and those on A's link-in-bio page, someone else's store excluded) include a link-in-bio page or Stan Store (the domains in item 2) or a profile handle on a content platform (YouTube, TikTok, Instagram, Twitch, Substack; GitHub, X and Medium don't count alone) **and** (2) A's about line, the goal or the model's `aboutA` mentions an audience, followers, subscribers, content, being a creator or influencer, a brand deal or a sponsor. Written with the handles (before the model call: about and goal only) and again after it (with `aboutA`). Downstream, only the A-side handle search reads it (§ A-side suggestions: `"{best handle}"` for creators).
5b. **A's schools as A's own places (D39 follow-up 2, `seedSchools`):** each school the model lists that A's about line or one of A's pages names (by its own words or the alias table in § Shared places) goes into `snap.places.found.a` as `{ name, type: "school", quote: <that line, ≤ 300 chars>, url: "", fromProfile: true }`. This is A's own data, labelled, never a public quote; it lets a target's checked place that names the school become shared ground (§ Shared places).

6. Run `verifyQuote` on each style sample against its page; drop the ones that fail. Only A's real writing is used as a style example.
6b. **Writing samples from code (D38 follow-up).** Your voice only works with samples, and the model alone often found none: a store's bio is dropped by Readability and Instagram or YouTube pages are JS shells. Step 1 reads A's links and the store with `keepShort` and takes, in code (`lib/handles.ts`, pure), from `ownText`:
   - **Stan Store** (`storeSamples`): the bio (the line under the display name) and every other block's description, in any person: it is the creator's own copy. Titles, prices, the display name, lines written twice (each button is) and Stan's template text are skipped.
   - **A's other pages** (`firstPersonPassages`): passages of 1–3 whole sentences from one line, in the first person ("I", "my", "we", "our" and contractions; "US" in capitals isn't "us").
   - **A's newsletter** (`newsletterIndex`, `postLinks`): when A's own URLs include `<h>.substack.com`, a `*.beehiiv.com` publication or a Medium profile, the first 2 posts of that publication, from post links A gave or else from its post list (`<h>.substack.com/archive`, one extra read; a Substack home shows a subscribe page with no post links). Posts are read the default way (Readability keeps the post, not the comments) with a 2.5 s cap each, alongside the profile call, and stop with the step; first-person passages from what arrived are used. Another publication's posts (a Substack recommendation) never count.
   - Every candidate must be 40–400 characters with 5+ words and no boilerplate (cookies, privacy, terms, "all rights reserved", ©, sign in/up, "powered by", Stan's footer), no link or email, no menu (`a | b | c`), and no other voice (double quotes, "says"/"said": a testimonial is someone else talking).
   - **Selection** (`pickStyleSamples`): first-person samples first (the model's verified picks ahead of code's), then the store copy; duplicates dropped (one inside another counts); at most 4 per page and **8 in all**. Each sample keeps its page in `normalized.styleSampleSources` (`{ url, kind: "bio" | "offer" | "post" | "page" }`, same order), so the UI can say "learned from your Stan bio".
   - **Only A's own pages:** A's links, the pages A's link-in-bio pages point to, and posts of A's own newsletter. A Substack linked from any other page is never read. Bluesky profiles give no text through `fetchPage` (a JS app; null live), so they add nothing; a YouTube channel adds its first-person lines only when it is one of A's links and its text has them. LinkedIn is never fetched (rule 6) and step 1 makes no search call, so LinkedIn adds nothing.
   - Code's samples are written with the handles before the model call, so a failed or slow model still leaves samples.
When there is a Stan Store, the prompt also lists `OFFERS ALREADY READ FROM THEIR STAN STORE:` (one `- title (kind, price)` per line) after the pages, and the JSON ends with `"audience": "REQUIRED, always a string: one line, <= 20 words, who buys their offers, read from the offer titles, descriptions and bio …"` (before the offers: the order matters) and `"offers": [up to 5 products or services on their store that are NOT listed above, paid ones first: {"title","kind","price"}]`. `kind` is a plain string in the schema (code maps an unknown one by keywords), so an odd kind can't fail the whole reply.

7. Write `snap.normalized = { aboutA, goal, aliases, handles, orgs, isCreator, styleSamples, styleSampleSources?, bookingUrl, schools?, locations?, platforms?, topics?, offers?, audience?, audienceSource? }`. Seed the people index with A (name, aliases, handles).
   - **Store fields (D44, optional, additive):** `offers: { title, kind, price?, url? }[]` (url is the product page when its slug matches) and `audience` (first line of the model's answer, at most 200 characters). Written only when there is a Stan Store and they're non-empty.
   - **Audience fallback (D44 follow-up):** when there are offers and the model's audience is empty (or the model hasn't answered), code derives one line from the offers (`deriveAudience`, `lib/handles.ts`): the paid kinds and the topic words of the titles, "people who buy courses and coaching on oily skin routine" ("want" when every offer is a freebie). `audienceSource: "model" | "derived"` (additive, optional) says which.
   - **World fields (D39, optional, additive):** `schools`, `locations` and `topics` (at most 5) from the model; `platforms` is the model's list merged with the platforms read in code from the hosts of A's own links (`platformsFromUrls`: youtube.com / youtu.be → YouTube, tiktok.com, instagram.com, twitch.tv, substack.com, x.com / twitter.com → X, github.com, medium.com). Each field is written only when non-empty.

- **Events:** `step.progress` "Reading {domain}" per page (the Stan Store behind a link-in-bio page too), and "… looks like {name}'s page, not yours; skipped" for a store that isn't A's (4a).
- **If links can't be fetched:** continue with the name, the one-line about, and the goal. `aboutA` = the about line.

---

## Step 2 · Target spec (`2-spec.ts`)

**Timeout 12 s.** One strong-model call (`prompts/spec.ts`). **The key judgement is choosing reachable decision-makers, not the most famous person in the field.**

```
SYSTEM: You plan who someone should contact to reach a goal.
USER:
About the user: {aboutA}
Goal: {goal.intent} (domain: {goal.domain}; constraints: {constraints})

Return JSON:
{
  "namedTargets": [people the goal names explicitly: {"name","org","why"}],
  "roles": [3-5 job titles of people who can say yes to this goal],
  "orgTypes": [2-4 kinds of organisation],
  "exampleOrgs": [5-10 real organisations that fit, favouring mid-size ones that
                  work with people at the user's level],
  "queries": [6-10 web search queries that surface NAMED people in those roles at
              those orgs: team pages, "head of X at Y", interviews, press releases,
              whatever pages this field uses to name people. Include 2 of the form
              site:linkedin.com/in "<role>" "<org>"],
  "mustHave": [0-3 short hard constraints the goal or the user states or clearly
               implies: location, field, kind of person or org. e.g. "based in
               Canada", "works on indie games", "hosts a podcast". Never the user's
               own audience, customers or clients. [] if none],
  "prefer": [0-3 short soft signals that make a person a better fit without being
             required, e.g. "customers include women over 40". [] if none],   (only with a store, D44)
  "ties": [2 short search phrases, words joined with OR, for the public pages in
           this field that show who worked with whom. e.g. for hiring an agency:
           "case study" OR client; for research: coauthor OR lab; for creators:
           podcast OR panel OR collab],
  "why": "one sentence"
}
Rules:
- Prefer the person who makes the decision over an executive far above it.
- If the goal names a person, put them in namedTargets AND add queries for 1-2
  reachable people who decide for them (producer, guest booker, partnerships lead,
  chief of staff).
- Never invent people. Queries must be specific enough to return names.
- Organisation names are bare names, exactly as the org writes it: no notes,
  locations or comments in brackets. Leave out an org rather than annotate it.
```

- **What A sells (D44):** when `normalized.offers` or `normalized.audience` exist, two lines follow the Goal line: `What they sell (their Stan Store): {title (kind, price); …}` and `Who it is for: {audience}`, and one rule is added: "Use what they sell and who it is for to shape the plan: for a brand deal, brands whose customers match that audience and price point; for a podcast, shows whose listeners match; for a collab, creators with the same audience. That audience match goes in "prefer" (e.g. "customers include women over 40"), NEVER in mustHave: a good target whose customers differ is still a good target." and the `prefer` field is asked for. Without them the prompt is unchanged (the mustHave line's "never the user's own audience" is always there). Live (Philip Blackett's store, a wellness-podcast sponsor goal): orgTypes became "midlife and healthy aging supplement brands", "sleep and recovery wellness product companies"; mustHave included "Brand's customers include adults over 40".
- **A's audience is a preference, never a must-have (D44 follow-up 2).** Must-haves gate fit at 0.3 (D41), so an audience must-have starved runs: live, a coach's own clients became `mustHave: "customers include women founders and entrepreneurs"` and capped nearly every skincare candidate at 0.3 (1 of 3 targets). `spec.prefer?: string[]` (additive, at most 3) carries soft signals to the fit prompt instead (§ Step 3 item 9). As a safety net, `cleanSpec` moves any must-have that shares a word with A's audience terms into `prefer` (moved ones first): `audienceTerms` takes the words (4+ letters, plural `s` dropped, filler like "ready", "people", "seeking" left out) of `normalized.audience` and the offer titles, minus every word of the goal (intent, domain, constraints) and of `normalized.locations`, so "indie skincare brand" or "based in Toronto" stays a must-have even when the audience mentions skincare or Toronto. "agency experienced with B2B SaaS websites" is never touched. Live on Erin's store (1 call): `mustHave: []`, `prefer: ["customers include women founders and entrepreneurs", …]`.
- **Clean-up in code:** remove duplicate queries, keep at most 10, keep at most 2 `site:linkedin.com` queries, and make sure at least 3 queries name a specific org from `exampleOrgs`. Org names (`exampleOrgs`, `namedTargets[].org`) lose a trailing bracketed note ("Fuze (Toronto)" → "Fuze"); an org whose note says "skip" or "not" ("Cleveroad (not Canadian, skip)") is dropped. Ties are cut to 2, one wave query each.
- Emit `spec.ready`. The UI shows roles and orgs as read-only chips (editing them is cut, D21).
- **If the call fails:** retry once with the fast model. If that also fails, build a template spec from the goal (`roles = ["partnerships manager", "head of " + domain]`, `queries = [goal.intent + " partnerships manager", goal.intent + " team"]`).

---

## Step 3 · Targets (`3-targets.ts`)

**Timeout 24 s.** Turns the spec into **3 real, named targets (Ds)**, each with a source and a fit reason.

1. **Queries:** `spec.queries` plus, for each named target, `"{name}"` and `"{name}" "{org}"` (or `"{name}" interview OR podcast` when there's no org).
2. Run them all in parallel, **top 5 results each**. De-duplicate by canonical URL.
3. **LinkedIn results:** `parseLinkedInTitle(title)` → a mention `{ name, role: headline, org, url, quote: title }`, verified against title + snippet. No fetch, no LLM call. **Bare-name titles (D61):** Exa titles a profile with the name only ("alison evans adnani") and opens the snippet with `# Name` then the headline line. `linkedInTitle(title, snippet)` reads such a result as `"{Name} - {headline}"` (the headline's own " - " becomes a segment break) when the heading is the same name and the line isn't a place or a follower count; the quote is the heading and headline lines, verbatim from the snippet (`"Edna Delgado\nRecruitment Lead @Shopify 🚀"`). Before this, a bare name was under the 20-character quote minimum, so 233 of 270 cached profile results never became candidates. Any other title is used as it is.
4. **Other results:** read up to **12 pages** (6 fetches at a time) and run one fast-model call per page (`prompts/people.ts`). **Budgets (D41 follow-up):** searches run under their own 8 s window; a page **starts reading as soon as its search answers** (up to 16 before search order is known), and extraction's **10 s starts when the first page can be read**, not when the step starts, with a hard stop 14 s into the step. Once every search is in, the top 12 pages in search order are read (a read started from another result for the same url restarts with the in-order one) and reads outside them are abandoned. Pages are still applied **in search order, not arrival order** (D41): page *i*'s people go in once pages 0..*i*−1 are in. Extraction stops at the deadline, or as soon as that in-order prefix holds at least 10 pages (or all of them) and 12 people with a name and an org (or named by the goal); pages still in flight, and pages that answered past the prefix, are abandoned. At the deadline every page that answered still counts, applied in search order. (Live round 3: with one 10 s clock from the step's start, the 10 cold searches used ~7 s of it and only 3–7 pages were read; a1 ended with 0 targets. With the split, cold runs read 10–12.)

```
From this page, list real people who could match this target:
roles {spec.roles}; org types {spec.orgTypes}.
Return JSON {"people":[{"name","role","org","quote"}]}
"quote" = the exact sentence from the page naming them and their role, copied verbatim.
Only people explicitly named on the page. Return {"people":[]} if none.
PAGE ({url}):
{text}
```

5. Check each quote with `verifyQuote` and that the name is near it; drop failures.
6. **Named targets:** if a named target has no verified mention yet, take the best search result whose title or snippet contains their name. The quote is the sentence that contains it.
7. **Filters in code:** drop A, people at A's own orgs, and anyone with a one-word name. A target's org is a bare name (`targetOrg`: decoration removed by `stripOrgNoise` (D61: emoji, a "(we're hiring!)" note, a " - We're Hiring!" or other tagline tail, so "Datadog 🐶" is "Datadog"; `parseLinkedInTitle` applies the same to every org it returns), `cleanOrg`'s bracket rule from step 2, the first entry of a `;` list, at most 60 characters, else no org), so "University of Toronto (Donnelly Centre…; Department of Molecular Genetics)" becomes "University of Toronto" and the person id stays short. `parseLinkedInTitle` never returns an org over 60 characters; the text stays in the headline. When one person is mentioned twice, the candidate keeps the mention named by the goal, then one with a role, then the better-ranked search result, never the first to arrive. A mention with no org takes the first known org (`knownOrgs(spec)`: example orgs plus named targets' orgs, cleaned) that its text names (`mentionOrg` → `knownOrgIn`): for a LinkedIn result, the parsed headline and the snippet headline ("Senior Scientist at Princess Margaret Cancer Centre…"); for a page mention, its role and quote ("Assistant Professor … (Investigator, Lunenfeld-Tanenbaum Research Institute)"). Each such org emits a `debug` event tagged `targets:org-from-text`. Step 3 has no page-host → org rule (a lab site like jessalab.org names no org on its own); the known-org rule is what covers team pages. A person the goal doesn't name and who has no org is recorded in `snap.rejected` (reason `target_no_org`, from `"targets"`) and never sent to the fit call (D30).
8. Add every mention to the people index (merges spellings).
9. **Fit:** strong-model calls score the distinct people not scored yet (at most **12**, preferring named people and ones with a role, then search order, **taken one org at a time** (`byOrgTurns`, D61): the best of each org, then the second of each, so the first query's org can't fill the pool). They're split into **5 stable chunks by a hash of the person id** (D61: with bare-name LinkedIn results read a round finds 30–40 people, and 25 in 3 calls took 5.1 s against 2.0 s for 8) (`fitChunks`), each sorted by id, so the same candidates always send the same prompts (a warm cache answers them all) and adding one person changes one prompt only (D41). The prompt gets the spec's must-haves (at most 3) and each source's date when known (`prompts/fit.ts`):

```
User: {aboutA}. Goal: {goal.intent}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Score the person's OWN role: can they themselves say yes to, hire for, buy or
deliver what the goal asks? Someone only mentioned next to such a person (a guest,
customer, fan, interviewee or employee of theirs) scores at most 0.3.
MUST-HAVES (hard constraints): {spec.mustHave}.          (only when there are some)
A person who violates a must-have (by their role, org, quote or what is widely known
about their org) scores at most 0.3, and "violates" is that must-have, word for word,
named in the reason too. Otherwise "violates" is null. If you can't tell whether
they meet one, score at most 0.6.
PREFERENCES (soft signals, not requirements): {spec.prefer}.   (only when there are some)
A person who clearly matches one scores 0.1 to 0.2 higher. Not matching one, or
not being able to tell, never lowers the score, never caps it and is never a "violates".
"date" is when the source was published, when known; it is {year} now. Prefer
people whose role is current. When the source is dated more than 3 years ago, or it says
the person left the org (a former role, "previously at", "before moving on"), "outdated"
names it in a few words ("source from 2019", "left Acme in 2023") and the score is at most
0.5. Otherwise "outdated" is null.
If your reason names a mismatch (they serve much bigger clients, a different field
or level), the score reflects it: at most 0.5.
Return JSON {"scores":[{"id","fit","reason","violates","outdated"}]}; reason <= 15 words.
PEOPLE: {id, name, role, org, quote, named, date?}[]
```

`prefer` (D44 follow-up 2) is a bonus only: code applies no cap for it, and A's own audience lives there, never in the must-haves. `FitInput.prefer` reaches the prompt once step 3 passes `prefer: spec.prefer` to `fitPrompt.build` (one line in `3-targets.ts`, pending). The model only scores. Code enforces the gate: a non-null `violates` caps that person's fit at 0.3 (below the 0.5 pick line) and appends "(fails: …)" to the reason if it doesn't name the constraint. Likewise a non-null `outdated` caps fit at 0.5 (`OUTDATED_CAP`, applied in the fit schema in `lib/prompts/fit.ts`, D47) and appends "(outdated: …)" to the reason if it doesn't name it. Someone sent to a call that answered but left out of its reply scores 0; a chunk whose call failed falls back to role matching (`specFit`) for its people.

10. **Pick 3** (`choose`, a pure function of candidates, scores, spec and the goal's intent): named targets first (in the order the goal names them), then the highest fit ≥ 0.5, ties broken by search order then id, **spread across orgs (D61)**: each target already picked at an org (`sameOrg`) lowers the next candidate there by `REPEAT_PENALTY` = 0.25, so a 0.85 second at Wealthsimple loses to a 0.65 elsewhere but beats a 0.55. Never lowered: a named person, and an org the goal is about (`focusOrgs`: a named target's org, or an org whose name or first word of 4+ letters the intent or a must-have says, e.g. "a product manager at Shopify", "works on MrBeast videos"), so a named-org goal keeps all three there. With nobody else above 0.5 a second at the same org is still picked. Picks are returned named first, then by fit. `weakPicks` spreads the same way. Emit `target.found` for each, and seed the people index with each D (name, aliases, handles, org).
11. **If no target qualifies:** generate 4 queries from `exampleOrgs` (`"{org}" team OR about`, `site:linkedin.com/in "{role}" "{org}"`) and run steps 2–10 once more (`snap.retriedTargets = true`). The retry's extraction gets what's left of the 24 s step after a reserve for its fit call: round 1's measured fit time + 1.5 s (at least 4 s), or 8 s if round 1 had nobody to score; never less than 2 s. Round 1 often ends 18–22 s in (10 s extraction + an 8–12 s fit call), so stopping extraction early at 12 candidates is what leaves the retry room; when it doesn't, the retry gets the 2 s floor (LinkedIn titles, few pages) and its fit call may be cut off, in which case only the new people fall back to role matching. People the first fit call scored keep their scores and only new people are sent.
12. **If still no target qualifies (D41 follow-up):** step 3 never ends with nothing when someone was found. It emits the best-scored candidates anyway (`weakPicks`: fit above 0, highest first, ties by search order then id, at most 3), each with `weak: true` (additive) and its real fit and reason, after a "No one clearly fits yet" progress line. It also stores the pages it read, in search order, as `snap.searchSources` (`{ url, quote: the result title, date? }`, at most 8), which step 8 plans from when there's no candidate at all.

`Target = { person, fit, fitReason, sourceUrl, sourceQuote, named, weak? }`.

Targets are emitted only after scoring, so a target never appears and then disappears. Mentions stream in first as `step.progress` lines ("Found Maya Lee, Creator Partnerships at Glow Recipe").

**Determinism (D41).** Given the same cached search results, pages and model replies, step 3 picks the same targets with the same scores, whatever order the replies arrive in: search lists keep query order, pages are applied in search order, candidates are ordered by (named, has a role, search rank, id) before the cap and the fit call, fit chunks are a hash of the id, and the pick is `choose`. There is no `Math.random`; the only clock in a prompt is the year. Reading pages before search order is known doesn't change this: only the top 12 in search order are applied, and the in-order result is what's read. What still differs is a **cold run that hits the 10 s extraction timeout**: pages that didn't answer in time aren't cached (aborted reads never are), so the next run may read them and find more people. Two warm runs are identical (`lib/steps/3-targets.test.ts` shuffles arrival order with random latencies and checks targets, scores and fit prompts match).

---

## Step 4 · Orbit research (`4-orbit.ts`)

**Timeout 40 s** (up to 20 s more for a top-up, D58). Builds the **orbit**: the people around each target, each linked by a verified quote. People stream to the screen as `person.near` events, so **the user starts tapping about 30 seconds into a live run**.

### Work queue

One priority queue feeds the search, page and LLM pools. Higher numbers run first.

| Work | Priority | Page cap |
|---|---|---|
| Names the user said they know × each D (D49) | 110 | 3 per name per D, its own budget |
| Top-up for a thin D: the results its cap turned away (D58) | 105 | +6 for that D, once |
| D1 first wave (4 queries) | 100 | 10 per D, wave + leads |
| A-side suggestions (A's pages + 2–3 queries) | 90 | 8 |
| D2 first wave | 80 | (per D) |
| D3 first wave | 70 | (per D) |
| Lead-following round per D | 60 − D index | (per D) |
| Hooks prefetch per D (owned by step 7, #16) | 10 | 3 per D |

A URL is fetched once. If two focal people need the same page, it's extracted once per focal person; the LLM cache makes repeats free.

### When the step ends

40 s is an upper bound, not a wait. The step resolves as soon as the queue is idle: nothing queued and nothing running. A work item pushes its follow-up work (a search pushes one item per result, the last wave item pushes the lead round, the lead round pushes its searches) before it settles, so the queue is never idle between a search resolving and its pages being queued. A finish this way is not `partial`.

- **20 s:** each D whose first wave is still running gets its lead round queued anyway. **Top-up (D58):** each D with fewer than 3 people near it (`thinTargets`) gets, once: 6 more pages on its cap (`TOPUP_PAGES`), the results its cap had turned away so far queued first (priority 105, at most 6), a `step.progress` "Looking harder around {D}: {n people | nobody} so far" and a `debug { kind: "page", tag: "orbit:topup", note }`. When any D was topped up, the step's timeout moves back by up to 20 s (`ctx.extend`, `topUpMs`): never past `PHASE1_MAX_MS` = 84 s from the run's start (the sum of phase 1's step budgets, so the extra time is only what steps 1–3 left unused), and not at all when under 5 s would be left.
- **37 s (timeout − 3 s):** the drain: no new work starts; work already running continues. After a top-up with extra time, only the topped-up targets' wave and lead work goes on, and the drain moves to 3 s before the new end.
- **40 s (or the top-up's end):** the step signal aborts whatever is still running and the step ends `partial`.

A run that uses the whole 40 s without being `partial` was waiting on a straggler, not on an empty queue: typically a page read on the slow path (before D37 up to 18 s: 8 s direct timeout, then up to 10 s on Jina, then the snippet; now at most 10 s per page) or a model call near its 20 s timeout, with no events while it waits. `lib/steps/4-orbit.idle.test.ts` pins all three endings on a fake clock.

### First-wave queries per D (top 4 results each)

| D has an org | D has no org (e.g. a named creator) |
|---|---|
| `"{D}" "{org}"` | `"{D}"` |
| `"{D}" "{headline company}"`, only when the headline names a company that isn't the org ("Founder of Harborview Web Design") | the same |
| `site:linkedin.com/in "{org}"` (titles and snippets only, D17) | — |
| `"{D}" "{org}" {tie 1}` | `"{D}" {tie 1}` |
| `"{D}" "{org}" {tie 2}` | `"{D}" {tie 2}` |
| `"{org}" team OR about` | `"{D}" team OR company OR agency` |

`{tie 1}`, `{tie 2}` are the spec's `ties` (step 2): how people in this goal's field show they worked together. StanLead finds people for any goal, so no field is built in (D34). Without usable ties the default is `interview OR podcast OR panel OR talk` and `"worked with" OR partnered OR client OR collaborated`.

When D has an org, every query names it, or the company D's headline names as their employer (`headlineOrgs`: the last "at X" / "@ X" of each headline part, and "of X" only after founder, owner, CEO, president or partner; job-title words such as "Head of Partnerships" never count). A name alone finds namesakes (D30). A page counts as about D if it names the org or that headline company. A candidate the goal doesn't name becomes a target only if they have an org (D30).

### Names the user said they know (D49)

The cold start: a user may know nobody the orbit happens to show, so StanLead asks instead of hoping. `RunRequest.knows` (stored as `snap.knowsGiven`) lists up to 10 names. For each name of two or more words (`normName`) and each target, `knownQueries` gives, at priority 110 (above every wave and above lead affinity):

| Query | When |
|---|---|
| `"{name}" "{D org}"` | D has an org; **once per org** (targets at the same org, by `normOrg`, share the search, with the first one's objective) |
| `"{name}" "{D}"` | D has no org, or the org search found something (D58) |
| `"{name}" "{headline company}"` | D's headline names a company that isn't the org, and as above |

"Found something" (`knownFound`, D58): a result whose title or snippet names the person in full (`findName`) and the org (`pageNamesOrg`). Live (r_cbb7d407ebf7), 4 names × 3 targets ran about 22 searches and none named both; with the org search alone that is at most one per name per distinct org.

The feed says "Checking {name}, who you said you know" once per name. Each search fills a fixed slot (name, target, query), so arrival order never matters. When the last known-name search returns, `matchKnown` (`lib/boosters.ts`, pure) checks every target against every result's title and snippet, in search order then rank, with no page cap (titles and snippets cost nothing): a target whose org is proven by `proveAtOrg` or by the person's own clean LinkedIn title passing the colleague check (`linkedInColleague`) gets them in its org ring with that evidence (`knownToOrgRing`). Then the pages are read, in that same order, through the normal extraction for D (`processResult`, cap key `knows:{dId}`, 3 per name per D), so a link is stored only if it passes `acceptEdge` or the org-ring check like every other edge (rule 1); a person found this way is the same person record as any orbit person. The person's own LinkedIn results (`ownProfile`) are checked by `matchKnown` only and never read as pages, for a target or in a wave.

What counts as org proof (D49 follow-up): a **garbled title** (`garbledTitle`: a cut "…" glued to the next word, 3+ " | " after the "| LinkedIn" suffix, or the name again after a "|" or "…"; Exa sometimes runs several pages' titles together) proves nothing; only its first title (`cleanTitle`) is parsed. The person's **own profile** gives their current orgs: a clean title's org, the snippet's "### Role - Org (Current)" lines (`currentRoles`) and its headline. When those name only other orgs, no evidence about the target's org counts (`proveAtOrg` returns null; this applies to "Know anyone at {org}?" too).

The tap is the runner's (`watchGivenKnows`): when a `person.near` or `target.found` names a given person (`givenFor`: the same normalised full name, 2+ tokens, over name and aliases, as memory's `matchKnown`), `applyKnow` taps them with the given closeness (default 2) and the note as the voice note, whichever search found them, and the feed says "Tapped {name}: you said you know them". The user declared it, so paths may go through them (rule 2), and the tap is remembered like any other (D40). After the queue settles, each given name found near no target goes to `snap.knowsUnmatched` with one `step.progress` saying what was checked: "Checked {name} against {n} targets: no public link found". The user said they know them, so they are still tapped (`declareKnown`), as A's own declaration: the person joins the index with their own org, headline and profile evidence when `ownProfile` found them (never the target's org), but no ring and no edge, and the feed says "Tapped {name}: you said you know them ({headline} at {org}), no public link to a target". `applyKnow` needs only the person, but a path needs a public B–D edge or an org-ring entry, so no path goes through a declared person: that is rule 1 (no invented link) with rule 2 (the tap alone never makes a path). The orbit's "Know anyone at {org}?" stays for typed org matches. A replay recomputes `knowsUnmatched` from the copied research and taps the same declared people again (`tapDeclared`; the declaration has no event to replay).

### Orbit extraction prompt (`prompts/orbit.ts`, fast, one call per page per focal person)

The same prompt serves the A side, with `allowOrgRing: false`.

```
You find people connected to {focal.name} ({focal.headline}) on one web page.
{focal.name} may appear as: {focal.aliases and handles}.

Return JSON:
{"people":[{
  "name": "Full Name",
  "handle": "@handle if the page shows one, else null",
  "role": "their role if stated, else null",
  "org": "their organisation if stated, else null",
  "ring": "linked" | "org",
  "relation": "cofounded|worked_with|same_team|hosted|guest_of|coauthored|
               sponsored|collaborated|invested_in|mentored|other",
  "direction": "focal_to_other" | "other_to_focal" | null,
  "quote": "the whole sentence that proves it, at least 8 words, as it appears on the page (on a list: the whole line)"
}],
"places":[{ "name": "Creator Week 2025", "type": "event|org|school|show|campaign",
  "quote": "the exact sentence from the page naming this place and {focal.name}, copied verbatim" }]}

- "linked": the page states a direct relationship between this person and
  {focal.name}: worked together, co-founded, hired or was hired by, client or
  vendor, invested in, co-authored, hosted or interviewed, spoke at the same
  event, ran a project or campaign together.
- "org": the page only shows this person works at {focal.org} (e.g. a team page).
  {orgRingRule}
- A "linked" quote is a whole sentence of at least 8 words, copied verbatim, that contains the
  other person's full name. Never a fragment, a job title or an honorific alone ("Dr.").
- If the page is {focal.name}'s own post, profile or article, a sentence where {focal.name}
  speaks in the first person ("I", "my", "we") and names the other person in full counts.
  A first-person sentence by anyone else never counts.
- On a team, people, staff or lab-members list, a name with a role is not a relationship with
  {focal.name}: never return it as "linked" unless a sentence says they worked with {focal.name}.
  {teamOrgRule}
- "direction" says who did a directional relation (hosted, guest_of, invested_in, mentored,
  sponsored): "focal_to_other" when {focal.name} did it to this person, "other_to_focal" when
  this person did it to {focal.name}. Read it from the page, never from whose page it is
  ("your host, Jane Roe" → hosted, other_to_focal). null for every other relation.
- "relation" is what the quote itself says (D50 follow-up): hosted / guest_of only when the
  quote says one hosted, interviewed or had the other on a show, podcast, stream or episode (a
  future-tense announcement, a newsletter or masthead naming a contributor is not hosting);
  collaborated only when it says they made, built, wrote, filmed or launched something together
  (the same event, recap or list is not collaboration); worked_with only when it says they worked
  together. Co-guests and co-panelists are "linked" with relation other. Otherwise other.
- Full names only. A first name plus a handle is fine for creators.
- Never infer a relationship from two names appearing on the same page.
- "places": named events (with the year when the page gives one), organisations, schools,
  shows or podcasts, and campaigns the page says {focal.name} took part in. Never a generic
  word alone. Look for them on every page, also when no person qualifies. The quote is one
  sentence that names the place itself, and either names {focal.name} too or sits right next
  to where {focal.name} is named, or, on {focal.name}'s own post, profile or site, is
  {focal.name} speaking in the first person.
- Return {"people": [], "places": []} if nothing qualifies.
PAGE ({url}, published {date or "unknown"}):
{text}
```

`{orgRingRule}` = "Use relation same_team only if the page says they work on the same team as {focal.name}; otherwise other." When `allowOrgRing` is false, it's "Do not return any \"org\" entries."

`{teamOrgRule}` (D42) = "Return each listed person as \"org\", with the quote copied as the page writes their line: the full name and role (\"Jane Roe, Head of Design\"), never the name or a title alone." Empty when `allowOrgRing` is false. The prompt shown is abridged; `lib/prompts/orbit.ts` also has the case-study, podcast and nearest-sentence rules.

### Per extracted person

Every name the orbit model returns ends in exactly one of: a `person.near`, a rejection, or a `debug` event tagged `drop:<reason>` with the name in `note` (`no-name`, `no-quote`, `no-org-ring` (an org entry with no org ring: the A side or a target with no org), `cap` (over `MAX_ORG_PER_PAGE`), `focal`, `is-a`, `no-full-name`, `dup` (the same edge already stored)); a title instead of a name stays `skip:not-a-name`. An org entry that failed only the org check, or was cut by the cap, may also be listed as **seen** (D60): see `ring: "org"` below.

- **Roster lines are not links (D42):** a `"linked"` entry whose quote never names the focal person and is a roster line ("Name, Role": the name, a separator, at most 8 more words) or sits on a team page (`isTeamPage`) is handled as `ring: "org"` below (live: Tiller's `/company` gave 9 such "edges"). Without an org ring (the A side, a target with no org) it is rejected as `name_missing`. `rosterNotLink` in `lib/steps/extract.ts`.
- **`ring: "linked"`:** `acceptEdge(quote, {D.name, D.aliases}, {p.name, [p.handle]}, page.text, pageAuthorMatch(page, D))`. The author match (D42) is computed once per page and focal person; an edge it admits stores `authorMatch`. If that fails, the other direction is tried (D42 follow-up): `acceptEdge(quote, p, D, page.text, pageAuthorMatch(page, p))`, first with what the mention would store, then again with the stored person (as the eval re-derives it); such an edge is stored `from: pid, to: D.id`. The same holds for A on D's page (A's own post naming D).
  - On success: `pid = index.add(mention)`. Build the `Edge { from: D.id, to: pid, relation, evidenceUrl, evidenceQuote, pageDate, confidence: edgeConfidence(relation, date), foundVia }`. Push it to `snap.edges`, add `{ personId: pid, ring: "linked" }` to `snap.near[D.id]`, and emit `person.near { dId, ring: "linked", person, edge }`.
  - If `pid` was already in D's org ring, upgrade it to linked and emit `person.near` again. The UI moves the chip inward.
  - **Once per (person, D) (D43):** `person.near` goes out once per (person, D), and once more when an org-ring person turns linked. A further verified edge for someone already shown goes out as the lighter `edge.added { dId, personId, edge }` (the reducer adds the edge, so the chip's label and receipts update); a repeat with nothing new is dropped. `RunHandle.emit` applies this gate for every emitter and follows `people.merged`.
- **The relation must be in the quote (D50 follow-up, `groundRelation` in `lib/steps/extract.ts`).** Before orienting, a `hosted` / `guest_of` whose quote has no hosting word (host, interview, sat down with, joined us, guest, on the show, episode, podcast, …) and a `collaborated` / `worked_with` whose quote has no making-together word (built, made, launched, co-founded, co-wrote, co-authored, worked on/with, partnered, collab…, or filmed/recorded/created … together) is stored as `other` at `edgeConfidence × 0.6` (`DOWNGRADE_FACTOR`, so at most 0.3): a mention on the same page, never a stronger tie. Live (D50): "Every week, Nathan Bush … will share the news" was stored as Gavin Ballard hosting Nathan, and a Japanese town-hall recap as "collaborated". The edge still passes `acceptEdge` unchanged; only its label and weight drop.
- **Direction (D43 follow-up 2).** `Edge.from → to` reads as "from {relation} to": `hosted(X → Y)` means X hosted Y. The model's relation is about the focal person and live round 4 stored 6 of 8 distinct hosted edges backwards (`oyeta-kokoroko -> eitan-koter` for "with your host, Eitan Koter"), so the direction is decided in this order:
  1. **The quote, for `hosted` / `guest_of`:** `hostOf(quote, a, b, speaker?)` (pure, `lib/steps/extract.ts`) returns `a`, `b` or `unknown` from a label beside a name ("your host, X", "I'm your host X", "hosted by X", "interviewed by X", "X, host of", "on X's show / podcast", "X's guest"; "my guest X", "X joins us"), a verb between the two names ("X sits down with Y", "X welcomes / interviews / talks with / spent time with / dives deep into … Y", "X is joined by Y", "Y was a guest on / appeared on … X"), a caption that opens the quote ("Ale with Glen Schofield"), or a first-person quote ("for having me on", "guest of X": the named person hosts; "I spent some time with", "I invited", "we meet", "to welcome my", "my guest": the speaker hosts). The speaker is the page's author when known (D42), else the one of the two the quote doesn't name. Names are matched in full first, then by a first or last name of 3+ letters (direction only; verification never uses this). The edge is stored `hosted(host → guest)`.
  2. **The model's `direction`** (`focal_to_other` / `other_to_focal`) for a directional relation (`DIRECTED` = hosted, guest_of, invested_in, mentored, sponsored), when the quote doesn't say (`orient`). An unknown word is ignored.
  3. Otherwise as before: the page's author first (D42 follow-up), else the focal person; `guest_of(A→B)` is stored as `hosted(B→A)` (`canonicalEdge`, D43).

  The eight live hosted quotes (six reversed, two right) are unit tests. The edge id is computed from the stored direction.
- **Receipt text (D43 follow-up 2).** `evidenceQuote` is always exactly what `acceptEdge` checked. When it doesn't name the other (non-focal) person in full, `displayQuoteFor` stores an additive `displayQuote`: the shortest run of whole sentences on the page that starts or ends at the quote's sentence, names both people, stays within 600 characters of the quote and is at most 320 characters (sentences split at `. ! ?` and newlines, never after "Dr.", "St." or an initial). Failing that, or when the quote was cut mid-word on the page (`trimCut`: it ends inside a word the page continues), `displayQuote` is the quote cut back to its last whole word plus "…". The UI shows `displayQuote ?? evidenceQuote`. Live (d2): `"“HPV has the incredible ability to integrate itself into a human’s ch"` for Hoffman – Bratman now displays the full sentence naming Dr. Michael Hoffman and Dr. Scott Bratman (259 characters).
- **`ring: "org"`:** require `verifyQuote(quote, text)`, the person's name within 600 characters of the quote, **and** an org-name token (from `normOrg(D.org)`) within 600 characters. On success, set `person.orgEvidence ??= { url, quote }`, set `person.org ??= D.org`, add `{ personId: pid, ring: "org" }`, and emit `person.near { dId, ring: "org", person, orgEvidence }`.
  - **Seen (D60, `addSeen` in `lib/steps/extract.ts`).** On failure the rejection is recorded as before; then, if the page was fetched (not a snippet), the focal person is a target, the quote is on the page as given and names the person in full, and nobody in the index has that name, the name goes into `snap.seen[D.id]` as `Seen { name, role?, url, quote, why: "org_check" }` and `person.seen` is emitted. Entries cut by the per-page cap get the same treatment with `why: "cap"`. Once per name per run, at most `MAX_SEEN_PER_TARGET` (12) per target. Nothing else: no `index.add`, no `near`, no edge, no stats.
  - **The target's own voice naming them is an edge (D42 follow-up 2).** If the org-ring quote passes `teammateOnOwnPage(quote, D, p, page)` (`lib/steps/extract.ts`): the page is D's own (`pageAuthorMatch(page, D)`, so never a team, about or listing page), the quote is first person with no other voice (`firstPersonByAuthor`), it names `p` inside itself, and `acceptEdge(quote, D, p, page.text, author)` passes exactly as D42 defines it, then a `worked_with` edge `D → pid` with `authorMatch` is stored as well and the person goes into the linked ring (one `person.near`, with the edge); `orgEvidence` is still set. "I work with Nikolai Garnett on our analytics product", "my teammate Jo Roe" qualify; "Partner with Darius Gai on APIs" (no first person), "Nikolai Garnett, Analytics Lead" on a team page and the same first-person line on a page D didn't write stay org-only.
  - **Reshares are nobody's own voice:** a page whose text says "Reshared from …", "Reposted from …" or "reposted this" (`ownVoice` false) gets no author match for either end, for linked and org entries alike: its "I" and "we" may be the original author's. Live: Paul Neuhart's post naming Nikolai Garnett was his reshare of Ethan Seldner's hiring post, so it stays an org-ring entry.
- **The person is A:** that's an A–D link. Store the edge and emit `person.suggested { personId: D.id, dId: D.id, edgeId }` ("We think you know Maya directly").
- **The person is in A's linked set** (see A-side below): emit `person.suggested { personId: pid, dId, edgeId: aLinked[pid] }`.
- **Rejected:** push to `snap.rejected` and call `bumpStats`. Accepted edges and new orbit people call `bumpStats` too; the counts themselves come from the snapshot (Stats and research.done).
- **Merges:** if `index.add` merged two existing people, call `applyMerge(snap, into, from)` and emit `people.merged`.

### Lead-following round

The model reads what it has found and follows up on specifics. This is where B–D links actually live (full speaker lists, episode guest lists, campaign rosters), and it makes the feed read like an agent thinking.

- **When:** once per D, when D's first-wave pages are all processed or when 50% of the step time has passed, whichever comes first. Skip a D with no linked edges and no page titles.
- **Call** (`prompts/leads.ts`, fast):

```
You are researching people connected to {D.name} ({D.headline}).
Found so far:
{relation — quote — page title — url, one per line}
Pages already read: {urls}
Suggest up to 3 web searches that would find MORE people directly connected to
{D.name}: the full speaker list of a panel they were on, the guest list of an
episode, the creators in a campaign they ran, their team at a named event.
Each query must name a specific event, episode, campaign or team from the list above.
Return JSON {"queries":[{"q":"...","lead":"<= 10 words: what this follows up"}]}.
Return {"queries":[]} if there's nothing specific to follow.
```

- Each query must pass the D30 lead check (`leadOnTarget`), then **code orders them** (lead affinity, below). Emit `step.progress` "Following lead: {lead}" for each query in that order, with the reason appended when affinity > 0 ("Following lead: Creator Week 2025 panel — mentions Toronto, like you"), then run it at priority **60 − target index + affinity** with the same extraction.

### Lead affinity (D39)

The model only proposes the follow-up searches; deterministic code (`lib/affinity.ts`) decides which runs first, leaning toward A's world. Same leads and snapshot → same order, same feed line.

| Signal | Weight | How it's matched |
|---|---|---|
| Names someone in A's footprint | +4 | an `aLinked` person's name or handle, as a whole phrase in `q + lead` |
| Names one of A's orgs | +3 | `pageNamesOrg` (every `normOrg` token) against A's orgs (`aOrgs`: profile orgs, A's org, headline orgs) |
| Names A's school or city | +2 | `normalized.schools` / `normalized.locations`, whole phrase |
| On a platform A is active on | +1.5 | `normalized.platforms`: the platform word (YouTube, TikTok, podcast/episode, newsletter/substack, …) in the lead or its domain |
| Topic overlap with A's niche | 0 to +2 | 2 × keyword Jaccard between the lead's words and `normalized.topics` words |
| Pages already read from the same domain | −1 each | the lead's domain is its `site:` operator, else the read page whose title shares the most words (≥ 2) with it; counted over every page read so far |

- Each signal counts once. The weights are one const table (`AFFINITY`); they are starting guesses, to be tuned on the spike's goals.
- `priority = base + affinity`; ties keep the model's order. The feed line names the strongest positive reason; a lead with affinity ≤ 0 shows the plain line.

### Shared places (D39)

A shared event, org, school, show or campaign is common ground even with no shared person ("you both spoke at Creator Week 2025"). The orbit prompt (targets and the A side) also returns `places: [{ name, type, quote }]`.

- **Checked in code** (`lib/places.ts` `placeOnPage`): the type is one of the five words, the name isn't one generic word, the quote passes `verifyQuote` (unchanged) and names the place itself. A year in the name may be outside the quote only if that year is on the page within 600 characters of the quote (D39 follow-up: "XP Game Summit 2025" from a heading, the quote "I met Jerome at XP Game Summit"); the other words must be in the quote. A place that fails is dropped and reported as a `debug` event (`kind: "page"`, tag `place:dropped`); nothing else about it is stored.
- **Whose place:** the focal person's, and on a target's page also each person linked to the target from that page, if they are named within 600 characters of the quote (`findName`, as `acceptEdge`), **or** (D39 follow-up, D42's rule for places) the text opens with their byline (`textByline`: "By {name}", or the full name then a date line) and the quote's sentence is in the first person with no other voice. Text only, so the eval re-derives it; a URL-only author match (a Medium subdomain with no byline in the text) does not give places. On the A side only A. Pages that fail the D30 / `pageAboutA` checks give no places.
- **Matching** (code only, never the model): orgs and schools by `normOrg`; events, shows and campaigns as lowercase words (camel case split) keeping the year. Same family only (an org never matches an event); if both name a year it must be the same; then the same words ignoring spaces ("CreatorWeek 2025" = "Creator Week 2025") or token Jaccard ≥ 0.8. "Creator Week 2023" never matches "Creator Week 2025".
- **Schools named in a quote (D39 follow-up 2):** one const table of other names (`SCHOOL_ALIASES`): University of Waterloo = "UWaterloo" = "Waterloo"; University of Toronto = "UofT" = "U of T" = "UToronto"; McGill University = "McGill"; University of British Columbia = "UBC"; Western University = "University of Western Ontario" = "UWO". Whole words, case aside. Two school places naming the same table school match (`samePlace`). And **a school of A's matches any checked place of the target's (event, org, show…) whose quote names that school** (`schoolOnTheirSide`): their side becomes `{ name: <the words the quote uses, e.g. "Waterloo">, type: "school", quote: their quote, url: their page }`, which passes `placeOnPage` and `placeIsTheirs` on their page again, so the eval re-derives it. A's side may be a public page (Devpost's "University of Waterloo CS/BBA") or A's own words (`fromProfile`, url "", Step 1 → 5b); a public page wins when both exist. The target side is always a checked quote on their page: a hook (a model summary with no quote) never counts, and no model decides the match. Bare "Toronto" and "Western" are left out (a city, an office, a direction); bare "Waterloo" is in, so "the Working Centre in Waterloo" (a city reference) counts as Waterloo common ground: the place is named "Waterloo", as the quote says, never "University of Waterloo".
- **Stored** in `snap.places = { found: { [personId]: Place[] }, shared: SharedPlace[] }` (additive). Each new match emits `place.shared { personId, place: { name, type }, aQuote, theirQuote, urls: [A's page, their page] }` once per (person, place), for the cue chip "You and Maya: Creator Week 2025". Merges remap both.
- **Talking points:** `hooksWithPlaces` (`lib/hooks.ts`) appends the places A shares with D to D's hooks when the messages input is built ("You and Maya Lee both took part in Creator Week 2025 (event)", url = their page), so a talking point may cite it. `snap.hooks` itself is unchanged.

### A-side suggestions ("We think you know them")

Low-cost research on A's own public footprint. **It only suggests.** A path exists only when the user taps.

- **Pages:** A's links from step 1 (already cached; a link whose read failed gets one Jina-only retry with a 6 s budget, `retryViaJina`, D58: a good body is cached as the page, a miss writes nothing, never linkedin.com) plus `"{A}" collab OR collaboration OR "worked with" OR featuring {anchor}`, `"{A}" podcast OR interview {anchor}`, and `"{best handle}"` for creators. `{anchor}` is A's org, quoted, else up to two distinctive words from the about line (capitalised words first); with no anchor the two name searches are skipped, never run bare (D35). At most 8 pages.
- **Extraction:** `prompts/orbit.ts` with focal = A and `allowOrgRing: false`. Accepted edges (`acceptEdge` with A's name, aliases and handles) go into `snap.edges` and `aLinked[pid] = edgeId`.
- **Is the page about A? (D35 follow-up, D30 applied to A):** a page from the A-side searches counts only if it is one of A's own links or a link on A's link-in-bio page (step 1's "own" set), names one of A's handles, or names one of A's orgs (`normalized.orgs`, A's org, and the employer A's headline names via `headlineOrgs`; matched like a target's org with `pageNamesOrg` / `aboutFocal`). When A has no org, the page must instead contain **every** anchor word the search used (`asideAboutWords`, the 1–2 about-line words): one word ("Toronto") is not enough. With no org, no handle and no anchor the name searches never run (D35), so only A's own links pass. A's own links are always about A. A page that fails is still extracted, and every link that passes `acceptEdge` is recorded in `snap.rejected` as `not_about_a` instead of being stored. `pageAboutA` in `lib/steps/aside.ts`.
- **Matching:** whenever a person is both in `aLinked` and in any `snap.near[dId]`, whichever came first, emit `person.suggested` once per (person, D).
- A–B edges found this way are also shown as receipts on the A → B link of a path.

### Network memory ("you told StanLead you know them", D40)

StanLead remembers who each user taps, so a later run (any goal) starts from what they already told it. This is A's own data (D29): labelled as theirs, never public evidence, never a path by itself (rule 2), never invented (rule 3). `lib/memory.ts`; the hooks in `lib/runner.ts` are `withMemory` (in `createRun` / `createReplay`) and one `rememberTap` line in `applyKnow`.

- **Owner:** `snap.ownerKey` (additive). Text StanLead: the sender handle, `sms:+15551234567` (or `sms:` + a lowercased iMessage email). Web: the first link as `web:` + lowercased host (no `www.`) + path (no query, no trailing slash), else `name:` + `normName` when it has 2+ tokens; otherwise no memory. The web key is a claim, not a login: anyone who enters the same first link or full name reads that owner's remembered names (never the notes).
- **Write:** every tap through `applyKnow` (the web, the Text StanLead numbers, the know-name booster) upserts `known_people` with the name, org, closeness, the voice note and `source` (`tap`, or `text` for an `sms:` owner). An untap or "I don't know them" forgets that person: every row that is them (`rowFor`), whatever org each row has.
- **One row per person (D43 follow-up):** the org is the volatile part of a person key (live, Dec 6: Frank was `frank spadafora` after one run and `frank spadafora@in good company podcast` after the next, 4 rows for 2 people). So `personKeyFor(p, rows)` reuses the key of the owner's existing row for the same person (`rowFor`: the same `normName`, orgs that agree, earliest `first_seen` first; an org-less name that fits rows at two different orgs only reuses an org-less row). When several rows are one person they collapse into the first one's key (`collapseRows`: earliest `first_seen`, latest `last_seen`, max closeness, the newest org and note), and a refreshing tap records an org the row lacked. A replay run (`sourceRunId`) never refreshes a row already remembered; it can only add someone new. At most 500 people per owner, the least recently seen dropped first.
- **Read:** `watchMemory` recalls the owner's people once and, for every `target.found` / `person.near` during phase 1, matches them (`matchKnown`: the exact `normName` of a name or alias, 2+ tokens, and the org must match when both sides have one, so a namesake at another org never matches). A match emits `person.suggested` (on a microtask, after the event that introduced the person) with an A–person edge `evidenceVia: "memory"`, `evidenceUrl: ""`, quote "You told StanLead you know Jordan Park (Sun Dec 6), know well". The edge id starts `mem_`; it is **not** added to `snap.edges`, so it can't become a path receipt, reach a Path Card or a prompt, and it never counts in `edgesVerified`. The chip glows; the user still taps (a fresh tap overrides the remembered closeness).
- **Replays:** a replay drops the source run's memory suggestions (events and `snap.suggested`) and recalls its own owner's, so one sender's memory never shows in another's replay.
- **Off and delete:** `MEMORY=0` turns reads and writes off (the eval sets it: its taps are scripted). `forget(ownerKey)` deletes an owner's rows (or one person's); it works with memory off.

### Personal CRM (D51, `lib/crm.ts`, `lib/crm-scout.ts`)

`known_people` is also the user's CRM (design: [08](08-personal-crm.md)). **Save** (`POST /api/crm/save`) stores one person from a page she's on, labelled `source: save`, with identity (`headline`, `urls`, `handles`), her `tags`, and `want_to_meet`; a row with no closeness is a saved target she doesn't know yet, and `listKnown` / `recall` never return it, so it never glows. Runs read the CRM with no runner change: (1) `matchKnown` matches a saved profile url (LinkedIn `/in/`, X, Instagram, TikTok, Threads, via `people.profileKey`) or handle first, when the names share a word, then the D40 name + org rule; (2) step 2 appends at most 2 `wantToMeet` people whose org, headline or tags share a word with the goal or the spec (roles, example orgs, org types) to `spec.namedTargets` (`savedTargets`), so step 3 searches them by name. **Scout** (`POST /api/crm/scout`, server side, open web only): most stale `lastSeen` first, `"{name}" "{org}"` plus `"{name}" site:{their own site}` (or their handle), at most 2 pages through `fetchPage` (LinkedIn results are title + snippet only, rule 6), a page counts only if it names them and is theirs or names their org (D30); then the hooks prompt (`prompts/hooks.ts`, unchanged). Every stored quote passes `verifyQuote` on its page; a hook whose quote isn't there stores nothing. Their own LinkedIn result's title updates org and headline (a `job_change` nudge when the org moved); `departureIn` (D47) on a checked quote in their own words raises `job_change`; a checked hook dated in the last 30 days raises `new_post`. One nudge per (person, url); any failure skips the person.

### Stats and research.done

- `ctx.bumpStats` keeps `{ pagesRead, edgesVerified, edgesRejected, people, ms }` and emits `stats` at most every 500 ms. These drive the honesty counter, so they must be exact (D43). `pagesRead` and `ms` are counters; the other three are **recomputed from the snapshot** on every bump and before `research.done` (`exactCounts` in `lib/graph.ts`), so a duplicate edge or a merge can never inflate them:
  - **`edgesVerified`** = distinct (unordered pair of person ids, canonical relation, `edgeUrlKey` of the evidence url) over `snap.edges` whose `evidenceVia` is `page` or `snippet`, after merges (`edgeKey` without the quote). Two quotes for one link on one page are one link, and so are `guest_of(A→B)` and `hosted(B→A)`, one page with and without `www.`, or one quote on mirror hosts (counted after `dedupeEdges`, D43 follow-up 2); the same pair on another page, or with another relation, is another. Imported and screenshot edges are A's own data, not quote-checked, so they don't count. A-side edges do.
  - **`edgesRejected`** = distinct (focal id, `normName` of the candidate, url) in `snap.rejected`: one candidate rejected twice on one page is one rejection.
  - **`people`** = distinct person ids in any `snap.near[dId]` (either ring), excluding A and every target.
- **End:** when the queue is empty and nothing is in flight (often well inside the budget), or at the drain 3 s before the 40 s timeout: stop scheduling, let in-flight work finish, abort it at 40 s (Step 4 → When the step ends). The runner then emits `research.done`.

### Go deeper (D50)

On demand only, never part of phase 1, so a normal run takes as long as before. `POST /api/run/:id/deeper` (the web's "Go deeper" button, Text StanLead's `deeper` reply, the CLI's `--deeper`) calls `deeper(h, { dId? })` in `lib/runner.ts` on a `ready` or `completed` run, one pass at a time. The plan is decided in code before anything runs (`planDeeper`, `lib/steps/deeper.ts`, deterministic), and the work runs on its own queue (concurrency 8) inside one budget, `DEEPER_MS` = 30 s, after which it aborts; what was stored is kept and the record says `partial`. Find my path during a pass stops it at once and ranks with what it found.

| Work | Priority | Pages | What it is |
|---|---|---|---|
| Out from A's people | 100 − i | `PAIR_PAGES` = 2 per search | For each tapped person (including declared known names, D49) B, not a target: `"{B}" "{D org}"` once per org, read for D (`allowOrgRing`, like an orbit page: a direct B–D link or B's org); then `"{B}" "{C}"` for each ring-1 person C of each live target, strongest C first (`ringStrength`: their edges' `publicStrength`, or the shared-org `companyLink`), read for C with `ring2: { dId }`. At most `MAX_PAIR_QUERIES` = 12 searches in all, org searches first |
| The beam | 80 − k | `BEAM_PAGES` = 3 per C | For each live (non-stale) target, its top `BEAM` = 3 ring-1 people who are not A's taps and have an org (the namesake guard needs one, D30), strongest first; each one's `waveQueries` (their org in every query) minus the two org-ring queries (`site:linkedin.com/in`, `team OR about`), read for C with `allowOrgRing: false` and `ring2: { dId }` |

Every page goes through `processResult` → `extractPage` unchanged: `acceptEdge` (D42 author matches included), the D30 namesake guard on the focal person's org, the D43 people index and edge dedupe (rule 1). With `ring2: { dId }`, a person linked to C is not put in a list of C's own: `addRing2` stores them in D's list as `{ personId, ring: "linked", via: C, depth: 2 }` and emits `person.near` with `via` and `depth: 2`; someone already around D (a ring-1 person, or A's tap B) gets only `edge.added` with `via`, and a target or A gets nothing but the stored edge. Taps on ring-2 people go through the normal know route. A ring-2 person is in the honesty counter's `people` like any orbit person.

Events: `deeper.started { dIds, around, queries }`, then the research's events (feed lines as step `orbit`, no `step.started`, since the UI's step list is fixed), then, on a run that was `completed` and whose top paths (`rankPaths`) changed, steps 6 and 7 again in place (status `ranking` meanwhile, back to `completed`), and `deeper.done { added, paths, ms, partial? }` last. On a `ready` run the pass only researches; `paths` is how many paths `rankPaths` would give, and phase 2 ranks later. `snap.deeper = { at, added, queries, ms, partial? }` records the pass; a replay copies it, and a replay whose own pass ran after its source's runs phase 2 live (`phase2Source`).

**Live, Kenny's Shopify goal (cache-warm phase 1 replay of r_8ae5c1d11bdf, Nikolai Garnett declared):** 24 searches around Vanessa Lee, Gavin Ballard, Rolando Peñate and Matti Pihlainen, 7 ring-2 people in 30 s (partial at the budget), no checked Nikolai–C link, so the best path stayed the 0.10 company path. Tapping one ring-2 person (Victoria Beal, who co-founded Disco Labs with Gavin Ballard, who hosted Paul Neuhart) made a 0.25 chain that outranked it.

---

## People index (`lib/people.ts`)

A deliberately small entity-resolution layer that runs **incrementally**, because chips appear on screen as people are found (D21 cut the nickname map and the LLM merge pass).

```ts
type Seed = { id: string; name: string; aliases: string[]; handles: string[]; org?: string };

export class PeopleIndex {
  constructor(snap: RunSnapshot);          // uses snap.people as its storage; builds lookup maps from it
  seed(s: Seed): void;                     // A in step 1, each D in step 3
  add(m: Mention): { id: string; isNew: boolean; merged?: { into: string; from: string[] } };
  get(id: string): Person | undefined;
  finalPass(): { into: string; from: string[] }[];   // rule 2b/2c over everyone, then initials merges; run in step 6
}
export function indexFor(h: RunHandle): PeopleIndex;   // one index per run (WeakMap), rebuilt from the snapshot after a restart
export function applyMerge(snap: RunSnapshot, into: string, from: string[]): void;   // remaps edges, near, aLinked, suggested, knows, notes, hooks, places, targets, focusD
export function samePerson(p: Person, q: Person): boolean;   // rule 2b (D43)
export function sameOrg(a?: string, b?: string): boolean;   // "Tiller" = "Tiller Digital" = "TillerDigital"; "OICR" = "Ontario Institute for Cancer Research"
export function compatible(p: Person, q: Person): boolean;   // rule 2c: same full name, orgs don't contradict
export function isPersonName(raw: string): boolean;          // not a job title or sentence, ≤ 5 words, name-shaped (D43 follow-up 4)
export function profileKey(url: string): string | undefined; // "linkedin.com/in/<slug>" on any host, or x / instagram / tiktok / threads profile
export function sameProfile(p: Person, q: Person): boolean;  // rule 1b: one person by a shared profile url
```

**A's person id is always `"a"`** (stored in `snap.people.a` with A's name, aliases and handles), and each D is in `snap.targets`, so `indexFor` can rebuild every seed from the snapshot.

- **`splitName` (D43 follow-up 2):** the display name without a leading honorific (Dr., Prof., Mr., Mrs., Ms., Mx.) or trailing credentials (PhD, MD, MBA, CPA, CA, P.Eng, FEC, ICD.D, CFA, PMP, MSc, BSc, Esq.: the list duplicated from `lib/linkedin.ts`), plus the honorific as the page wrote it. Generational suffixes (Jr., III) stay; a name is never stripped to nothing. A new person's `name` and id come from it and `Person.honorific` keeps "Dr." (absorbs and merges fill it if missing), so messages can still say "Dr. Hoffman". Live round 4: `dr-michael-hoffman` → `michael-hoffman`, `selin-jessa-phd` → `selin-jessa`; "Dr. Michael Hoffman" and "Michael Hoffman" are one person with no extra alias.
- **`splitName` cleanup (D43 follow-up 4):** a parenthetical goes: one word becomes `alias` ("Rudrakshi Sheoran (rudy)" → name "Rudrakshi Sheoran", alias "Rudy", stored in `aliases`), pronouns ("(she/her)", trailing "they/them") and anything longer vanish. After a comma, one short word that isn't Jr./III is a credential when a first and last name stay ("Eliana Petralito, Chn, Rhnp" → "Eliana Petralito"; "Lee, Kim" stays); the list adds CHN, RHN, RHNP, CNP, RN, NP, RD, MSW, RSW, LMFT, LCSW, MA, BA. An all-lowercase name is title-cased ("marcello gortana"), a handle ("riya.makes") is not. Quoted nicknames (`Ale "Gengis" Penno`) are unchanged.
- **Names, not titles (`isPersonName`, D43 follow-up 4):** a "name" with a role word (manager, director, head, lead, founder, CEO, CTO, VP, president, partner, officer, engineer, designer, specialist, coordinator, intern, assistant, professor, student) plus "at" / "of" / "@", or more than five words, is a job title or a sentence: `normName` returns `""`, so `hasFullName` drops it in every step and it never matches anyone. `isPersonName` also wants the first word capitalised (after title-casing). Steps 4 and A-side (`extract.ts` `notAName`) drop such a mention, or one not shaped like a name and with no handle, with a `debug` `skip:not-a-name` note. Live round 6: "Marketing Manager at Province Apothecary" was a person.
- **`normName`:** `splitName` first, then lowercase, strip accents (NFKD, combining marks removed: "Jüri" = "Juri") and punctuation, remove titles (Dr, Prof, Mr, Ms, Mrs) and suffixes (Jr, Sr, II, III, PhD, MD), drop middle names and single-letter initials, leaving `first last`.
- **`normOrg`:** the same, plus removing Inc, Ltd, LLC, Co, Corp, Labs, HQ, The, Group, Studio(s).
- **`normHandle`:** lowercase, strip a leading `@`.

**`add(mention)` rules, in order:**
1. **Handle** equals a known person's handle → that person.
1b. **Profile url (D43 follow-up 4):** the mention's url is a profile (`profileKey`: a LinkedIn `/in/` slug on any host, `ca.` and `www.` alike, or a one-segment X / Instagram / TikTok / Threads profile) and `sameProfile` holds with someone listed there: the profile is one of theirs (the slug is their first and last name joined, with anything after a hyphen, or one of their handles), and the other name doesn't say it's someone else (it isn't a name at all, owns the slug too, or has the owner's last name and first initial: "Rudy Sheoran" on `rudrakshisheoran`). A seed, then the better name, wins. "Rachel Kimel" quoted on Deena DelZotto's profile and "Michelle Obama" on Michelle Massunken's post are other people.
2. **`normName` and `normOrg`** both known and equal → that person.
2b. **Same person, other spelling of the org (D43):** `samePerson` — the same `normName` with at least two words, plus one tie: the orgs match by `sameOrg` (equal after `normOrg`, equal ignoring spaces, one's words start the other's: "Tiller" ⊂ "Tiller Digital", but not "Digital" vs "Tiller Digital" or "Meta" vs "Metabase"; or one's initials, 3+ letters with joining words like "for" / "and" skipped, are a whole word of the other: "OICR and University of Toronto" = "Ontario Institute for Cancer Research"), a shared url or handle, one's headline naming the other's org as a phrase ("Partner, Tiller Digital"), or the same name in full with three or more whole words ("Romeo Martin Rosales" at Solvera Studio and at Higher Ground Studio; D43 follow-up 3). A seed wins when several fit. **A namesake at an unrelated org with none of these ties never matches.**
2c. **One side has no org (D43 follow-up):** `compatible` — the same full name, and the org-less side's headline doesn't name another org ("Sales lead at Acme Foods" never joins In Good Company's Frank). That person, unless the name fits people at two different orgs: then only an org-less one, else a new person (namesakes stay apart).
3. **`normName` equal** for a **one-word** name, the org unknown on at least one side, and exactly one existing person with that name → that person.
4. **Seeds** (A and each D): any alias or handle match → the seed, unless the seed has a known org and the mention has a known org that isn't the same brand (`sameBrand`: `sameOrg`, or the same distinctive leading word, 4+ letters and not a generic one like "University" or "Digital": "The MindSpa Podcast" = "MindSpa Mental Health Centre"). A target named in another target's orbit is that target, never `name@org` (D43 follow-up 3).
4b. **The page's author speaking (D43 follow-up 3):** a first-person quote ("I", "me", "my") on a seed's own page (the url is one of the seed's, or a path segment / LinkedIn slug is their first and last name joined: `linkedin.com/in/michelle-massunken-msw-rsw`), naming someone with the seed's first name and a surname the quote never says → the seed. Live round 5: "my co-host Tina Wilston and I" on Michelle Massunken's post came back as "Michelle Antwi" and became a new person.
5. Otherwise a **new person**, named `splitName(mention.name).name`: `id = slug(name)` for the first person with that name; a namesake (a second person with the same name) gets `slug(name) + "@" + slug(org || "x")`, then `-2`, `-3` on collisions.

**Ids are stable (D43 follow-up).** An id never depends on which mention came first or whether it carried an org: live (Dec 6), the same Frank was `frank-spadafora@x` in one run and `frank-spadafora@in-good-company-podcast` in the next because the org came from an uncached model call. A person keeps the id they were created with; an org found later is recorded on them (of two spellings of one org, the fuller one: "Tiller Digital" over "Tiller", except on a seed), and only a `people.merged` remap ever changes an id. Shuffled arrival of the same mentions gives the same people, ids and orgs (unit test over every order of the live mentions). Only a true namesake's suffix depends on which of the two arrived second.

When a mention adds a handle or a profile url that links two existing people, merge them; a profile-url merge keeps the better name (two capitalised words and no role word, over any name, over a title), and a title stored as a name (an older snapshot) never survives a real one, though the kept id stays. `dedupe` (after every absorb and in `finalPass`) also merges two existing ids that are `sameProfile`. After every mention that resolves to an existing person, what it added (an org, a headline, a url) is checked against every other person with the same full name: each that passes `samePerson` is merged in too, and so is an org-less one that is `compatible` and not also compatible with a namesake at a different org (`frank-spadafora@x` into `frank-spadafora@in-good-company-podcast`; two seeds never merge), and so is a non-seed copy of a seed with the same full name and the same brand or no org (`tina-wilston@mindspa-mental-health-centre` into the target `tina-wilston`). The one with more evidence (or the seed) is kept, `add` returns `merged: { into, from }` with every id that went away, and the caller (`addMention`) runs `applyMerge` (edges, near, aLinked, suggested, knows, notes, hooks, places, targets, focusD) and emits `people.merged`. Live run, Dec 5: "Brandon Nickerson" at Tiller and at Tiller Digital stayed two people because both orgs were known and different; rule 2b fixes that.

**`finalPass()`** (step 6): first the same rule 2b/2c check over every person, so two ids for one person merge even when no later mention tied them (step 6 emits `people.merged`); then "Maya L." merges into "Maya Lee" when the first name matches, the initial matches the last name, the org matches, and there's exactly one such person.

**Edge dedupe (D43 follow-up).** One link from one page is stored once. `storeEdge` (`lib/steps/extract.ts`) keys each edge with `edgeKey` (`lib/graph.ts`): the **unordered pair**, the **canonical relation**, the evidence url as `edgeUrlKey` (`canonicalUrl` from `lib/search.ts`, plus a lowercase host without `www.`), and the **normalised quote** (lowercase, accents and punctuation dropped). Inverse relations are one edge: the table `INVERSE` maps `guest_of` → `hosted`, and `canonicalEdge` stores `guest_of(A→B)` as `hosted(B→A)` (the only directional pair `Relation` has; the others keep their direction). A repeat with higher confidence replaces the stored fields in place (the id stays, since `aLinked` and sent events point at it); either way it returns nothing, so no second `person.near` or `edge.added` goes out. `buildGraph` uses `dedupeEdges` too, so an older snapshot's duplicate can't show twice as a receipt. Booster edges (LinkedIn connections, mutuals screenshot; `storeBoostEdge` in `lib/boosters.ts`) go through the same check by id or `edgeKey`, so a re-uploaded CSV or screenshot updates the stored edge in place and its suggestion keeps pointing at it. Live (Dec 6, c2/c3): one LinkedIn quote was stored four times for two people (under `linkedin.com` and `www.linkedin.com`, as `guest_of` and as `hosted`), and the counter said 4.

**Mirror hosts (D43 follow-up 2).** A podcast syndicated to two hosts gives the same quote for the same pair on two urls (live round 4, c2/c3: `commerce-untold.captivate.fm/episode/126-…` and `vimmi.net/commerce-untold/126-…`, so `edgesVerified` said 4 for 3 pairs). `mirrorKey` is the unordered pair, the canonical relation and the first 120 characters of the normalised quote, whatever the url. `storeEdge` and `dedupeEdges` treat a mirror as the same link: the first record and its `evidenceUrl` stay, and the other url is added to the additive `alsoAt: string[]` (each url passed `acceptEdge` on its own page before it got there), so a receipt can list both. `edgeUrls(e)` is `[evidenceUrl, ...alsoAt]`. `exactCounts` counts over `dedupeEdges`, so c2's 4 edges count as 3. The same quote with another relation stays its own record.

Unit tests: [07 § Unit tests](07-cache-ops-testing.md#unit-tests-vitest).

---

## Know taps and voice notes

Taps arrive **while phase 1 is running**, through `POST /api/run/:id/know` (#6 stores them, #15 parses notes).

```ts
// body variants
{ personId: string; closeness: 1 | 2 | 3; voiceNote?: string }   // tap or update
{ personId: string; remove: true }                                 // untap
{ personId: string; dismiss: true }                                // hide a "we think you know them" suggestion
```

- The route validates that `personId` exists in `snap.people`. It writes `snap.knows[personId] = { personId, closeness, voiceNote, at }`, or removes the entry, or adds the id to `snap.dismissed`. It returns `{ ok: true }`.
- Allowed while the run is `researching`, `ready` or `completed`. Taps are saved in the snapshot, which is what replay matching compares.
- When a tap has a `voiceNote`, `parseNote(h, personId)` runs **in the background straight away** (fast model), so phase 2 rarely waits.
- **Tapping D itself** ("I know them already") is allowed and creates a `known` path.
- **There's no "Don't know" and no "skipped" state** (D26). Untapped people are simply not used.

Voice-note prompt (`prompts/note.ts`, fast):

```
The user described their relationship with {name} ({headline}).
Transcript: "{voiceNote}"
Return JSON:
{"closenessAdjust": -1|0|1,
 "sharedContext": "<= 12 words, e.g. 'did 2 collabs, met at VidCon 2025'",
 "lastContact": "recent|this_year|years_ago|unknown",
 "willingToAsk": true|false}
closenessAdjust is about how close they are, NOT how recently they talked:
do not lower it just because it has been a long time.
willingToAsk is false only if the user sounds hesitant to ask this person.
```

- **Final closeness** = the tapped value + `closenessAdjust`, kept between 1 and 3.
- `sharedContext` must take at least 60% of its words from the transcript; otherwise use the transcript's first 12 words.
- `lastContact: "years_ago"` adds a **"dormant tie"** badge to the path. It doesn't change the score (D22).
- `willingToAsk: false` halves the score and adds the label "you seemed unsure".
- Only the transcript reaches the server, never audio. The voice vouch on the Path Card is the one exception, and it's recorded by B.

---

## Step 5 · Notes (`5-notes.ts`)

**Timeout 8 s.** Parses any voice notes that haven't been parsed yet, or that changed since they were parsed (`parsedNotes[id].hash !== hash(voiceNote)`), all in parallel. Usually there's nothing left to do.

---

## Step 6 · Rank (`6-rank.ts`)

**Timeout 12 s.**

1. `index.finalPass()` → `applyMerge` + `people.merged` for each merge.
1a. **Refit (D47).** Fit was scored in step 3, before any hooks existed. Every target with `snap.hooks[dId]` is re-checked against its own latest posts in **one fast-model call** (`prompts/refit.ts`, temperature 0, a 4 s budget inside the step's 12 s). Input per target: name, org, headline, `fitReason`, and each hook with its date and age label (§ Hooks → `hookAge`); plus the goal's intent and `spec.mustHave`. Output per target `{ stillFits, reason, kind?, hookUrl? }`, `kind` one of `left_org | stopped_segment | role_changed | other`. The model answers `stillFits: false` only when a hook explicitly contradicts the org, segment or role the fit relied on; unsure means true. A verdict is remembered per run by the target's inputs and hooks (a rerun with the same hooks sends nothing). Code then sets additive `Target.stale = { reason, kind, hookUrl }` (hookUrl is one of that target's hook urls) on a "no" and clears it on a "yes"; the target is never deleted, so the UI can show "may no longer fit". On a failed or timed-out call nothing changes. With at least one stale target: `step.progress` "Checked targets against their latest posts: {name} ({reason}) may no longer fit".
2. `buildGraph(snap.people, snap.edges)` → `findPaths(g, A, targetIds, snap.knows)`.
3. For each path, compute link strengths, score, `weakest`, and `flags` (`unsure`, `dormant`). A stale target's fit counts as at most 0.3 (`STALE_FIT`); `Target.fit` itself keeps the step 3 score.
4. `pickTop(paths, 5)` (at most 2 paths per D and 2 per B). With stale targets, the paths to targets that still fit are picked first and every path to a stale target comes after them, whatever its score (still at most 2 per B across both).
5. **Explanations:** one strong-model call for the top 5 (`prompts/why.ts`, D38). Each explanation names both people on every edge, uses the edge's relation as the verb (`RELATION_VERB`, e.g. "collaborated with"), and ends with the weakest link in one clause (the path's `weakest.label`, which the UI also shows). **Round seven (D38 sixth follow-up): the hook that fits the goal leads.**
- **Own posts are hooks.** `ownPostHooks` (in `hooksWithPlaces`) adds a hook for each checked place quote (D39) on D's own LinkedIn post (`isOwnPost`: the post url's author slug starts with D's name) that the hooks step didn't keep, unless the quote names D (someone else's words reposted). Text: `Posted about {url slug words}: "{first sentence of the quote}"`; date from the activity id (`linkedinPostDate`: the id's top bits are a millisecond timestamp).
- **Ranked by the goal.** `messagesInput` passes `goalTerms` (`goalTerms` in `lib/messages.lint.ts`: the intent and domain words, the spec's role words without ranks, career words for a career goal, the capitalised words of A's own about; never D's name or org, B's or A's). `rankHooks` orders hooks by `hookRelevance` (terms in the hook text or its url slug), then dated within 24 months, undated, older; then the latest. Job ads (unless the goal is a job), tags and reactions come last while another hook exists. A hook over 24 months old (`LEAD_MAX_MONTHS`) never leads while a hook within 24 months exists; it stays usable as history. The first one (`leadHook`) is marked `LEAD: open with this one` and repeated as a `LEAD WITH: …` line; an OLD lead is told as history. `newestHook` is kept for the earn-a-link plan.
- **Checked:** `hook_lead` (lint) when the opener's first 30 words miss a relevant lead hook's words; `repairMessages` moves the lead hook's talking point first.
- **The real ask.** Never permission to ask ("Could I send a two-line pitch this week to ask for a 20-minute chat?", "Can I ask if you'd…?"): `ask_to_ask` (lint); `realAsk` rewrites "… to ask for X?" as "Would you be open to X?" and "ask if you'd X?" as "Would you X?". The two `TOD_PATTERNS` that invited it now ask the real thing.
- **Your voice follows the card.** With style `mine` and a card whose `greeting` is null, toB and toD open with the name alone ("Lorinda, …", still the courtesy floor); a null `signOff` means no sign-off (`dropSignOff`). Generic keeps "Hi Lorinda," and "Thanks,\nKenny". With 2 or fewer samples or under 200 characters, messages carry `voiceStrength: "weak"` (else `"ok"`; additive, style `mine` with samples only) and step 7 says so in a debug note ("Your voice is from 2 short samples (305 characters): weak").

**Round five (D38 fourth follow-up):** "the thinnest link is …" closed 10 of 10 live whys, so each path gets an `ending`, one of three phrasings ("the weak spot is …", "it rests most on …", "the least certain part is …") by FNV-1a of its id (`weakEnding`), or `"none"` (and no `weakest` is sent) for a one-hop path or a company path that isn't `weakOrg`, whose why already says the two only share an employer; "the thinnest link" is banned. "A large organisation" stays in the label only when the path is `weakOrg` and the org's name matches `BIG_ORG`; otherwise it reads "maybe on different teams" (`weakOrg` by headcount, e.g. cocokind) or is cut (`weakestFor`), and the model may call an org large only with `"largeOrg": true`. The eval reports it (`Why calls an org large only when it is`). **Direction (D38 second follow-up):** `orientLinks` sends each edge as `between: [from, to]` plus `says`, the fact as one sentence ("Glen Schofield was a guest of Ale Penno"; hosted = "X hosted Y", guest_of = "X was a guest of Y"). For `hosted` / `guest_of` the extracted direction isn't reliable, so when exactly one of the two people has a host role (host, co-host, interviewer, presenter in the headline) that person is the host; a hosted + guest_of pair for the same fact is sent once. `whyInverted(text, links)` (`lib/messages.lint.ts`) finds a clause that states a link backwards; step 6 runs it on every text and the eval reports it (`Why states each link the right way round`):

```
For each path, write one or two sentences (<= 40 words in all) explaining why it is a good
way to reach the last person. Use ONLY the facts given (evidence quotes, shared context,
org evidence). Do not add facts.
"You" is the user, who personally knows the second person in "nodes" ...
Each edge reads from -> relation -> to: "between" is [from, to], and "says" is that fact as a
sentence. Tell every edge the way its "says" puts it; never swap who hosted and who was the guest ...
End with the weakest link in one clause, from "weakest", in plain words.
Plain words only: never write "org evidence", "edge", "route", "direct", "path", "ring", "orbit".
Return JSON {"why":[{"pathId","text"}]}
PATHS: {pathId, kind, nodes with name/role/org, edges with between [from, to] + relation + verb + says + quote, orgEvidence, sharedContext, weakest}[]
PATHS: {pathId, kind, nodes with name/role/org, edges with between + relation + verb + quote, orgEvidence, sharedContext, weakest, weakOrg?}[]
```

   A text that uses internal vocabulary (`jargonIn`) or states a link backwards (`whyInverted`) is regenerated once, for the failing paths only, with each problem named and the right `says` sentence (`whyProblem` in `lib/steps/6-rank.ts`); a `debug { kind: "messages", detail: { tag: "why.lint", note } }` event says whether it was fixed. **Pronouns (D38 third follow-up):** the prompt forbids he/she/his/her/him/hers unless a quote or the shared context uses it ("both Jennifer and Aleksandrina work at…", never "both she and…"); `whyPronoun(text, whyPath)` in `lib/messages.lint.ts` names a violation, and the eval reports it (`Why adds no pronouns`). Step 6 does not call it yet: `whyProblem` needs one line (`const pronoun = whyPronoun(text, p); if (pronoun) return pronoun;`). If the call fails or times out, or a text is over 45 words or still fails after the regeneration, use a template (direction-safe: it names the relation, not who did what): `"{B} {relation phrase A–B} and {relation phrase B–D} {D}."`.
6. Emit `path.ranked { paths, people }` with only the people on those paths. With no paths, emit `path.ranked { paths: [] }`; step 8 runs next.

**Weakest-link label:**
- A → B: `"You → {B}: you know them well"` / `"…a bit"`
- B → D: `"{B} → {D}: {relation phrase} ({domain})"`
- Company: `"{B} works at {org}"`; at a university or very large org (D46): `"{B} and {D} are both at {org}, a large organisation"`
- Chain (D50): the weakest of its three hops, each labelled the same way between its own two people: `"Nikolai → Priya: co-authored (arxiv.org)"`, `"Priya works at Shopify"` for an org hop. The template why tells every hop: "You know Nikolai a bit; Nikolai and Priya: co-authored (arxiv.org); Priya and Lorinda: worked together (blog.example)." The why prompt's input has `kind: "chain"` and four nodes; the prompt tells each link in order with its own `says`, and never that the second person knows the last. Stale targets are demoted exactly as before.

---

## Graph (`lib/graph.ts`)

The graph is undirected: nodes are person ids, edges are verified `Edge`s (several edges may join the same pair). **Paths only go through people the user tapped** (D26).

```ts
type Graph = { people: Record<string, Person>; adj: Map<string, Map<string, Edge[]>> };
export const edgesBetween = (g: Graph, a: string, b: string) => g.adj.get(a)?.get(b) ?? [];

export function findPaths(g: Graph, A: string, Ds: string[], knows: Record<string, Know>): Path[] {
  const paths: Path[] = [];
  const tapped = Object.keys(knows);
  const targets = new Set(Ds);
  for (const D of targets) {
    if (knows[D]) paths.push(makePath(g, "known", [A, D]));          // A knows D already
    for (const B of tapped) {
      if (B === D || B === A) continue;
      if (edgesBetween(g, B, D).length) paths.push(makePath(g, "direct", [A, B, D]));
      else {
        if (sameOrg(g.people[B], g.people[D]) && g.people[B].orgEvidence)
          paths.push(makePath(g, "company", [A, B, D]));               // B–D link = shared org
        paths.push(...chains(g, A, B, D, knows, targets));             // A → B → C → D (D50)
      }
    }
  }
  return dedupe(paths);   // same nodes = same path; keep the better kind: known > direct > company > chain
}

const sameOrg = (b: Person, d: Person) => !!b.org && !!d.org && normOrg(b.org) === normOrg(d.org);
```

- `makePath` fills `edges` with every B–D edge (direct), every A–D edge (known), or none (company, which carries `orgEvidence`). Any public A–B edges are attached as receipts for the first link.
- A B may be another target (the user knows D2, and D2 is linked to D1). That's a valid path.
- A company link is labelled "works at {org}" in the UI and is **never shown as a personal relationship**.
- Boosters (D29): a B whose `orgEvidence.via` is `"import"` came from A's LinkedIn connections (#31) and makes a company path the same way; its receipt reads "your LinkedIn connections", never a public source. Only rows with a company can do this: the post-Dec-20-2026 export has no Company column, and such rows only glow orbit people on an exact full-name match (04 § connections). A B–D edge with `evidenceVia: "screenshot"` (#30) makes a direct path whose B → D link reads "mutual connection (your screenshot)". "Know anyone at {org}?" (#29) adds a B only with public org evidence (a LinkedIn title whose name and org match, or a snippet sentence passing `orgEvidenceOk`). The same proof runs on names given with the goal (D49, `knownToOrgRing`, on step 4's `"{name}" "{org}"` results).
- **Chains (D50):** `chains()` adds A → B → C → D when B is tapped (rule 2) and B–C and C–D are each a verified edge or a checked shared org (both people carry `orgEvidence` for B–C; C's `orgEvidence` at D's org for C–D), at least one of them an edge (two org hops would mean all three share D's org, which is B's company path). C is never A, B, D, a target or someone A tapped (then A → C → D is the honest path), and no chain is built when B and D are linked directly. `kind: "chain"`, `nodes` of length 4, `edges` the B–C then C–D edges (then A–B receipts), and for an org hop `orgLink` (1 = B–C, 2 = C–D) with that person's `orgEvidence`. Chains come from the go-deeper pass (Step 4 → Go deeper) or from any run whose research already holds such links.

---

## Scoring (`lib/score.ts`)

Pure functions. The worked example below is the unit test.

### Link strength (0 to 1)

| Link | Formula |
|---|---|
| A → B (tapped) | final closeness 3 → 1.0, 2 → 0.7, 1 → 0.45 |
| A → D (known path, tapped) | same as A → B |
| B → D (public evidence) | 1 − ∏(1 − confidenceᵢ) over every edge between the pair, capped at 0.95 |
| B → D (company) | depends on the org (D46), see below |

**Company-link weights (D46).** A shared org is good evidence at a normal company and weak evidence at a university, hospital, government or very large company, so `companyLink(B, D, people, dSourceUrl)` decides it in code (the model never ranks):

| Shared org | B → D strength | `weakOrg` |
|---|---|---|
| Normal company (Glow Recipe, Tiller Digital) | **0.35** (`COMPANY_LINK`) | no |
| Very large org, but B's org evidence is the very page D was found on (a lab's `/team` page) | **0.35**: same team | no |
| Very large org (`BIG_ORG_LINK`) | **0.12** | yes |
| Very large org, and the two headlines name different departments, faculties or labs (`OTHER_UNIT_LINK`) | **0.06** | yes |
| A verified B–D edge exists | the edge's strength; the org link is only a floor (`max`, never added) | no |

- **Very large** (`isBigOrg`): the org's words include university, college, school, institute, hospital, health, government, ministry, "city of", bank, group, holdings, metropolitan or area; or the run has seen more than 12 people (`BIG_ORG_PEOPLE`, not counting A) whose `normOrg` matches. A suffix like "Inc" says nothing about size, so a big company is caught by the count.
- **Units** (`unitsIn`): "Department / Faculty / School / Division / Centre / Institute / Program of|for X" and "X Lab" (not "Lab Manager"), folded ("Röst Lab" = "rost lab"). Different = both headlines name at least one unit and they share none. One side naming none stays 0.12.
- **Team page:** pages are compared by host + path (no `www.`, query or trailing slash); linkedin.com never counts, since everyone has a page there. The org ring from Morris's `/team` page makes Marinella → Morris a team link, not a university link.
- **No double counting:** a pair with a verified edge only makes a direct path (`findPaths`), whose B → D strength is `max(publicStrength(edges), companyLink)` when they also share an org. So a direct path never rates below the company path it replaces, and sharing an org adds nothing to a strong edge.
- **Own-post teammates (D42 follow-up 2):** the `worked_with` edge from D's own first-person post (Step 4 → Per extracted person) makes the pair a direct path at 0.8, so at a very large org it replaces the 0.12 company path: with fit 0.6 and closeness 2, You → Nikolai → Paul at Shopify would rate 0.6 × min(0.7, 0.8) = 0.42 instead of 0.6 × 0.12 = 0.072.
- **Labels and why:** a `weakOrg` company path's weakest link reads `"{B} and {D} are both at {org}, a large organisation"` (not "works at"), the template why says they are "both at {org}, though maybe not on the same team", and the why prompt's input carries `weakOrg: true` (additive) so the text never implies they work together.

### Path score

**score = fit(D) × minᵢ sᵢ × 0.6^(hops − 2) × w**, where w = 0.5 when the voice note signalled hesitation, else 1.0, and 0.6 is `HOP_PENALTY` (D50, the v2 value): a chain (three hops) costs 0.6, a one-hop path nothing. A chain's strengths are [A → B, B → C, C → D], each hop as in the table above (an edge with the shared org as its floor, or the org link itself, D46; the C → D org link uses D's source page for the team-page rule). So a chain outranks a one-hop path only when that path is weak: with closeness 2 (0.7) and two 0.8 edges a chain rates fit × 0.42, above a 0.12 same-company path (fit × 0.12) and below a 0.7-or-better direct path.

- Ties: a chain after a shorter path, then the higher sum of link strengths, then fewer nodes.
- Variety in the top 5: at most 2 paths per D and at most 2 through the same B.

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
export const edgeConfidence = (rel: Relation, date: string | "unknown") => RELATION_WEIGHT[rel] * recency(date);
export const publicStrength = (edges: Edge[]) => Math.min(.95, 1 - edges.reduce((acc, e) => acc * (1 - e.confidence), 1));
export const COMPANY_LINK = .35, BIG_ORG_LINK = .12, OTHER_UNIT_LINK = .06;   // companyLink(), D46
export const closenessStrength = (c: 1 | 2 | 3) => ({ 3: 1, 2: .7, 1: .45 } as const)[c];
export const finalCloseness = (k: Know, n?: ParsedNote) => Math.max(1, Math.min(3, k.closeness + (n?.closenessAdjust ?? 0))) as 1 | 2 | 3;

export function scorePath(fit: number, s: number[], hesitant: boolean) {
  return fit * Math.min(...s) * (hesitant ? .5 : 1);
}

export function pickTop(paths: Path[], n = 5): Path[] {
  const sorted = [...paths].sort((a, b) =>
    b.score - a.score || sum(b.linkStrengths) - sum(a.linkStrengths) || a.nodes.length - b.nodes.length);
  const perD = new Map<string, number>(), perB = new Map<string, number>();
  const out: Path[] = [];
  for (const p of sorted) {
    const D = p.nodes.at(-1)!, B = p.kind === "known" ? null : p.nodes[1];
    if ((perD.get(D) ?? 0) >= 2 || (B && (perB.get(B) ?? 0) >= 2)) continue;
    out.push(p);
    perD.set(D, (perD.get(D) ?? 0) + 1);
    if (B) perB.set(B, (perB.get(B) ?? 0) + 1);
    if (out.length === n) break;
  }
  return out;
}
```

### Edge confidence

`confidence = RELATION_WEIGHT[relation] × recency(pageDate)`. Recency is 1.0 within 3 years or unknown, 0.8 for 3–6 years, and 0.6 for older.

### Worked example

| Path | Fit | Link strengths | Weakest | Score |
|---|---|---|---|---|
| A → Jordan → Maya | 0.94 | 1.0 (know well), 0.91 (panel 0.80 + older campaign 0.56) | 0.91 | **0.86** |
| A → Sam → Dev | 0.88 | 0.7 (know a bit), 0.80 (podcast guest) | 0.70 | **0.62** |
| A → Priya → Maya (company) | 0.94 | 1.0, 0.35 (works at Glow Recipe) | 0.35 | **0.33** |
| A → Marinella → Röst (company, d2) | 0.8 | 1.0, 0.12 (both at University of Toronto) | 0.12 | **0.10** |
| A → Marinella → Morris (same team page, d2) | 0.6 | 1.0, 0.35 (Morris's `/team` page) | 0.35 | **0.21** |

Check: Jordan → Maya = 1 − (1 − 0.80)(1 − 0.56) = 0.912. The older campaign is `sponsored` 0.70 × recency 0.8 = 0.56.

---

## Step 7 · Messages and things to talk about (`7-messages.ts`)

**Timeout 30 s** (top 3 paths in parallel, each with its own 25 s budget). Skipped when there are no paths. Paths 4–5 are written only when the user opens them (`POST /api/messages`). **Stale targets wait (D38 sixth follow-up):** `pathsToWrite` drops a top-3 path whose D is flagged stale (`Target.stale`) while at least one of the top 3 isn't, with a `debug { kind: "messages" }` note; `POST /api/messages` writes it on request. (The Results screen only requests paths 4–5 on open, so a skipped path in the top 3 stays empty until the UI also requests a top-3 path with no messages: a one-line follow-up in `app/page.tsx`.)

### Hooks (`lib/hooks.ts`)

A hook is a recent, specific thing D said or did: `{ hook, url, date }`. Hooks make the opener and the talking points personal.

- **Prefetch:** during phase 1, step 4 queues hooks work for each D at priority 10 (it runs when the queue is otherwise idle). Phase 2 reuses `snap.hooks[dId]`, or gathers hooks now if they're missing.
- **Gather:** 2 searches (`"{D}" "{org}" interview OR talk OR post OR announcement 2026`, or `"{D}" …` when D has no org; `"{org}" news OR launch OR announcement`), read up to 3 pages, one fast-model call. **The same quote check applies**, and when D has an org, a page that never names it is dropped (D30). At most 3 hooks per D.

```
From these pages, list up to 3 recent, specific things {D.name} ({D.headline}) said or did.
[when D has an org] They work at {org} now. If something happened at an earlier job, name that company in the hook ("at Acme, before {org}").
If the page gives a date for an event (a talk, workshop, launch), keep that date in the hook with its year, as written ("ran a workshop on November 25, 2026") ...
Newest first. Prefer {D}'s own posts, talks, episodes and launches ("own"), then what others wrote about them ("about"). A comment {D} left on someone else's post ("comment") only if nothing else is found, and the hook must say so ("commented on Jane Roe's post about…"). "date" is YYYY-MM-DD, or YYYY-MM or YYYY when that is all the page gives; a thing from years ago keeps its year.
Return JSON {"hooks":[{"hook":"<= 20 words","quote":"verbatim sentence","url","date","kind":"own|about|comment"}]}
Only things the pages state. Return {"hooks":[]} if none.
PAGES: ...
```

- **Date labels:** `parseDates(text)` reads explicit dates only (`Month D, YYYY`, `D Month YYYY`, `YYYY-MM-DD`, abbreviated months and ordinals allowed; impossible dates and dates without a year are ignored). `dateLabel(text, today)` labels a hook `past` (every date in it is before today), `upcoming` (one is today or later) or `undated`. The earn-a-link prompt shows the label after each hook and source; `hook.date` stays the page's date, not the event's. Live run, Dec 5: a plan said to attend a seminar held on 2026-10-09.
- **Old hooks (D38 second follow-up):** `hookAge(text, date, today)` adds `old`: more than 18 months before today (`OLD_MONTHS`, `oldCutoff`). An explicit date in the text wins; else a year in the text two or more years back ("his March 2020 post", "joined TULA in 2021") makes it old; else the hook's own date (YYYY-MM-DD, or YYYY / YYYY-MM when the whole period is before the cutoff). An old hook may be told as history ("back in 2020 you…"), never as the thing to act on this week. Round three planned "Comment on his March 2020 #OpenForBusiness post". The model's `kind` is not stored; a comment hook is recognisable by its text.

### Writing prompt (`prompts/messages.ts`, strong, temperature 0.4)

**What A sells (D44 follow-up):** when step 1 read a Stan Store, `messagesInput` also passes `offers` (at most 3, `{ title, kind, price? }`, freebies last; `topOffers`) and `audience`, and the prompt adds, after ABOUT A, `WHAT A SELLS (A's Stan Store, titles as written): "{title}" ({kind}); … FOR: {audience}`. Prices are listed only when the goal is about pricing (`PRICING_GOAL`: price, charge, rate, fee, how much). The rule: in the opener (and the forward, off a known path) A may be introduced with ONE thing A sells or teaches and who it is for ("Kay runs a routine course for people with acne-prone skin") when it is relevant to D's work (a brand deal, a podcast, a collab); a credential, never a product pitch or a link; never more than one offer per message, never an unlisted one, never a price unless the goal is about pricing. The ask to B may mention it in a few words only when B wouldn't already know it (closeness ≤ 2); at closeness 3 it is left out. Without offers the prompt is byte-for-byte what it was.

The prompt states the rubric below; `lib/messages.lint.ts` checks the same rules in code. Inputs: A's name, `goal.intent` and `goal.domain`, `aboutA`, **TODAY** (YYYY-MM-DD), the path with headlines, A's note on how they know B (verbatim, with closeness), the B–D evidence (strongest first; the org evidence on a company path), the hooks, and, for style `mine`, the style card and 2–3 writing samples.

Each hook is shown with its date and tense: a date written in the hook's text ("November 25, 2026", "25 Nov 2026", "2026-11-25") wins over its page date (`hookWhen`, which uses `hookAge`). Before TODAY is labelled "already happened: past tense", after it "upcoming", more than 18 months back "OLD (over 18 months ago): history only, never the lead or the thing to act on", and with no date "date unknown: no tense claims". The hook to lead with (`newestHook`: the soonest upcoming one, else the latest past one within 18 months) is marked "NEWEST: lead with this one"; the opener's first sentence and the first talking point use it. Hooks keep the order they were found in.

**Round three (D38 second follow-up):**
- **Structure patterns.** 6 of 7 asks were "A, or B?", 7 of 7 asks to B said "I've written a short blurb you can forward" plus a pass line, and 6 of 7 forwards ended "Can I send you her email?". The model writes one path at a time, so the prompt picks one of 5 structurally different patterns per message (`TOB_PATTERNS`, `FORWARD_PATTERNS`, `TOD_PATTERNS`), index = FNV-1a hash of `pathId + ":toB"` (and so on) mod 5 (`patternsFor`), and names it: "Structure for this message: …", "The ask's shape for this message: …". The ask list names options to pick ONE from, never "X, or Y?"; seven easy outs instead of four; both template sentences are banned. Not linted.
- **Big shared employer.** On a company path whose org matches `BIG_ORG` (university, college, hospital, government, ministry, bank, Metropolitan), the ask to B must not open on the org: it leads with why A wants to meet D, from the NEWEST hook, and mentions the org later as context ("since you're both at …"). Round three: "Hi Ivy, I know you're at University of Toronto, in the same university as Hannes Röst."
- **Facts about people.** Never add a detail to A's numbers, audience or experience that ABOUT A or the offers don't state ("8k followers on Bluesky", never "8k followers, mostly indie developers"); never promise something A didn't offer; never he/she/his/her/him for A, B or D unless the inputs use that word for them.

**Round four (D38 third follow-up):**
- **No invented first-person claims.** A hook about D is evidence that D did something, never that A consumed it. Never "I watched / read / listened to / saw / loved / keep thinking about / have been following / caught your …" (or "Kay also read …", or "your episode stuck with me") unless ABOUT A or A's note says so; say what D did ("you released…", "your episode with…", "you wrote that…"). Never A–B or A–D history the note doesn't state ("recent conversations", "existing connection", "when we spoke"). toB and toD are in A's first person, never A's name in the third person.
- **Pools, one line per path.** The easy out is one line from `EASY_OUTS` (8), the forward's ending one from `FORWARD_ENDINGS` (7, A's first name filled in), and the note offer in the ask to B one of `TOB_NOTES` (5 wordings, or "don't mention the note"), each picked by FNV-1a of `pathId + ":easyOut"` / `":ending"` / `":note"` (`patternsFor`) and named in the prompt. The patterns no longer carry those lines themselves. Every `TOD_PATTERNS` shape ends on a question (the statement shape "I'd love to be considered for …, if it fits." is gone; "a one-page summary" is no longer the default thing to send).
- **Courtesy floor, whatever the style card says.** toB and toD open with a greeting that names the person ("Hi Glen,", "Hey Glen," or "Glen," as A's style has it); at most one exclamation mark per message.
- **Dated hooks.** A hook dated more than 12 months back is shown with "over a year ago: say the year with its month ("in August 2025")". (Round five: 6 months.)
- **Sourced talking points.** withD points carry the hook's url, or come from the evidence or A's note (url null); a point with no source is left out, never padded. withB topics come from the A–B relationship only (A's note, or the B–D link B was part of), the ask, and what's in it for B.

**Round five (D38 fourth follow-up):**
- **One ask.** Never a second request joined on ("…, and would you share your creator brief in return?" in 2 of 9 live openers): one question mark in the ask.
- **Links as the evidence tells them.** Each edge goes to the prompt with its `says` sentence, the right way round (`orientLinks`, as for the why), in HOW B KNOWS D and in a `LINKS` line: the only words for how the people are connected. Never "collaborated", "collaboration", "partnership", "worked together" or "working relationship" unless the relation is that; a tag or a mention in someone's post is not a collaboration, a shared employer is not working together, and between A and B only A's note counts (live: "Alec and Sam's existing working relationship" from a tap; "including the OLIPOP collaboration" when D was only tagged in someone else's post).
- **Hook kinds.** A hiring post or job ad (unless the goal is a job) is shown `JOB AD: never the opener`; a hook where D was only tagged or mentioned is shown `TAGGED: someone else's post, not D's work`. `newestHook` skips both while another dated hook exists (live: "you posted that Cocokind is hiring a Senior Graphic Designer" as Maggie's opener). Words go in D's mouth ("you said…") only when the hook says D said them.
- **Time words.** A hook within 90 days is shown `RECENT`; "recently", "just", "lately", "last week" and "this month" only for those. A hook more than 6 months back carries its year with its month (was 12; live: "December 19" for Dec 2025, "recently picked apart" for a Feb 2026 post).
- **Signed and in the right voice.** A sign-off carries A's first name; the forward, in B's voice, never names B ("creators like me", not "creators like Glen").

**The rubric (what a founder who has sent a thousand warm intros would send):**

| Message | Rule |
|---|---|
| **Ask to B** (`toB`) | ≤ 90 words. Opens with a greeting that names B; a sign-off, if any, carries A's first name. Within the first two sentences, names the shared thing: what the B–D evidence is about (the panel, the episode, the project), or on a company path that B is at the org with D (a big org: not as the opener, see above). A's note can come first. One concrete ask (an intro to D, why D in one clause). Exactly one easy out: the path's `EASY_OUTS` line, as written or in a few words. The note to forward is mentioned the path's `TOB_NOTES` way, or not at all. Shape: the path's `TOB_PATTERNS` entry |
| **Forward to D** (`forwardable`) | ≤ 70 words, written as B would send it (B's plain voice, A in the third person by name, never B's own name: `b_third_person`). Says why A is relevant to D's actual work, from a hook or the evidence. Shaped by the path's `FORWARD_PATTERNS` entry; ends with its `FORWARD_ENDINGS` line |
| **Opener** (`toD`) | ≤ 60 words. Opens with a greeting that names D. The first sentence after it names D's own recent thing from the hooks, in the right tense, never a job ad (`hook_kind`, unless the goal is a job). "Recently" and the like only for a hook ≤ 90 days old (`stale_recent`); a hook over 6 months old carries its year (`hook_year`). No flattery adjectives. Never claims anyone suggested, recommended or endorsed the contact |
| **The ask's next step** | One ask, a question (one of the last two sentences has a "?"), never "X, or Y?", never "if it fits", never a second request ("…, and would you…?", "in return", two "?" in the last three sentences: `double_ask`); its shape is the path's `TOD_PATTERNS` entry. Follows the goal, not "a 15-minute call" every time: podcast → a guest slot or a 10-minute pre-call; agency or contractor → a scoping call or a reply with how they work; investor → a 20-minute intro; mentor → a short meeting or a reading suggestion; brand deal → their creator brief or a sample; job → a referral or 20 minutes on the team |
| **Things to talk about** | 3 per person, each a topic noun phrase (≤ 12 words), never an instruction ("Mention…", "Ask…") or generic ("your journey"). For D: from a hook (with its url) or the evidence; an unsourced point is dropped, never padded (fewer than 2 when 2 sources exist triggers the regeneration). For B: from the A–B relationship only (A's note or the B–D link B was part of), then the ask, then what's in it for B |
| **Links between people** | Only the stored relation's verb (`LINKS`): never collaboration, partnership, "worked together" or a working relationship unless the edge says so (B–D), a hook that is D's own says so (D), or A's note does (A–B) (`overstated_link`). An ask for a collaboration is not a claim |
| **Everywhere** | Only the facts given; no invented urls; brackets closed (`parens`); no links or placeholders (the Path Card link is sent separately by the UI and Text StanLead); plain words, never internal vocabulary; offer back only what fits the other person's level. Banned: "I hope this finds you well", "reaching out", "touch base", "synergy", "passionate", "huge fan", "pick your brain", "circle back", "leverage", "excited to connect", "quick question", plus filler measured live: "I'll be direct", "crossed paths", "that's partly why I'm writing", "thank you for considering", "what days work for you" |

**Variants:**
- **`style: "mine"`:** adds A's style card and 2–3 samples, and "write the way A writes". **`style: "generic"`:** drops them and adds "Write in a clear, friendly, neutral tone: medium-length sentences, "Hi {name}," to open, "Thanks," to close, no slang, no emoji." The results screen toggles between **Your voice** and **Generic** (#20).
- **No writing samples:** "Your voice" has nothing to copy, so `messagesInput` writes the generic prompt for it (stored as style `mine`, so the default tab is filled; the Generic tab is then a cache hit with the same text). Step 7 emits `debug { kind: "messages", detail.note: "No writing samples from your links: Your voice uses the generic style" }`.
- **`tone`** (`casual` or `formal`) from `POST /api/messages` adds one line to the prompt.
- **Known path:** only `toD`, `subjectLine` and `talkingPoints.withD`, plus "A and D have a public connection: {edge}. Write as a re-connection; no intro is needed."
- **Company path:** `toB` asks B for an introduction to a colleague and must not claim B knows D personally.
- **Chain (D50), A → B → C → D:** the input adds `c` (C's name, headline, org) and `cEdges` (the C–D evidence; `edges` is B–C) or `cOrg` (C's org evidence when the C–D hop is a shared org), and the prompt says "B AND D: no public link". `toB` (≤ 90 words) opens with what HOW B KNOWS C is about and asks one thing: would B introduce A to C (by name), who is linked to D (with the LINKS verb), so C might pass A on; `forwardable` (≤ 70) is B's note to C (who A is, that A hopes to reach D, why C), ending with a tiny next step for C; additive `forwardableToD` (≤ 50) is C's short note to D in C's voice ("{B} asked me to pass this along", never a history with A), saying why A fits D's work; `toD` is the opener after the intro. Every other rule is the same (one ask, sourced facts, pronouns, greetings per the style card). Lint: `b_knows_d` (**BLOCKING**, `bKnowsD`): in the ask "you know {D}", "your colleague {D}", "you and {D}", "introduce me to {D}"; in B's note "I know {D}", "my colleague {D}"; in C's note, the opener or the subject "{B} knows you"; `repairMessages` drops such a sentence. `c_name`: the ask doesn't name C. `forwardableToD` must name A (`a_name`) and gets the pronoun, invented-fact, banned-phrase and length checks of the forward.

### Voice style card (`prompts/styleCard.ts`, fast, temperature 0)

Once per run, when A has writing samples (step 1 keeps only passages verified on A's own pages: the model's picks plus, since the D38 follow-up, the Stan Store bio and descriptions, first-person lines and A's newsletter posts read in code), one fast call turns them into a style card: `{ sentenceLength, formality, greeting, signOff, emoji, punctuation, phrases }`. Phrases are kept only if they appear in the samples (at most 3). The card is stored in `snap.normalized.styleCard` (additive), the three paths written in parallel share one call, and step 7 runs it alongside the hooks. Raw samples alone gave Your voice and Generic near-identical text in a live check; the card names the habits the writer has to copy (no greeting, commas only, "tell you the truth").

### After generation

- **Check claims in code:** every proper noun in the output must appear in the prompt's inputs (`unknownProperNouns`).
- **Lint against the rubric** (`lintMessages` in `lib/messages.lint.ts`, pure): word limits; banned phrases (all fields); flattery in the opener; the shared thing early in the ask; A's name and D's work in the forward; the opener leading with a hook; endorsements in A's own messages (`toD`, subject); square-bracket or `{{…}}` placeholders; more than one easy-out sentence; internal vocabulary (org evidence, direct route, company path, ring, orbit, edge, snapshot, B/D as names); a past hook written as upcoming; A's offers (D44 follow-up): a titled offer (a Title Case run or quoted phrase with an offer noun: course, call, masterclass, guide, template…) must be one of the input offers, a normalised substring either way ("Routine Course" for "4-week oily-skin routine course"), or something the inputs already name (D's "Creator Program" in a hook) (`offer_unknown`); a message naming two or more input offers (whole title or its last two words) fails (`offer_count`); a "$" amount must be an offer's price or appear in the evidence or hooks (`offer_price`); and at closeness 3 the ask to B names no offer (`offer_to_b`); generic, instruction-like or unsourced talking points; and any url or domain cited (in text or a talking point) that isn't one of the inputs' receipts. D38 second follow-up: a gendered pronoun (she/her/hers, he/him/his) whose set the inputs never use (in the forward only A's own inputs count, since the forward talks about A) (`pronoun`); a number of followers, subscribers, readers, clients… whose number isn't in the inputs, or whose descriptor ("8k engaged followers", "followers, mostly indie developers and game fans") has a word the inputs don't (A's own number: only A's inputs) (`invented_fact`, `inventedAudience`); on a big-org company path, an ask to B whose first sentence after the greeting names the org (`big_org_lead`; `shared_ref` is skipped there); an old hook written as upcoming (`past_as_future`); `hook_first` reads only hooks that aren't old. D38 third follow-up (round four): a first-person consumption or opinion claim ("I watched / read / saw / loved / keep thinking about / have been following / caught your…", "{A} also read…", "…stuck with me") unless ABOUT A or A's note states one; D50 follow-up (`inventedDeeds`): a claim that A wrote, posted, blogged, commented, shared, reached out to / messaged, met / spoke with or attended something, with A as "I" / "we" in A's own fields (toB, toD, subject, points), A's name in any field, or he/she/they in a forward when the last person named before it is A, unless A's own words (`aOwn`, else ABOUT A, plus A's note) use that verb ("Kenny wrote about your Shopify Foundations role" in C's note to D; "I wrote a short note below" is about the message and passes); and A–B history ("recent conversations", "existing connection", "when we spoke") unless A's note mentions talking (`invented_fact`, `inventedClaims`); toB or toD without a greeting naming the person in its first 6 words (`greeting`); more than one "!" in a message (`exclaim`); an opener whose last two sentences have no "?" (`ask_question`), and "if it fits" anywhere (`banned`); a hook dated over 12 months back whose month is mentioned without its year (`hook_year`); fewer than min(2, sources) withD points that have a hook url or come from the evidence or A's note (`few_points`). `pronoun` and `invented_fact` are **BLOCKING**.
- **Sourced points in code** (`sourcedPoints`): a withD point without a url gets the url of the hook it shares two distinctive words with (names and D's org don't count); one tied to the evidence or A's note keeps url null; anything else is dropped before the lint.
- **One regeneration** (strong) if either check fails, with "Do not mention: {words}" and "Your last draft broke these rules; fix every one: …" (a length line says the exact cut: "toD: length (69 words, limit 60: cut at least 9 words)"). The draft with fewer problems is kept (an unknown proper noun counts double). If it is still over a word limit, `fitWords` cuts it at sentence boundaries (greeting and sign-off lines kept; middle sentences dropped from the end first so the hook and the ask survive; else the longest run of whole sentences from the start), never inside a sentence, and the lint runs again. Round three kept two openers at 69 and 61 words. A BLOCKING issue counts three. Unknown words still there are emitted as `flagged`; the UI underlines them.
- **Deterministic repair, round five additions:** the opener keeps its first ask (cut at ", and would you…" / "in return", or the earlier of two questions near the end goes: `oneAsk`); "recently" and the like go from a sentence about a hook over 90 days old; a comma clause that upgrades a link is dropped (a talking point that does is dropped); B's name in B's forward becomes "me" / "my" (else the sentence goes); an unclosed "(" loses its fragment to the sentence end; a bare sign-off ("Thanks,", on its own line or ending the last line) gets A's first name on the next line.
- **Round six (D38 fifth follow-up): stale targets, B's real employer, closeness, brand voice, reactions.** `messagesInput` passes `Target.stale` (`d.stale = { kind, reason }`), B's own org (`b.org`, from `people[B]`) and A's own words (`aOwn` = the about and goal as typed). The prompt adds `D MAY HAVE MOVED ON: {reason}` with a past-tense rule ("Dina was Brand Manager at Province Apothecary until November 2025"; never "you're at {org} with {D}" or "you both work at {org}"), and on a company path to a stale D the shared thing becomes "{B} is at {org}, where {D} used to work"; `WHERE B WORKS` lists `b.org` and B's headline as the only employer the messages may give B, and when neither names the path's org the ask must not say "you're at {org}" and tells only what the org evidence shows. Closeness steers tone and is never stated; nobody says "like ours" / "our brand" for D's company; a hook marked `REACTION` (D only liked or commented on a post) is never the opener or a talking point (`newestHook` skips it too). New lint rules, each with a code repair: `stale_present` (any field puts a stale D at the org in the present: "at {org} with {D}" becomes "at {org}, where {D} used to work", anything else is dropped; not for kind `stopped_segment`), `b_org` ("you're at X" in toB, or "I'm at X" in the forward, where X isn't B's org or in B's headline: a leading "since you're at X," clause is cut, else the sentence goes), `closeness` ("I know you well", "since we're close": the sentence goes, a greeting that opened it stays), `voice` ("like ours" / "our brand" in toB or toD when A isn't at D's org, and always in the forward: replaced by D's org name), and `hook_kind` now also covers a point that starts "Liking / Liked / Reacted to / Commented on" (dropped) and an opener that leads with "you liked…" (that sentence goes). Pronouns: with `aOwn` given, the model-written ABOUT A and intent are no longer a source of A's pronoun (the forward shipped "she's looking" from the model's own "She also runs…"); the subject line is now repaired like every other linted field; a subject pronoun turned into a name makes a following possessive "their" ("Erin is looking for their first paid deal"). The why input carries `stale` too (`whyInput`, D47) with the same past-tense rule in `prompts/why.ts`; `whyStale` (lint) is used by the eval (`checkWhyStale`), and `checkMessageRoundSix` reports the new message rules.
- **Deterministic repair** (`repairMessages`, round four) on the kept draft, then the word limits again: a sentence with an invented consumption claim keeps its clause when it has one ("I saw that you were named…" → "You were named…"; "…stuck with me" is cut off) and is dropped otherwise, as is one with an invented audience detail, a history claim or an invented deed of A's (D50 follow-up, read across the whole field so a pronoun finds its person); a pronoun the inputs never use becomes the name of the last person named before it ("since he leads the agency" → "since David leads the agency"; "he's looking" → "Marcus is looking"; A's name in the forward), and a sentence with no one to refer to is dropped; a talking point that breaks either rule is dropped. Always: a greeting naming the person is added to toB and toD when missing ("{Hi|the card's plain greeting word} {first name},"), extra "!" become ".", "?." becomes "?", and an old hook's month gets its year. So invented claims and pronouns never ship. Any other lint failure never blocks the run: it is logged as `debug { kind: "messages", tag: "messages.lint", note }`.
- Emit `messages.ready { pathId, messages, flagged? }` as each path finishes.
- Store in `snap.messages[pathId]` (style `mine`), or `snap.messages[pathId + "#generic"]`.

```ts
const COMMON_CAPS = new Set(["I", "I'm", "I'd", "I've", "I'll", "Hi", "Hey", "Hello", "Thanks", "Thank", "Best", "Cheers",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
  "LinkedIn", "Instagram", "TikTok", "YouTube", "Twitter", "X", "Zoom", "Google", "Gmail", "Stan"]);

export function unknownProperNouns(m: Messages, inputs: string): string[] {
  const allowed = new Set(tok(norm(inputs)));
  const tp = [...m.talkingPoints.withB, ...m.talkingPoints.withD.map(p => p.point)];
  const text = [m.toB, m.forwardable, m.toD, m.subjectLine, ...tp].filter(Boolean).join("\n");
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

**StanLead never sends anything on the user's behalf.** The user copies messages or shares the Path Card.

---

## Step 8 · Earn a link (`8-fallback.ts`)

**Timeout 20 s.** Runs only when step 6 found **no paths**. A judge's random goal always ends with something useful.

1. Use `snap.focusD` (the target tab the user was on when they pressed Find my path), else D1 (`earnTarget`). A target marked stale by step 6's refit (D47) is passed over for the first target that still fits, focused or not; it is used only when no other target is left, and then its `why` in the prompt says its own latest post suggests it may no longer fit (do not plan as if it does) and `Fallback.note` is "{D.name} may no longer fit: {reason}."
2. Get its hooks (prefetched or gathered now). **Late refit (D47 follow-up):** hooks often first arrive here, after step 6's refit ran without them (live round 5, b1: rank done in 1 ms, hooks at 65.7 s, no refit). So when the pick has hooks and is not already stale, the same refit as step 6 runs for it alone (`lateRefit`: `refitInput` and `staleFrom` from step 6, `prompts/refit.ts`, fast model, temperature 0, a 3 s budget `LATE_REFIT_MS`, verdicts remembered per run by the target's inputs and hooks). A "no" sets `Target.stale` exactly as step 6 does, with `step.progress` "Checked {name} against their latest posts: may no longer fit ({reason})", and item 1 picks again (that target is checked too; at most 2 checks). A failed or timed-out call changes nothing. Step 6's own verdict memo is private to `6-rank.ts`, so a target step 6 already found still fitting is asked once more here (one fast call, no-path runs only).
3. One strong-model call (`prompts/fallback.ts`). Today's date (`input.today`, default the current date) is in the prompt and every hook carries its date label (§ Hooks):

```
{A.name} wants to reach {D.name} ({D.headline}) for this goal: {goal.intent}.
[when aboutA] Who's asking: {aboutA}
[when A has offers, D44] What {A.name} sells (Stan Store, titles as written): "{title}" ({kind}); … (at most 3). For: {audience}
There is no warm path yet.
[when D has an org] {D.name} works at {org} now. Keep every step about {D.name} and {org}: a hook from an earlier job may be the topic of a comment, but never suggest promoting, reviewing or tagging another company's product.
What {D.name} has done (with sources):
- {hook} ({url}, posted {date}) [PAST: happened 2026-11-25] | [UPCOMING: 2027-01-20] | [undated] | [OLD: 2020, history only]   (+ " [NEWEST]" on newestHook)
     round five: + ` [over 6 months ago: write "December 19, 2025", never "recently"]` or ` [over 90 days ago: never "recently" or "just"]`, ` [JOB AD]`, ` [TAGGED: someone else's post]`; newestHook skips job ads and tags while another dated hook exists
Today is {YYYY-MM-DD}.
Write 3 steps {A.name} can take this week so {D.name} knows who they are before they ask for anything.
Write like a well-connected friend who knows this space giving advice over coffee, not a growth-hack list.
Each step: starts with a verb and names one specific thing from a source (with its date if known);
is something a peer in {A.name}'s field would do; is doable this week; has a "why" of one short clause;
action and why together under 30 words.
Dates: [PAST] only in the past tense, never attend/join/register; attend only [UPCOMING]; assume [undated] may be over.
Age: [OLD] is more than 18 months old: never the thing a step acts on (no commenting on, replying to, sharing or congratulating an old post), only background. Steps act on [UPCOMING], [undated] or [PAST], starting with [NEWEST]. Prefer what {D} posted, said or did over a comment {D} left on someone else's post.
Reach (round five): every step acts toward {D}: names {D} or acts on {D}'s own post, page or channel; never writes to, asks or messages anyone else; at least one step reaches {D} directly (a reply, a comment or a short note); reading and taking notes is never a step on its own. Never a step on a job ad or hiring post (unless the goal is a job) or on a post {D} was only tagged in as if it were theirs.
About {A}: use only what this prompt states about them; never add experience, skills, numbers or audience details. Call {D} by name or they/their unless the sources use he or she.
Never write "engage with their content", "add value", "get on their radar", "as a fan".
[when A has offers] {A.name}'s offers: one step may use ONE of them, by its title or a shorter piece of it, when it fits {D.name}'s work (e.g. "Send them your routine course's outline" rather than "share your expertise"). Never more than one offer in a step or a plan, never an offer not listed, never a price, never a sales pitch.
Each step must use one of the hooks above. [when every hook is OLD] They are all [OLD]: base the steps on {D}'s current role at {org}, cite a hook's url, and name the old hook only as background.
Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. their Nov 25 session post on LinkedIn","url":"hook url","why":"<= 8 words"}]}
Use only the facts given.
```

4. Drop any step whose `url` isn't one of the hook URLs. Then the dates (round six, `datePlan`): every month mention with no year in a step's action, where or why gets the year of the source the step cites, when that source is dated (the date in its text wins over its page date) and the month is the source's ("Aug 31" → "Aug 31, 2026"). The prompt asks for the year on every date ("Nov 25, {year}"), and `planIssues` (eval) flags any date still without one, whatever its age; a hook D only liked or commented on is tagged ` [REACTION: …; never a step's topic]`. Emit `fallback.ready { fallback: { dId, steps } }`.
5. If there are no hooks, the same prompt's "no hooks known" branch plans from the target's checked sources instead (its source quote, its org evidence and its verified edges with people other than A, at most 5), and a step must cite one of those urls. Only a target with neither hooks nor sources gets `steps: []`; the UI then shows "Try another target" and the target tabs.
5a. **No target at all (D41 follow-up).** Step 8 never emits an empty plan for a run with no target. `fallbackPrompt.buildNoTarget` gets A's goal and about, the spec's roles, org types, example orgs, must-haves and ties, and the pages step 3 read (`snap.searchSources`), and asks for 3 steps that find the one person who can say yes this week, each naming who to look for on one of those pages. Steps whose url isn't one of them are dropped (rule 3). If the model gives nothing usable, code writes one plain step per page (`findSteps`: `Open "{title}" and find who the {role} is there`). `dId` is `""`, and `targetSources(snap, "")` returns those pages, so the eval checks the steps against them. With no pages at all, the plan is `{ dId: "", steps: [], note }`, where `note` (additive) is one honest sentence: "StanLead found no public pages for this goal, so there's nothing sourced to plan from yet: try naming an organisation or a person in the goal."
6. The eval checks that no message (both styles, every field) and no earn-a-link step names an offer A doesn't sell (`checkOfferMentions`, blocking): every titled offer must be one of `normalized.offers` or a thing the inputs already name.
7. The eval checks every stored step (`checkFallbackQuality`, blocking): its url is a known hook or source, action + why is at most 40 words, no banned phrase (`BANNED_PHRASES` in `prompts/fallback.ts`), and it never says attend/join/register for an event whose parsed date is before the run's date.
