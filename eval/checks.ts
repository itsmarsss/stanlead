// The eval's checks (dev/docs/07-cache-ops-testing.md § Checks, #25). Pure over a finished run:
// the snapshot, its events, the model calls it made and a page-text lookup (the cache). Two kinds:
//  - output checks: everything the run stores or shows is re-checked (edges and org evidence
//    against the cached page, links only from hooks, frozen Path Cards). Any failure blocks the demo.
//  - model audit: the raw model replies, checked the same way, to count bad outputs the
//    pipeline's guards caught (a made-up quote, a link the prompt never gave). Caught is fine;
//    an output check failing means one got through.
import { cacheKey, get } from "../lib/cache";
import { freezePayload, isCardError } from "../lib/cards";
import { offersOnPages } from "../lib/handles";
import { hooksWithPlaces } from "../lib/hooks";
import { placeIsTheirs, placeOnPage, samePlace } from "../lib/places";
import type { RunEvent } from "../lib/events";
import { messagesInput, msgKey, unknownProperNouns } from "../lib/messages";
import { BIG_ORG, lintMessages, offerContext, unknownOffers, whyInverted, whyPronoun, whyStale } from "../lib/messages.lint";
import { LARGE_WORDS, orientLinks } from "../lib/prompts/why";
import { whyInput } from "../lib/steps/6-rank";
import { messagesPrompt } from "../lib/prompts/messages";
import { canonicalUrl } from "../lib/search";
import { targetSources } from "../lib/steps/8-fallback";
import { dateLabel, hookAge } from "../lib/hooks";
import { ATTEND_RE, BANNED_PHRASES, MAX_STEP_WORDS, planIssues } from "../lib/prompts/fallback";
import { orbitKey, peopleUrl } from "../lib/testing/fakeFetch";
import type { AuthorMatch, Edge, Page, Person, Place, RunSnapshot } from "../lib/types";
import { acceptEdge, orgEvidenceOk, pageAuthorMatch, verifyQuote, type NameRef } from "../lib/verify";

export type PageText = (url: string) => string | undefined;
// The cached page's title, for the D42 byline check ("… | by Anthony L. Wolf | Medium").
export type PageTitle = (url: string) => string | undefined;

export const cachedPageTitle: PageTitle = url => {
  const hit = get<Page | { failed: true }>(cacheKey("page", canonicalUrl(url)));
  return hit && !("failed" in hit) ? hit.title : undefined;
};

// D42: who wrote the cited page, recomputed from the url, title and text exactly as the run did.
function authorOf(e: Edge, from: Person, text: string, pageTitle: PageTitle): AuthorMatch | null {
  if (!e.authorMatch) return null;
  return pageAuthorMatch({ url: e.evidenceUrl, title: pageTitle(e.evidenceUrl) ?? "", text }, { ...refOf(from), handles: from.handles, urls: from.urls });
}

export type CheckResult = {
  name: string;
  checked: number;
  failures: string[];
  skipped?: number;          // items with nothing to check against (e.g. a LinkedIn snippet, never cached)
  blocking: boolean;         // a failure here fails the eval (exit 1)
};

export type ModelCall = { prompt: string; reply: unknown };
export type Caught = { kind: "quote not on its page" | "link not in the prompt"; where: string; detail: string };

const refOf = (p: Pick<Person, "name" | "aliases" | "handles">): NameRef => ({ name: p.name, aliases: [...p.aliases, ...p.handles] });
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function result(name: string, blocking: boolean): CheckResult {
  return { name, checked: 0, failures: [], blocking };
}

// ---- Output checks ----

