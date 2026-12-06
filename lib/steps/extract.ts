// Orbit extraction shared by step 4 (focal = a target, #13) and the A side (focal = A, #14):
// read a page once, run the orbit prompt once per (page, focal person), and let only checked
// links through (05 § Step 4 → Per extracted person). Every edge passes acceptEdge and every
// org-ring entry passes orgEvidenceOk before it's stored or emitted.
import { fetchPage } from "../fetchPage";
import { linkedInEvidenceText, parseLinkedInTitle } from "../linkedin";
import { llm } from "../llm";
import { attachPhoto } from "../photos";
import { normHandle, normName, normOrg } from "../people";
import { placeIsTheirs, placeKey, placeOnPage, samePlace, sharedPlaces, toPlaceType } from "../places";
import { orbitPrompt, toRelation, type OrbitOut } from "../prompts/orbit";
import type { Queue } from "../queue";
import type { RunHandle } from "../registry";
import { canonicalEdge, edgeKey } from "../graph";
import { edgeConfidence } from "../score";
import { canonicalUrl } from "../search";
import type { AuthorMatch, Edge, Page, Person, Place, Ring } from "../types";
import { acceptEdge, findName, isTeamPage, norm, orgEvidenceOk, pageAuthorMatch, pageNamesOrg, tok, verifyQuote, type NameRef } from "../verify";
import { addMention, edgeId, hasFullName, isA, reject, soft } from "./shared";
import type { StepCtx } from "./types";

export const MAX_ORG_PER_PAGE = 12;
const NEAR = 600;
// Roles worth keeping when a team page lists more people than the org-ring cap.
// People who can decide or deliver, whatever the goal; the spec's own roles rank first (D34).
const DECIDER = /\b(founder|owner|ceo|chief|head|director|vp|president|partner|principal|lead|manager)\b/i;

export type Focal = { id: string; name: string; headline?: string; org?: string; aliases: string[]; handles: string[]; urls?: string[] };

export type Result = { url: string; snippet?: string; title?: string; publishedDate?: string };

export type OrbitState = {
  q: Queue;
  pages: Map<string, Promise<Page | null>>;   // canonical url -> one read per run
  extracted: Set<string>;                     // url|focal id
  titles: Map<string, { title: string; url: string }[]>;   // cap key -> pages read for it
  inOrbit: Set<string>;                       // people counted in stats.people
};

const states = new WeakMap<RunHandle, OrbitState>();

export function startOrbitState(ctx: StepCtx, q: Queue): OrbitState {
  const st: OrbitState = { q, pages: new Map(), extracted: new Set(), titles: new Map(), inOrbit: new Set() };
  for (const list of Object.values(ctx.snap.near)) for (const n of list) st.inOrbit.add(n.personId);
  states.set(ctx.run, st);
  return st;
}

export function orbitState(ctx: StepCtx): OrbitState | undefined {
  return states.get(ctx.run);
}

export function focalOf(p: Person): Focal {
  return { id: p.id, name: p.name, headline: p.headline, org: p.org, aliases: [...p.aliases], handles: [...p.handles], urls: [...p.urls] };
}

const refOf = (f: { name: string; aliases: string[]; handles: string[] }): NameRef => ({ name: f.name, aliases: [...f.aliases, ...f.handles] });

export type PageOpts = {
  capKey: string; reserve?: number; allowOrgRing: boolean; foundVia: string[];
  // A-side pages only: is this page about A (D35 follow-up)? A page that isn't is still extracted,
  // so the links it would have given land in snap.rejected, but none is stored.
  about?: (page: Page, url: string) => boolean | Promise<boolean>;
};

/**
 * One search result for one focal person: dedupe on (url, focal), take a page from the cap,
 * read the page (once per run), extract and check. Returns false if the cap or dedupe skipped it.
 */