/** Every stored edge passes acceptEdge again on the cached page it cites (with its D42 author match, recomputed). */
export function checkEdges(snap: RunSnapshot, pageText: PageText, pageTitle: PageTitle = cachedPageTitle): CheckResult {
  const r = result("Edges re-verified (acceptEdge)", true);
  r.skipped = 0;
  for (const e of snap.edges) {
    const from = snap.people[e.from], to = snap.people[e.to];
    if (!from || !to) { r.checked++; r.failures.push(`${e.id}: a person on the edge is missing from the run`); continue; }
    // A's own data (D29) has no public page to re-check; it is labelled as theirs, never as evidence.
    if (e.evidenceVia === "import" || e.evidenceVia === "screenshot" || e.evidenceVia === "memory" || e.evidenceVia === "linkedin") { r.skipped++; continue; }
    const text = pageText(e.evidenceUrl);
    if (text === undefined) {
      if (e.evidenceVia === "snippet") { r.skipped++; continue; }
      r.checked++; r.failures.push(`${from.name} – ${to.name}: page not in the cache (${e.evidenceUrl})`); continue;
    }
    r.checked++;
    // D42 author may be either end (direction follows the relation, so the host is `from` even
    // when the guest wrote the page): try the stored direction, then the other way round.
    let ok = acceptEdge(e.evidenceQuote, refOf(from), refOf(to), text, authorOf(e, from, text, pageTitle));
    if (!ok.ok && e.authorMatch) ok = acceptEdge(e.evidenceQuote, refOf(to), refOf(from), text, authorOf(e, to, text, pageTitle));
    if (!ok.ok) r.failures.push(`${from.name} – ${to.name}: ${ok.reason} on ${e.evidenceUrl} ("${short(e.evidenceQuote)}")`);
  }
  return r;
}

/**
 * D42: every edge credited to its author's own page still has that author match when recomputed
 * from the cached page (same kind: handle or byline), and the quote passes only through it.
 * LinkedIn results are never cached, so those edges are skipped (they were checked on title + snippet).
 */
export function checkAuthorMatches(snap: RunSnapshot, pageText: PageText, pageTitle: PageTitle = cachedPageTitle): CheckResult {
  const r = result("Author matches re-derived (D42)", true);
  r.skipped = 0;
  for (const e of snap.edges) {
    if (!e.authorMatch) continue;
    const from = snap.people[e.from], to = snap.people[e.to];
    const text = pageText(e.evidenceUrl);
    if (!from || !to || text === undefined) { r.skipped++; continue; }
    r.checked++;
    // The edge's direction follows the relation (hosted, not guest_of), so the author can be either end.
    const gotFrom = authorOf(e, from, text, pageTitle);
    const gotTo = gotFrom === e.authorMatch ? null : authorOf(e, to, text, pageTitle);
    const [author, other, got] = gotFrom === e.authorMatch ? [from, to, gotFrom] : [to, from, gotTo];
    if (got !== e.authorMatch) { r.failures.push(`${from.name} – ${to.name}: ${e.evidenceUrl} is not either person's own page (${e.authorMatch} → ${gotFrom ?? gotTo ?? "none"})`); continue; }
    const ok = acceptEdge(e.evidenceQuote, refOf(author), refOf(other), text, got);
    if (!ok.ok) r.failures.push(`${author.name} – ${other.name}: "${short(e.evidenceQuote)}" isn't a first-person quote naming ${other.name}`);
  }
  return r;
}

/** Every org-ring person and every company path passes the org-evidence check again. */
export function checkOrgEvidence(snap: RunSnapshot, pageText: PageText): CheckResult {
  const r = result("Org evidence re-verified", true);
  r.skipped = 0;
  const one = (label: string, person: Person, org: string | undefined, ev: { url: string; quote: string; via?: "import" }) => {
    if (ev.via === "import") { r.skipped!++; return; }   // A's LinkedIn export (D29)
    const text = pageText(ev.url);
    if (text === undefined) { r.skipped!++; return; }
    r.checked++;
    if (!org) r.failures.push(`${label}: org evidence with no org`);
    else if (!orgEvidenceOk(ev.quote, refOf(person), org, text)) r.failures.push(`${label} @ ${org}: not supported by ${ev.url} ("${short(ev.quote)}")`);
  };
  for (const p of Object.values(snap.people)) if (p.orgEvidence) one(p.name, p, p.org, p.orgEvidence);
  for (const path of snap.paths ?? []) {
    if (path.kind === "chain" && path.orgLink) {
      // D50: the chain's shared-org hop; its evidence is nodes[orgLink]'s, re-checked like a company path's.
      const x = snap.people[path.nodes[path.orgLink]], y = snap.people[path.nodes[path.orgLink + 1]];
      if (!path.orgEvidence || !x) { r.checked++; r.failures.push(`chain ${path.id}: no org evidence`); continue; }
      one(`chain via ${x.name}`, x, x.org ?? y?.org, path.orgEvidence);
      continue;
    }
    if (path.kind !== "company") continue;
    const b = snap.people[path.nodes[1]], d = snap.people[path.nodes.at(-1)!];
    if (!path.orgEvidence || !b) { r.checked++; r.failures.push(`company path ${path.id}: no org evidence`); continue; }
    one(`company path via ${b.name}`, b, b.org ?? d?.org, path.orgEvidence);
  }
  return r;
}

/** Each target's source quote is on its source page. */
export function checkTargets(snap: RunSnapshot, pageText: PageText): CheckResult {
  const r = result("Target sources re-verified", true);
  r.skipped = 0;
  for (const t of snap.targets) {
    const text = pageText(t.sourceUrl);
    if (text === undefined) { r.skipped++; continue; }
    r.checked++;
    if (!verifyQuote(t.sourceQuote, text).ok) r.failures.push(`${t.person.name}: quote not on ${t.sourceUrl}`);
  }
  return r;
}

// The hooks the talking points read: gathered hooks plus the places A shares with the target (D39).
const hookUrls = (snap: RunSnapshot, dId: string) => new Set(hooksWithPlaces(snap, dId).map(h => canonicalUrl(h.url)));

/** Hooks cite a page the run actually read (their quotes were checked when they were made; only the url is stored). */
export function checkHooks(snap: RunSnapshot, pageText: PageText): CheckResult {
  const r = result("Hook pages were read", true);
  for (const [dId, hooks] of Object.entries(snap.hooks)) {
    for (const h of hooks) {
      r.checked++;
      if (pageText(h.url) === undefined) r.failures.push(`${snap.people[dId]?.name ?? dId}: "${short(h.hook)}" cites a page that was never read (${h.url})`);
    }
  }
  return r;
}

/** Talking-point links are hook links of the path's target, or null. */
export function checkTalkingPoints(snap: RunSnapshot): CheckResult {
  const r = result("Talking-point links are hooks", true);
  for (const path of snap.paths ?? []) {
    const ok = hookUrls(snap, path.nodes.at(-1)!);
    for (const style of ["mine", "generic"] as const) {
      for (const tp of snap.messages[msgKey(path.id, style)]?.talkingPoints.withD ?? []) {
        r.checked++;
        if (tp.url && !ok.has(canonicalUrl(tp.url))) r.failures.push(`${path.id} (${style}): "${short(tp.point, 40)}" links ${tp.url}`);
      }
    }
  }
  return r;
}

/** Earn-a-link steps each point at one of the focused target's hooks (its checked sources when it has none). */
export function checkFallback(snap: RunSnapshot): CheckResult {
  const r = result("Earn-a-link steps are hooks", true);
  if (!snap.fallback) return r;
  const dId = snap.fallback.dId;
  const ok = snap.hooks[dId]?.length ? hookUrls(snap, dId) : new Set(targetSources(snap, dId).map(s => canonicalUrl(s.url)));
  for (const s of snap.fallback.steps) {
    r.checked++;
    if (!ok.has(canonicalUrl(s.url))) r.failures.push(`"${short(s.action, 40)}" links ${s.url}`);
  }
  return r;
}

/** Earn-a-link steps read like a friend's advice: a known source url, at most 40 words (action + why),
 *  no banned growth-hack phrase, and never attend/join/register for an event dated before the run. */
export function checkFallbackQuality(snap: RunSnapshot): CheckResult {
  const r = result("Earn-a-link steps are concrete and dated right", true);
  if (!snap.fallback) return r;
  const dId = snap.fallback.dId;
  const hooks = snap.hooks[dId] ?? [];
  const known = hooks.length ? hooks.map(h => ({ url: h.url, text: h.hook })) : targetSources(snap, dId).map(s => ({ url: s.url, text: s.quote }));
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  for (const s of snap.fallback.steps) {
    r.checked++;
    const text = `${s.action} ${s.why}`;
    const what = `"${short(s.action, 40)}"`;
    const at = known.filter(k => canonicalUrl(k.url) === canonicalUrl(s.url));
    if (!at.length) r.failures.push(`${what}: url isn't a known source (${s.url})`);
    const words = text.trim().split(/\s+/).length;
    if (words > MAX_STEP_WORDS) r.failures.push(`${what}: ${words} words (max ${MAX_STEP_WORDS})`);
    const banned = BANNED_PHRASES.find(re => re.test(`${text} ${s.where}`));
    if (banned) r.failures.push(`${what}: banned phrase ${banned.source}`);
    if (ATTEND_RE.test(s.action) && pastEvent(`${s.action} ${s.where}`, at.map(k => k.text), runDay)) {
      r.failures.push(`${what}: attends an event that happened before ${runDay}`);
    }
  }
  return r;
}