export async function processResult(ctx: StepCtx, st: OrbitState, focal: Focal, r: Result, o: PageOpts): Promise<boolean> {
  const url = canonicalUrl(r.url);
  const key = `${url}|${focal.id}`;
  if (st.extracted.has(key) || ctx.signal.aborted) return false;
  if (!st.q.takePage(o.capKey, o.reserve ?? 0)) return false;
  st.extracted.add(key);
  const page = await readOnce(ctx, st, url, r, [focal.name, ...focal.aliases]);
  if (!page || ctx.signal.aborted) return true;
  // A target's page must be about *this* target, not a namesake (D30): it names their org
  // (aboutFocal: the org as a phrase, squashed as in a domain, or a handle; pageNamesOrg: every
  // org word). It still used up a page of the cap, but nothing is extracted and it can't seed leads.
  if (focal.id !== "a" && !aboutFocal(focal, page) && ![focal.org, ...headlineOrgs(focal.headline)].some(o => o && pageNamesOrg(page, o))) {
    ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "skip:other-person", cache: false, url: page.url } });
    return true;
  }
  if (o.about && !(await o.about(page, url))) {
    if (ctx.signal.aborted) return true;
    ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "skip:not-about-a", cache: false, url: page.url } });
    await extractPage(ctx, focal, page, o, false);
    return true;
  }
  const titles = st.titles.get(o.capKey) ?? [];
  titles.push({ title: page.title || r.title || "", url: page.url });
  st.titles.set(o.capKey, titles);
  if (o.allowOrgRing && focal.id !== "a" && focal.org) {
    const title = r.title || page.title;
    const c = linkedInColleague(title, page.url, r.snippet ?? "", focal.org);
    if (c && !isFocal(focal, c.name)) {
      const evidencePage = { ...page, text: linkedInEvidenceText(title, r.snippet ?? "") };
      onOrg(ctx, focal, evidencePage, { name: c.name, handle: null, role: c.headline ?? null, org: focal.org, ring: "org", relation: "other", quote: c.quote });
      return true;
    }
  }
  await extractPage(ctx, focal, page, o);
  return true;
}

/**
 * A LinkedIn profile result that shows someone works at the target's org (D30, D17). The title
 * settles it ("Marc Elrick - CEO & Founder BYOMA"), so it's checked in code, not by the model,
 * which returns nobody from a page that never mentions the target. Only the title's current
 * part counts ("| Prev. BYOMA" doesn't), and the title must pass orgEvidenceOk against the
 * title and snippet. Titles and snippets only: the profile is never fetched.
 */
export function linkedInColleague(title: string, url: string, snippet: string, org: string): { name: string; headline?: string; quote: string } | null {
  const li = parseLinkedInTitle(title, url);
  if (!li) return null;
  const current = title.replace(/\s*[|·,]?\s*\bprev(?:ious(?:ly)?)?\b.*$/i, "");
  if (!pageNamesOrg({ text: current }, org)) return null;
  if (!orgEvidenceOk(title, { name: li.name, aliases: [] }, org, linkedInEvidenceText(title, snippet))) return null;
  return { name: li.name, ...(li.headline ? { headline: li.headline } : {}), quote: title.trim() };
}

/**
 * Organisations a headline names as the person's employer ("Founder of Harborview Web Design",
 * "Partner at Acme & Co", "Head of Growth @ Stripe"). A founder's LinkedIn often lists another
 * employer as the org (live, Dec 6: org "Logos", headline "Founder of Harborview Web Design"),
 * so a page naming either is about them. Only the employer part counts: in each headline part
 * (split on | , · ; / and " - "), the last "at X" / "@ X", and "of X" only after a founder,
 * owner, CEO, president or partner. Job-title words ("Head of Partnerships at …", "Director
 * of Brand Marketing") are never orgs: they would find namesakes (D30).
 */