// The step's own date when it names one, else its source's: past only if every dated source is.
function pastEvent(stepText: string, sourceTexts: string[], runDay: string): boolean {
  const own = dateLabel(stepText, runDay);
  if (own.label !== "undated") return own.label === "past";
  const labels = sourceTexts.map(t => dateLabel(t, runDay).label).filter(l => l !== "undated");
  return labels.length > 0 && labels.every(l => l === "past");
}

/** Every Path Card the run could freeze: people = path.nodes, receipts are stored (verified) edges, links are hooks. */
export function checkCards(snap: RunSnapshot): CheckResult {
  const r = result("Path Cards (frozen payload)", true);
  const stored = new Map(snap.edges.map(e => [e.id, e]));
  for (const path of snap.paths ?? []) {
    const p = freezePayload(snap, path.id);
    if (isCardError(p)) continue;                    // no messages yet: no card can be made from it
    r.checked++;
    const keys = Object.keys(p.people).sort(), nodes = [...p.path.nodes].sort();
    if (keys.join() !== nodes.join()) r.failures.push(`${path.id}: card people [${keys}] ≠ path nodes [${nodes}]`);
    for (const e of p.path.edges) {
      const s = stored.get(e.id);
      if (!s || s.evidenceQuote !== e.evidenceQuote || s.evidenceUrl !== e.evidenceUrl) r.failures.push(`${path.id}: receipt ${e.id} isn't a verified edge`);
    }
    const ok = hookUrls(snap, path.nodes.at(-1)!);
    for (const tp of p.talkingPointsWithD) if (tp.url && !ok.has(canonicalUrl(tp.url))) r.failures.push(`${path.id}: card talking point links ${tp.url}`);
  }
  return r;
}

/** The target's view of a card (no `k`) never carries the bridge token or toB. `json` is GET /api/cards/:id's body. */
export function checkTargetView(cards: { id: string; token: string; toB?: string; json: string }[]): CheckResult {
  const r = result("Target view hides token and toB", true);
  for (const c of cards) {
    r.checked++;
    if (c.json.includes(c.token)) r.failures.push(`${c.id}: the target view contains the bridge token`);
    if (c.toB && c.json.includes(c.toB)) r.failures.push(`${c.id}: the target view contains toB`);
    if (/"toB"\s*:/.test(c.json)) r.failures.push(`${c.id}: the target view has a toB field`);
  }
  return r;
}

/** Proper nouns in the messages that aren't in the prompt's inputs (the step-7 check). Reported, not blocking: it's a heuristic. */
export function checkMessageNames(snap: RunSnapshot): CheckResult {
  const r = result("Message names in the inputs", false);
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const unknown = unknownProperNouns(m, messagesPrompt.build(messagesInput(snap, path, style)));
      if (unknown.length) r.failures.push(`${path.id} (${style}): ${unknown.join(", ")}`);
    }
  }
  return r;
}

/**
 * Every place and every shared place (D39) passes the place check again on its cached page: the
 * quote is on the page and names the place, and its person is named near it. A shared place's
 * two sides really are the same place by the code's rule.
 */
export function checkPlaces(snap: RunSnapshot, pageText: PageText): CheckResult {
  const r = result("Shared places re-verified", true);
  r.skipped = 0;
  const one = (label: string, pid: string, p: { name: string; type: Place["type"]; quote: string }, url: string) => {
    const person = snap.people[pid];
    const text = pageText(url);
    if (text === undefined) { r.skipped!++; return; }
    r.checked++;
    const at = placeOnPage(p, text);
    if (at < 0) r.failures.push(`${label}: "${short(p.quote)}" doesn't back ${p.name} on ${url}`);
    else if (!person || !placeIsTheirs(refOf(person), text, at)) r.failures.push(`${label}: ${person?.name ?? pid} isn't named near the quote on ${url}`);
  };
  for (const [pid, list] of Object.entries(snap.places?.found ?? {})) {
    for (const p of list) one(`${snap.people[pid]?.name ?? pid} @ ${p.name}`, pid, p, p.url);
  }
  for (const s of snap.places?.shared ?? []) {
    const label = `shared ${s.place.name} with ${snap.people[s.personId]?.name ?? s.personId}`;
    const a = (snap.places?.found.a ?? []).find(p => p.url === s.urls[0] && p.quote === s.aQuote);
    if (!a) { r.checked++; r.failures.push(`${label}: A's side isn't one of A's checked places`); continue; }
    if (!samePlace(a, s.place)) { r.checked++; r.failures.push(`${label}: "${a.name}" isn't the same place`); continue; }
    one(`${label} (A's side)`, "a", a, s.urls[0]);
    one(`${label} (their side)`, s.personId, { ...s.place, quote: s.theirQuote }, s.urls[1]);
  }
  return r;
}

/** Every stored offer (D43) is on one of A's cached pages: A's links or A's Stan Store. */
export function checkOffers(snap: RunSnapshot, pageText: PageText): CheckResult {
  const r = result("Offers on A's store page", true);
  const offers = snap.normalized?.offers ?? [];
  const store = snap.normalized?.bookingUrl;
  const texts = [...snap.profile.links, ...(store ? [store] : [])].flatMap(u => pageText(u) ?? []);
  const kept = offersOnPages(offers, texts);
  for (const o of offers) {
    r.checked++;
    const k = kept.find(x => x.title === o.title);
    if (!k) r.failures.push(`"${short(o.title)}" isn't on A's pages`);
    else if (o.price && k.price !== o.price) r.failures.push(`"${short(o.title)}": price ${o.price} isn't on A's pages`);
  }
  return r;
}

/**
 * No message or earn-a-link step names an offer A doesn't sell (D44 follow-up): every titled offer
 * ("the Glass Skin Masterclass") must be one of normalized.offers, or a thing the inputs already name.
 */
export function checkOfferMentions(snap: RunSnapshot): CheckResult {
  const r = result("Offers named are A's offers", true);
  const offers = snap.normalized?.offers ?? [];
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const ctx = offerContext(messagesInput(snap, path, style));
      const texts = [m.toB, m.forwardable, m.forwardableToD, m.toD, m.subjectLine, ...m.talkingPoints.withB, ...m.talkingPoints.withD.map(p => p.point)];
      const bad = texts.flatMap(t => (t ? unknownOffers(t, offers, ctx) : []));
      if (bad.length) r.failures.push(`${path.id} (${style}): ${[...new Set(bad)].map(b => `"${b}"`).join(", ")}`);
    }
  }
  const f = snap.fallback;
  if (f?.steps.length) {
    const d = snap.people[f.dId];
    const ctx = [snap.normalized?.aboutA ?? "", snap.normalized?.goal.intent ?? snap.goal, d?.headline ?? "", d?.org ?? "",
      ...(snap.hooks[f.dId] ?? []).map(h => h.hook), ...targetSources(snap, f.dId).map(s => s.quote)].join("\n");
    for (const s of f.steps) {
      r.checked++;
      const bad = unknownOffers(`${s.action}\n${s.why}`, offers, ctx);
      if (bad.length) r.failures.push(`"${short(s.action, 40)}": ${bad.map(b => `"${b}"`).join(", ")}`);
    }
  }
  return r;
}

/** The why tells every link the right way round (round three: "Ale … was a guest of Glen" when Ale hosted Glen). Reported. */
export function checkWhyDirection(snap: RunSnapshot): CheckResult {
  const r = result("Why states each link the right way round", false);
  for (const path of snap.paths ?? []) {
    if (!path.why) continue;
    r.checked++;
    const bad = whyInverted(path.why, orientLinks(whyInput(path, snap)));
    if (bad) r.failures.push(`${path.id}: "${short(bad, 80)}"`);
  }
  return r;
}

/** Messages add nothing about people: no pronoun the inputs don't use, no invented audience detail (round three). Reported. */
export function checkMessageFacts(snap: RunSnapshot): CheckResult {
  const r = result("Messages invent no facts about people", false);
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const bad = lintMessages(m, messagesInput(snap, path, style, undefined, runDay)).issues
        .filter(x => x.rule === "pronoun" || x.rule === "invented_fact");
      if (bad.length) r.failures.push(`${path.id} (${style}): ${bad.map(x => `${x.field} ${x.rule} ${x.detail}`).join("; ")}`);
    }
  }
  return r;
}

const COURTESY = new Set(["greeting", "exclaim", "ask_question", "hook_year", "few_points"]);

/** Round four: toB and toD greet by name, one "!" at most, the opener asks a question, old hooks carry their year, 2+ sourced points. Reported. */
export function checkMessageCourtesy(snap: RunSnapshot): CheckResult {
  const r = result("Messages greet, ask and cite", false);
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const bad = lintMessages(m, messagesInput(snap, path, style, undefined, runDay)).issues.filter(x => COURTESY.has(x.rule));
      if (bad.length) r.failures.push(`${path.id} (${style}): ${bad.map(x => `${x.field} ${x.rule}`).join("; ")}`);
    }
  }
  return r;
}