const ORG = String.raw`([A-Z0-9][\w&'.-]*(?:\s+(?:&\s+)?[A-Z0-9][\w&'.-]*){0,4})`;
const AT_ORG = new RegExp(String.raw`(?:\bat\s+|@\s*)${ORG}`, "g");
// Case-sensitive on purpose (org words start with a capital), so the role words spell both cases.
const OF_ORG = new RegExp(String.raw`\b(?:[Cc]o-?[Ff]ounder|[Ff]ounder|[Oo]wner|CEO|[Cc]eo|[Pp]resident|[Pp]artner)\s+of\s+${ORG}`, "g");
const THEN_AT = /^\s*(?:at\b|@)/;

export function headlineOrgs(headline?: string): string[] {
  if (!headline) return [];
  const out: string[] = [];
  for (const part of headline.split(/\s*(?:[|,·•;/]|\s[-–—]\s)\s*/)) {
    const ofs = [...part.matchAll(OF_ORG)].filter(m => !THEN_AT.test(part.slice(m.index! + m[0].length)));
    const at = [...part.matchAll(AT_ORG)].at(-1);
    for (const m of [...ofs, ...(at ? [at] : [])]) out.push(m[1].trim());
  }
  return [...new Set(out)];
}

// The quote check proves a sentence is on the page, not that the page is about *our* person:
// in the first live run "Bill Baker" (founder of Consonant) picked up a brewer's and an
// architect's collaborators. So a page counts for a focal person only if it also names their
// org (as a phrase, or squashed as in a domain) or one of their handles. Someone with neither
// can't be told apart from namesakes, so their pages pass.
export function aboutFocal(focal: Pick<Focal, "org" | "handles">, page: Pick<Page, "url" | "title" | "text">): boolean {
  const org = focal.org ? normOrg(focal.org) : "";
  const handles = focal.handles.map(normHandle).filter(h => h.length >= 3);
  if (!org && !handles.length) return true;
  const text = norm(`${page.url} ${page.title} ${page.text}`);
  const phrase = (x: string) => new RegExp(`(^|[^a-z0-9])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(text);
  if (org && (phrase(org) || (org.includes(" ") && text.includes(org.replace(/ /g, ""))))) return true;
  return handles.some(phrase);
}

function readOnce(ctx: StepCtx, st: OrbitState, url: string, r: Result, focal: string[]): Promise<Page | null> {
  let p = st.pages.get(url);
  if (!p) {
    p = soft(() => fetchPage(url, r.snippet, { signal: ctx.signal, focal, publishedDate: r.publishedDate, title: r.title, h: ctx.run }), null)
      .then(page => { if (page) ctx.bumpStats({ pagesRead: 1 }); return page; });
    st.pages.set(url, p);
  }
  return p;
}

export async function extractPage(ctx: StepCtx, focal: Focal, page: Page, o: PageOpts, about = true) {
  const out = await llm({
    tier: "fast", tag: focal.id === "a" ? "orbit:a" : "orbit", signal: ctx.signal, schema: orbitPrompt.schema,
    prompt: orbitPrompt.build({ focal, allowOrgRing: o.allowOrgRing, url: page.url, date: page.date, text: page.text }),
  }, ctx.run);
  if (!out || ctx.signal.aborted) return;
  const people = out.people.filter(p => p.name.trim() && p.quote.trim());
  const orgRing = o.allowOrgRing && focal.id !== "a" && !!focal.org;
  // A roster line ("Vishu Mahajan, Head of Design") that never names the focal person proves a
  // colleague, not a link: it goes to the org-ring check, or is rejected where there's no org ring.
  const linked: Extracted[] = [], listed: Extracted[] = [];
  for (const p of people.filter(p => p.ring === "linked")) (rosterNotLink(p.quote, p.name, focal, page) ? listed : linked).push(p);
  for (const p of orgRing ? [] : listed) reject(ctx, { url: page.url, from: focal.id, to: p.name.trim(), quote: p.quote, reason: "name_missing" });
  const routed = listed.map(p => ({ ...p, ring: "org" as const, relation: "other" }));
  const org = orgRing ? capOrg([...people.filter(p => p.ring === "org"), ...routed], ctx.snap.spec?.roles) : [];
  const author = pageAuthorMatch(page, { ...refOf(focal), handles: focal.handles, urls: focal.urls ?? [] });
  for (const p of linked) onLinked(ctx, focal, page, p, o.foundVia, about, author);
  for (const p of org) onOrg(ctx, focal, page, p);
  if (about) onPlaces(ctx, focal, page, out.places ?? []);
}

type ProposedPlace = NonNullable<OrbitOut["places"]>[number];

/**
 * Places on one page (D39). Each must pass placeOnPage (verifyQuote, unchanged, and the quote
 * names the place); a dropped one is reported as a debug event. A checked place belongs to the
 * focal person and, on a target's page, to each person linked to them from this page, if they
 * are named within 600 characters of the quote. Then A's places are matched against theirs.
 */
function onPlaces(ctx: StepCtx, focal: Focal, page: Page, proposed: ProposedPlace[]) {
  const linked = focal.id === "a" ? [] : [...new Set(ctx.snap.edges
    .filter(e => e.evidenceUrl === page.url && (e.from === focal.id || e.to === focal.id))
    .map(e => (e.from === focal.id ? e.to : e.from))
    .filter(id => id !== "a" && ctx.snap.people[id]))];
  for (const raw of proposed) {
    const type = toPlaceType(raw.type.trim());
    const name = raw.name.trim();
    const at = type && name ? placeOnPage({ name, type, quote: raw.quote }, page.text) : -1;
    if (at < 0) {
      ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "place:dropped", cache: false, url: page.url } });
      continue;
    }
    const place: Place = { name, type: type!, quote: raw.quote.trim(), url: page.url };
    const owners = [focal.id, ...linked].filter(id => {
      const p = id === focal.id ? focal : ctx.snap.people[id];
      return placeIsTheirs(refOf(p), page.text, at);
    });
    for (const id of owners) addPlace(ctx, id, place);
  }
}

function addPlace(ctx: StepCtx, pid: string, place: Place) {
  const places = (ctx.snap.places ??= { found: {}, shared: [] });
  const list = (places.found[pid] ??= []);
  const key = placeKey(place.name, place.type);
  if (list.some(p => p.url === place.url && placeKey(p.name, p.type) === key)) return;
  list.push(place);
  const others = pid === "a" ? Object.keys(places.found).filter(id => id !== "a") : [pid];
  for (const id of others) shareWith(ctx, id);
}

// A place A and this person share becomes place.shared once per (person, place), A's side first.
function shareWith(ctx: StepCtx, pid: string) {
  const places = ctx.snap.places!;
  for (const { a, their } of sharedPlaces(places.found.a ?? [], places.found[pid] ?? [])) {
    if (places.shared.some(s => s.personId === pid && samePlace(s.place, a))) continue;
    const shared = { personId: pid, place: { name: their.name, type: their.type }, aQuote: a.quote, theirQuote: their.quote, urls: [a.url, their.url] };
    places.shared.push(shared);
    ctx.run.emit({ type: "place.shared", ...shared });
  }
}

type Extracted = OrbitOut["people"][number];

const HONORIFIC = /^(?:(?:dr|prof|mr|mrs|ms|mx)\.?\s+)+/;

/**
 * A "linked" quote that is a team-page listing, not a stated relationship: it never names the
 * focal person, and either the page is a team, people or about page, or the quote is just
 * "Name, Role" ("Vishu Mahajan, Head of Design", "Dr. Jane Roe | Postdoc"). acceptEdge alone
 * would pass it on a team page, because everyone there sits within 600 characters of the focal.
 */
export function rosterNotLink(quote: string, name: string, focal: Pick<Focal, "name" | "aliases" | "handles">, page: Pick<Page, "url" | "title">): boolean {
  if (findName(focal.name, [...focal.aliases, ...focal.handles], quote) >= 0) return false;
  if (isTeamPage(page)) return true;
  const q = norm(quote).replace(HONORIFIC, "");
  const n = norm(name.trim());
  if (!q.startsWith(n)) return false;
  const rest = q.slice(n.length);
  return /^\s*[,|:(\-·•]/.test(rest) && tok(rest).length <= 8;
}

// Team pages can list 50+ people: keep 12, preferring the goal's roles (spec.roles), then deciders.
export function capOrg(list: Extracted[], roles: string[] = []): Extracted[] {
  if (list.length <= MAX_ORG_PER_PAGE) return list;
  const words = new Set(roles.flatMap(r => tok(norm(r))).filter(w => w.length >= 4));
  const score = (p: Extracted) => !p.role ? 0 : (tok(norm(p.role)).some(w => words.has(w)) ? 2 : 0) + (DECIDER.test(p.role) ? 1 : 0);
  return list.map((p, i) => ({ p, i })).sort((a, b) => score(b.p) - score(a.p) || a.i - b.i).slice(0, MAX_ORG_PER_PAGE).map(x => x.p);
}

const isFocal = (f: Focal, name: string) => [f.name, ...f.aliases].some(n => normName(n) === normName(name));

function onLinked(ctx: StepCtx, focal: Focal, page: Page, p: Extracted, foundVia: string[], about = true, author: AuthorMatch | null = null) {
  const name = p.name.trim();
  const handle = p.handle?.trim() || undefined;
  if (isFocal(focal, name) || (!hasFullName(name) && !handle)) return;
  const fRef = refOf(focal);

  // A on a target's page: an A–D link, shown as "We think you know them" on D itself.
  if (focal.id !== "a" && isA(ctx, name, handle)) {
    const a = ctx.snap.people.a;
    const ok = acceptEdge(p.quote, fRef, refOf(a), page.text, author);
    // D42 follow-up: A's own post naming D ("I was on Maya Lee's show") is A speaking.
    const byA = ok.ok ? null : byOther(page, p.quote, a, fRef);
    if (!ok.ok && !byA) { reject(ctx, { url: page.url, from: focal.id, to: "a", quote: p.quote, reason: ok.reason }); return; }
    const edge = byA ? storeEdge(ctx, "a", focal.id, p.relation, page, p.quote, foundVia, byA)
      : storeEdge(ctx, focal.id, "a", p.relation, page, p.quote, foundVia, ok.ok ? ok.authorMatch : undefined);
    if (edge) { ctx.snap.aLinked[focal.id] ??= edge.id; suggestFor(ctx, focal.id); }
    return;
  }
  if (focal.id === "a" && isA(ctx, name, handle)) return;

  const pRef: NameRef = { name, aliases: handle ? [handle] : [] };
  const ok = acceptEdge(p.quote, fRef, pRef, page.text, author);
  // D42 follow-up: the other person wrote the page ("I just sat down with Ale Penno …" on their
  // own post). Tried only with what the mention itself would store; re-derived below once stored.
  const mention = { name, aliases: pRef.aliases, handles: handle ? [handle] : [], urls: [page.url] };
  const failed = ok.ok ? null : ok.reason;
  const tentative = failed ? byOther(page, p.quote, mention, fRef) : null;
  if (failed && !tentative) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: failed }); return; }
  // The quote names A in full, but the page may be about a namesake (D35 follow-up).
  if (!about) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: "not_about_a" }); return; }
  const { id: pid } = addMention(ctx, {
    name, ...(handle ? { handle } : {}), ...(p.role ? { role: p.role } : {}), ...(p.org ? { org: p.org } : {}),
    url: page.url, quote: p.quote,
  });
  if (pid === focal.id) return;
  if (pid === "a") { if (focal.id !== "a") onLinked(ctx, focal, page, { ...p, name: ctx.snap.people.a.name }, foundVia, about, author); return; }
  // The eval re-derives the author from the stored person, so the stored person must reproduce it.
  const byP = tentative ? byOther(page, p.quote, ctx.snap.people[pid], fRef, name) : null;
  if (failed && !byP) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: failed }); return; }
  const edge = byP ? storeEdge(ctx, pid, focal.id, p.relation, page, p.quote, foundVia, byP)
    : storeEdge(ctx, focal.id, pid, p.relation, page, p.quote, foundVia, ok.ok ? ok.authorMatch : undefined);
  if (!edge) return;
  // Before person.near goes out, so the chip arrives with its photo (#27).
  attachPhoto(ctx.snap.people[pid], page, name);
  if (focal.id === "a") {
    ctx.snap.aLinked[pid] ??= edge.id;
    suggestFor(ctx, pid);
    return;
  }
  const [from, to] = edge.from === focal.id ? [refOf(focal), refOfPerson(ctx, pid, pRef)] : [refOfPerson(ctx, pid, pRef), refOf(focal)];
  addNear(ctx, focal.id, pid, "linked", { edge, check: () => acceptEdge(edge.evidenceQuote, from, to, page.text, edge.authorMatch).ok });
}

/**
 * D42 in the other direction (follow-up): the page's author is the *other* person, not the focal
 * one, and the quote is them speaking in the first person and naming the focal person inside the
 * quote. The same acceptEdge rule with the two ends swapped; the edge is stored from the author,
 * as the eval re-derives the match for an edge's `from`. `mentionName` is how this page names
 * the author when a merge stored them under another spelling.
 */
function byOther(page: Page, quote: string, who: { name: string; aliases: string[]; handles: string[]; urls?: string[] }, focalRef: NameRef, mentionName?: string): AuthorMatch | null {
  const author = pageAuthorMatch(page, { name: who.name, aliases: who.aliases, handles: who.handles, urls: who.urls ?? [] });
  if (!author) return null;
  const ref: NameRef = { name: mentionName ?? who.name, aliases: [...who.aliases, ...who.handles, who.name] };
  const ok = acceptEdge(quote, ref, focalRef, page.text, author);
  return ok.ok && ok.authorMatch ? author : null;
}

function onOrg(ctx: StepCtx, focal: Focal, page: Page, p: Extracted) {
  const name = p.name.trim();
  const handle = p.handle?.trim() || undefined;
  const org = focal.org!;
  if (isFocal(focal, name) || isA(ctx, name, handle) || (!hasFullName(name) && !handle)) return;
  const pRef: NameRef = { name, aliases: handle ? [handle] : [] };
  if (!orgEvidenceOk(p.quote, pRef, org, page.text)) {
    reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: orgRejectReason(p.quote, pRef, page.text) });
    return;
  }
  const { id: pid } = addMention(ctx, {
    name, ...(handle ? { handle } : {}), ...(p.role ? { role: p.role } : {}), org, url: page.url, quote: p.quote,
  });
  if (pid === focal.id || pid === "a") return;
  const person = ctx.snap.people[pid];
  attachPhoto(person, page, name);
  const evidence = { url: page.url, quote: p.quote };
  person.orgEvidence ??= evidence;
  person.org ??= org;
  addNear(ctx, focal.id, pid, "org", { orgEvidence: evidence, check: () => orgEvidenceOk(evidence.quote, refOfPerson(ctx, pid, pRef), org, page.text) });
}

function orgRejectReason(quote: string, who: NameRef, text: string) {
  const v = verifyQuote(quote, text);
  if (!v.ok) return quote.trim().length < 20 ? "quote_too_short" as const : "quote_not_found" as const;
  return findName(who.name, who.aliases, text, v.at) < 0 ? "name_missing" as const : "names_far_from_quote" as const;
}

// A merge can rename the person; the page still names them as the mention did, so check both.
function refOfPerson(ctx: StepCtx, pid: string, mention: NameRef): NameRef {
  const p = ctx.snap.people[pid];
  return p ? { name: mention.name, aliases: [...mention.aliases, p.name, ...p.aliases, ...p.handles] } : mention;
}

// One record per link (05 § People index → Edge dedupe): the same quote under www. and not, or
// as guest_of one way and hosted the other, is a repeat. A repeat with higher confidence
// replaces the stored fields in place (the id other records point at stays); either way it
// returns undefined, so no second person.near or edge.added goes out.
function storeEdge(ctx: StepCtx, from: string, to: string, relation: string, page: Page, quote: string, foundVia: string[], authorMatch?: AuthorMatch): Edge | undefined {
  const id = edgeId(from, to, page.url, quote);
  if (ctx.snap.edges.some(e => e.id === id)) return undefined;
  const rel = toRelation(relation);
  const edge: Edge = {
    id, ...canonicalEdge({ from, to, relation: rel }),
    evidenceUrl: page.url, evidenceQuote: quote.trim(),
    evidenceVia: page.via === "snippet" ? "snippet" : "page",
    pageDate: page.date,
    confidence: Math.round(edgeConfidence(rel, page.date) * 1000) / 1000,
    foundVia: [...foundVia],
    ...(authorMatch ? { authorMatch } : {}),
  };
  const key = edgeKey(edge);
  const have = ctx.snap.edges.find(e => edgeKey(e) === key);
  if (have) {
    if (edge.confidence > have.confidence) Object.assign(have, { ...edge, id: have.id, foundVia: [...new Set([...have.foundVia, ...foundVia])] });
    return undefined;
  }
  ctx.snap.edges.push(edge);
  ctx.bumpStats({ edgesVerified: 1 });
  return edge;
}

type NearExtra = { edge?: Edge; orgEvidence?: { url: string; quote: string }; check: () => boolean };

/**
 * Puts a person in D's orbit and emits person.near. An org entry that becomes linked moves
 * inward (person.near again with the edge); someone already linked never drops to org.
 */
function addNear(ctx: StepCtx, dId: string, pid: string, ring: Ring, x: NearExtra) {
  const list = (ctx.snap.near[dId] ??= []);
  const have = list.find(n => n.personId === pid);
  if (have && (ring === "org" || (have.ring === "linked" && !x.edge))) return;

  // Dev-mode assertion (#13): re-check what's about to be shown. It never fires unless a
  // code change lets an unchecked link through; then the person is held back and the feed says so.
  if (process.env.NODE_ENV !== "production" && !x.check()) {
    ctx.run.emit({ type: "error", step: "orbit", message: `Dev check: an unverified ${ring} link to ${pid} was blocked`, recoverable: true });
    return;
  }
  if (!have) list.push({ personId: pid, ring });
  else have.ring = "linked";

  const st = states.get(ctx.run);
  if (st && !st.inOrbit.has(pid)) { st.inOrbit.add(pid); ctx.bumpStats({ people: 1 }); }
  ctx.run.emit({
    type: "person.near", dId, ring: have ? "linked" : ring, person: structuredClone(ctx.snap.people[pid]),
    ...(x.edge ? { edge: x.edge } : {}), ...(x.orgEvidence ? { orgEvidence: x.orgEvidence } : {}),
  });
  suggestFor(ctx, pid);
}

/**
 * "We think you know them" (05 § A-side suggestions, D19): a person A is publicly linked to
 * (aLinked) who is also in some target's orbit, or who is a target, gets person.suggested once
 * per (person, D), whichever was found first. Suggestions never create a path on their own.
 */
export function suggestFor(ctx: StepCtx, pid: string) {
  const edgeIdForA = ctx.snap.aLinked[pid];
  if (!edgeIdForA || ctx.snap.dismissed.includes(pid)) return;
  const edge = ctx.snap.edges.find(e => e.id === edgeIdForA);
  const dIds = ctx.snap.targets.map(t => t.person.id).filter(d => d === pid || ctx.snap.near[d]?.some(n => n.personId === pid));
  for (const dId of dIds) {
    const list = (ctx.snap.suggested[pid] ??= []);
    if (list.some(s => s.dId === dId)) continue;
    list.push({ dId, edgeId: edgeIdForA });
    ctx.run.emit({ type: "person.suggested", personId: pid, dId, edgeId: edgeIdForA, ...(edge ? { edge } : {}) });
  }
}