const ROUND_FIVE = new Set(["double_ask", "overstated_link", "stale_recent", "hook_kind", "sign_off", "b_third_person", "parens"]);

/** Round five: one ask, links told with their own verb, no "recently" on an old hook, no job-ad opener, a named sign-off, B in the first person, closed brackets. Reported. */
export function checkMessageRoundFive(snap: RunSnapshot): CheckResult {
  const r = result("Messages ask once and tell links as they are", false);
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const bad = lintMessages(m, messagesInput(snap, path, style, undefined, runDay)).issues.filter(x => ROUND_FIVE.has(x.rule));
      if (bad.length) r.failures.push(`${path.id} (${style}): ${bad.map(x => `${x.field} ${x.rule}`).join("; ")}`);
    }
  }
  return r;
}

/** Round five: a why calls an org large only when the path is weakOrg and the org's name says so ("cocokind is a large organisation"). Reported. */
export function checkWhyOrgSize(snap: RunSnapshot): CheckResult {
  const r = result("Why calls an org large only when it is", false);
  for (const path of snap.paths ?? []) {
    if (!path.why) continue;
    r.checked++;
    const p = whyInput(path, snap);
    const org = p.nodes.at(-1)?.org ?? p.nodes[1]?.org ?? "";
    const hit = path.why.match(LARGE_WORDS);
    if (hit && !(p.weakOrg && BIG_ORG.test(org))) r.failures.push(`${path.id}: "${hit[0]}" for ${org || "an org"}`);
  }
  return r;
}

/** Round five: every earn-a-link step acts toward the target (never a third party), one reaches them, old dates carry the year. Reported. */
export function checkFallbackReach(snap: RunSnapshot): CheckResult {
  const r = result("Earn-a-link steps reach the target", false);
  const f = snap.fallback;
  if (!f?.dId || !f.steps.length) return r;
  const d = snap.people[f.dId];
  if (!d) return r;
  r.checked += f.steps.length;
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  r.failures.push(...planIssues(f.steps, d, snap.hooks[f.dId] ?? [], runDay));
  return r;
}

/** Round four: a why never gives anyone a gendered pronoun the quotes and shared context don't use. Reported. */
export function checkWhyPronouns(snap: RunSnapshot): CheckResult {
  const r = result("Why adds no pronouns", false);
  for (const path of snap.paths ?? []) {
    if (!path.why) continue;
    r.checked++;
    const bad = whyPronoun(path.why, whyInput(path, snap));
    if (bad) r.failures.push(`${path.id}: ${bad}`);
  }
  return r;
}

const ACT_ON = /\b(comment\w*|repl(y|ies|ied)|respond\w*|shar(e|es|ing)|congratulat\w*|react\w*|reshar\w*|repost\w*)\b/i;

/** Earn-a-link steps never act on a hook more than 18 months old (round three: "Comment on his March 2020 … post"). Reported. */
export function checkFallbackFresh(snap: RunSnapshot): CheckResult {
  const r = result("Earn-a-link steps act on fresh hooks", false);
  if (!snap.fallback) return r;
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  const old = new Set((snap.hooks[snap.fallback.dId] ?? []).filter(h => hookAge(h.hook, h.date, runDay).label === "old").map(h => canonicalUrl(h.url)));
  for (const s of snap.fallback.steps) {
    r.checked++;
    const stale = old.has(canonicalUrl(s.url)) || hookAge(s.action, undefined, runDay).label === "old";
    if (stale && ACT_ON.test(s.action)) r.failures.push(`"${short(s.action, 60)}" acts on an old hook`);
  }
  return r;
}

/** The earn-a-link target is never one marked "may no longer fit" (D47) while a target that still fits exists. Reported. */
export function checkFallbackTarget(snap: RunSnapshot): CheckResult {
  const r = result("Earn-a-link target still fits", false);
  if (!snap.fallback?.dId) return r;
  r.checked++;
  const d = snap.targets.find(t => t.person.id === snap.fallback!.dId);
  const other = snap.targets.find(t => !t.stale);
  if (d?.stale && other) r.failures.push(`${d.person.name} may no longer fit (${short(d.stale.reason, 60)}), but ${other.person.name} still does`);
  return r;
}

const ROUND_SIX = new Set(["stale_present", "b_org", "closeness", "voice", "hook_kind"]);

/** Round six: a stale target in the past tense, B's employer from B's own profile, no stated closeness, nobody speaking as D's brand, no reaction as a topic. Reported. */
export function checkMessageRoundSix(snap: RunSnapshot): CheckResult {
  const r = result("Messages keep a stale target in the past and B at B's own org", false);
  const runDay = new Date(snap.createdAt).toISOString().slice(0, 10);
  for (const path of snap.paths ?? []) {
    for (const style of ["mine", "generic"] as const) {
      const m = snap.messages[msgKey(path.id, style)];
      if (!m) continue;
      r.checked++;
      const bad = lintMessages(m, messagesInput(snap, path, style, undefined, runDay)).issues.filter(x => ROUND_SIX.has(x.rule));
      if (bad.length) r.failures.push(`${path.id} (${style}): ${bad.map(x => `${x.field} ${x.rule}`).join("; ")}`);
    }
  }
  return r;
}

/** Round six: the why for a path to a stale target never says they work there now ("Dina … also works at Province Apothecary"). Reported. */
export function checkWhyStale(snap: RunSnapshot): CheckResult {
  const r = result("Why tells a stale target in the past tense", false);
  for (const path of snap.paths ?? []) {
    const p = whyInput(path, snap);
    if (!path.why || !p.stale) continue;
    r.checked++;
    const bad = whyStale(path.why, p);
    if (bad) r.failures.push(`${path.id}: "${short(bad, 80)}"`);
  }
  return r;
}

export function outputChecks(snap: RunSnapshot, pageText: PageText): CheckResult[] {
  return [
    checkEdges(snap, pageText),
    checkOrgEvidence(snap, pageText),
    checkTargets(snap, pageText),
    checkHooks(snap, pageText),
    checkTalkingPoints(snap),
    checkFallback(snap),
    checkCards(snap),
    checkPlaces(snap, pageText),
    checkMessageNames(snap),
    checkAuthorMatches(snap, pageText),
    checkFallbackQuality(snap),
    checkOffers(snap, pageText),
    checkOfferMentions(snap),
    checkWhyDirection(snap),
    checkMessageFacts(snap),
    checkFallbackFresh(snap),
    checkMessageCourtesy(snap),
    checkWhyPronouns(snap),
    checkFallbackTarget(snap),
    checkMessageRoundFive(snap),
    checkWhyOrgSize(snap),
    checkFallbackReach(snap),
    checkMessageRoundSix(snap),
    checkWhyStale(snap),
  ];
}

export type Expect = { pathIncludes?: string[]; sharedPlace?: { person: string; place: string }; firstLead?: string; offers?: number };

/**
 * What a goal says the run must find (offline fixtures, D39): a shared place with a named person
 * (re-verified by checkPlaces), and the first lead the feed follows (affinity ordering).
 */
export function checkExpected(snap: RunSnapshot, events: RunEvent[], expect: Expect | undefined): CheckResult[] {
  const out: CheckResult[] = [];
  if (expect?.sharedPlace) {
    const r = result("Expected shared place found", true);
    const { person, place } = expect.sharedPlace;
    r.checked++;
    const hit = (snap.places?.shared ?? []).find(s => snap.people[s.personId]?.name === person && samePlace(s.place, { name: place, type: s.place.type }));
    const emitted = events.some(e => e.type === "place.shared" && snap.people[e.personId]?.name === person);
    if (!hit) r.failures.push(`no shared place "${place}" with ${person}`);
    else if (!emitted) r.failures.push(`"${place}" with ${person} is stored but no place.shared event went out`);
    out.push(r);
  }
  if (expect?.firstLead) {
    const r = result("Lead affinity: first lead", true);
    r.checked++;
    const first = events.find(e => e.type === "step.progress" && e.message.startsWith("Following lead:"));
    const msg = first?.type === "step.progress" ? first.message : "";
    if (!msg.includes(expect.firstLead)) r.failures.push(`first lead was "${msg || "none"}", expected one with "${expect.firstLead}"`);
    out.push(r);
  }
  if (expect?.offers) {
    const r = result("Expected offers read from the store", true);
    r.checked++;
    const n = snap.normalized?.offers?.length ?? 0;
    if (n < expect.offers) r.failures.push(`${n} offers in normalized.offers, expected ${expect.offers}`);
    out.push(r);
  }
  return out;
}

export const blockingFailures = (rs: CheckResult[]) => rs.filter(r => r.blocking).reduce((n, r) => n + r.failures.length, 0);

// ---- Model audit ----

const URL_RE = /https?:\/\/[^\s"'<>)\]},]+/g;

/** Bad outputs in the raw model replies: quotes that aren't on their page, links the prompt never gave. */
export function auditReplies(calls: ModelCall[], pageText: PageText): Caught[] {
  const out: Caught[] = [];
  for (const { prompt, reply } of calls) {
    if (!reply || typeof reply !== "object") continue;
    const where = promptKind(prompt);
    const quoteOn = (quote: string, url: string | undefined, who: string) => {
      const text = url ? pageText(url) : undefined;
      if (text !== undefined && !verifyQuote(quote, text).ok) out.push({ kind: "quote not on its page", where, detail: `${who}: "${short(quote)}" (${url})` });
    };
    if (where === "orbit" || where === "people") {
      const url = where === "orbit" ? orbitKey(prompt)?.url : peopleUrl(prompt);
      for (const p of (reply as { people?: { name?: string; quote?: string }[] }).people ?? []) {
        if (p.quote) quoteOn(p.quote, url, p.name ?? "?");
      }
      for (const p of (reply as { places?: { name?: string; quote?: string }[] | null }).places ?? []) {
        if (p.quote) quoteOn(p.quote, url, `place "${p.name ?? "?"}"`);
      }
    }
    if (where === "hooks") {
      for (const h of (reply as { hooks?: { hook?: string; quote?: string; url?: string }[] }).hooks ?? []) {
        if (h.quote) quoteOn(h.quote, h.url, `hook "${short(h.hook ?? "", 40)}"`);
      }
    }
    const given = new Set((prompt.match(URL_RE) ?? []).map(canonicalUrl));
    for (const u of new Set(JSON.stringify(reply).match(URL_RE) ?? [])) {
      if (!given.has(canonicalUrl(u))) out.push({ kind: "link not in the prompt", where, detail: u });
    }
  }
  return out;
}

export function promptKind(prompt: string): string {
  const kinds: [string, string][] = [
    ["You find people connected to", "orbit"], ["From this page, list real people", "people"],
    ["From these pages, list up to 3 recent", "hooks"], ["You write warm-introduction messages", "messages"],
    ["You summarise who the user is", "profile"], ["About the user:", "spec"],
    ["You are researching people connected to", "leads"], ["For each path, write one", "why"],
    ["The user described their relationship", "notes"], ["Re-check targets against", "refit"],
  ];
  if (prompt.includes("There is no warm path yet.")) return "fallback";
  if (prompt.startsWith("User:") && prompt.includes("Score each person")) return "fit";
  return kinds.find(([p]) => prompt.startsWith(p))?.[1] ?? "other";
}

// ---- Recognition, timings, demo path ----

/** Which of the user's `knows` names appear in the orbit (the people shown around the targets, or a target). */
export function recognised(snap: RunSnapshot, knows: string[]): string[] {
  const shown = new Set<string>();
  for (const list of Object.values(snap.near)) for (const n of list) shown.add(snap.people[n.personId]?.name.trim().toLowerCase() ?? "");
  for (const t of snap.targets) shown.add(t.person.name.trim().toLowerCase());
  return knows.filter(k => shown.has(k.trim().toLowerCase()));
}

export type Timings = { firstPersonMs: number | null; phase1Ms: number | null; phase2Ms: number | null };

export function timings(events: RunEvent[]): Timings {
  const first = events.find(e => e.type === "person.near");
  const done = events.find(e => e.type === "research.done");
  const p2 = events.find(e => e.type === "run.started" && e.phase === 2);
  const end = events.find(e => e.type === "run.completed");
  return {
    firstPersonMs: first?.t ?? null,
    phase1Ms: done?.t ?? null,
    phase2Ms: p2 && end ? end.t - p2.t : null,
  };
}

/** A path in the top 3 whose nodes include every expected name; null when the goal expects none. */
export function demoPathInTop3(snap: RunSnapshot, names: string[] | undefined): boolean | null {
  if (!names?.length) return null;
  const want = names.map(n => n.trim().toLowerCase());
  return (snap.paths ?? []).slice(0, 3).some(p => {
    const onPath = new Set(p.nodes.map(id => snap.people[id]?.name.trim().toLowerCase()));
    return want.every(n => onPath.has(n));
  });
}

export const median = (xs: (number | null)[]): number | null => {
  const v = xs.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
};
