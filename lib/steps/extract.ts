// Orbit extraction shared by step 4 (focal = a target, #13) and the A side (focal = A, #14):
// read a page once, run the orbit prompt once per (page, focal person), and let only checked
// links through (05 § Step 4 → Per extracted person). Every edge passes acceptEdge and every
// org-ring entry passes orgEvidenceOk before it's stored or emitted.
import { fetchPage } from "../fetchPage";
import { linkedInEvidenceText, parseLinkedInTitle } from "../linkedin";
import { llm } from "../llm";
import { attachPhoto } from "../photos";
import { isPersonName, normHandle, normName, normOrg, splitName } from "../people";
import { placeIsTheirs, placeKey, placeOnPage, samePlace, sharedPlaces, toPlaceType } from "../places";
import { DIRECTED, orbitPrompt, toDirection, toRelation, type OrbitOut } from "../prompts/orbit";
import type { Queue } from "../queue";
import type { RunHandle } from "../registry";
import { canonicalEdge, edgeKey, edgeUrlKey, edgeUrls, mirrorKey } from "../graph";
import { edgeConfidence } from "../score";
import { canonicalUrl } from "../search";
import type { AuthorMatch, Edge, Page, Person, Place, Relation, Ring, Seen } from "../types";
import { MIN_QUOTE, WIDEN_MAX, acceptEdge, escapeRe, findName, firstPersonByAuthor, isTeamPage, norm, orgEvidenceOk, pageAuthorMatch, pageNamesOrg, sentenceSpans, tok, verifyQuote, widenQuote, type NameRef, type Span } from "../verify";
import { addMention, edgeId, hasFullName, isA, reject, soft } from "./shared";
import type { StepCtx } from "./types";

export const MAX_ORG_PER_PAGE = 12;
export const MAX_SEEN_PER_TARGET = 12;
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
  // The go-deeper pass (D50): the focal person is a ring-1 person of target `dId`. A person linked
  // to them goes into dId's list as ring 2 (via the focal person), never into a list of their own.
  ring2?: { dId: string };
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
      onOrg(ctx, focal, evidencePage, o.foundVia, { name: c.name, handle: null, role: c.headline ?? null, org: focal.org, ring: "org", relation: "other", quote: c.quote });
      return true;
    }
  }
  await extractPage(ctx, focal, page, o);
  return true;
}

/**
 * A LinkedIn profile result that shows someone works at the target's org (D30, D17). The title
 * settles it ("Marc Elwick - CEO & Founder BYOMA"), so it's checked in code, not by the model,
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
  const people: Extracted[] = [];
  for (const p of out.people) {
    if (p.name.trim() && p.quote.trim()) people.push(p);
    else drop(ctx, page, p.name.trim() ? "no-quote" : "no-name", p.name);
  }
  const orgRing = o.allowOrgRing && focal.id !== "a" && !!focal.org;
  // A roster line ("Vishu Mahajan, Head of Design") that never names the focal person proves a
  // colleague, not a link: it goes to the org-ring check, or is rejected where there's no org ring.
  const linked: Extracted[] = [], listed: Extracted[] = [];
  for (const p of people.filter(p => p.ring === "linked")) (rosterNotLink(p.quote, p.name, focal, page) ? listed : linked).push(p);
  for (const p of orgRing ? [] : listed) reject(ctx, { url: page.url, from: focal.id, to: p.name.trim(), quote: p.quote, reason: "name_missing" }, page.text, refOf(focal), { name: p.name.trim(), aliases: p.handle?.trim() ? [p.handle.trim()] : [] });
  const routed = listed.map(p => ({ ...p, ring: "org" as const, relation: "other" }));
  const orgListed = people.filter(p => p.ring === "org");
  if (!orgRing) for (const p of orgListed) drop(ctx, page, "no-org-ring", p.name);
  const pool = orgRing ? [...orgListed, ...routed] : [];
  const org = capOrg(pool, ctx.snap.spec?.roles);
  for (const p of pool) if (!org.includes(p)) drop(ctx, page, "cap", p.name);
  const author = ownVoice(page) ? pageAuthorMatch(page, { ...refOf(focal), handles: focal.handles, urls: focal.urls ?? [] }) : null;
  for (const p of linked) onLinked(ctx, focal, page, p, o.foundVia, about, author, o.ring2);
  for (const p of org) onOrg(ctx, focal, page, o.foundVia, p);
  for (const p of pool) if (!org.includes(p)) addSeen(ctx, focal, page, p, "cap");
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

type Extracted = OrbitOut["people"][number] & { widened?: true };

/**
 * A quote under MIN_QUOTE (live, MrBeast run: nine bare names) widened to the page's own
 * sentence(s) that hold it and name both ends (widenQuote). The unchanged acceptEdge or
 * orgEvidenceOk then checks the widened text; when nothing fits, the quote stays as given and
 * is rejected as quote_too_short as before.
 */
function widen(p: Extracted, page: Page, ends: NameRef[], acrossLines = false): Extracted {
  if (norm(p.quote).length >= MIN_QUOTE) return p;
  const quote = widenQuote(p.quote, page.text, ends, { acrossLines });
  return quote ? { ...p, quote, widened: true } : p;
}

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

/**
 * Live round 6: "Marketing Manager at Province Apothecary" came back as a name and became a person.
 * A job title, a sentence, or (without a handle) anything not shaped like a name is never a person
 * (people.ts isPersonName); it is dropped with a debug note. A handle-only mention stays allowed.
 */
export function notAName(name: string, handle?: string): boolean {
  return normName(name) === "" || (!handle && !isPersonName(name));
}

export type DropReason = "no-name" | "no-quote" | "no-org-ring" | "cap" | "focal" | "is-a" | "no-full-name" | "dup";

/**
 * Orbit coverage fix 1: a name the orbit model returned that leaves with neither a person.near nor
 * a rejection says why in the debug feed (tag "drop:<reason>"), so a thin run shows where its
 * names went. Debug only; nothing else changes.
 */
function drop(ctx: StepCtx, page: Page, reason: DropReason, name: string) {
  ctx.run.emit({ type: "debug", kind: "page", detail: { tag: `drop:${reason}`, cache: false, url: page.url, note: name.trim() } });
}

function dropNotAName(ctx: StepCtx, page: Page, name: string, handle?: string): boolean {
  if (!notAName(name, handle)) return false;
  ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "skip:not-a-name", cache: false, url: page.url, note: name } });
  return true;
}

function onLinked(ctx: StepCtx, focal: Focal, page: Page, p: Extracted, foundVia: string[], about = true, author: AuthorMatch | null = null, ring2?: PageOpts["ring2"]) {
  const name = p.name.trim();
  const handle = p.handle?.trim() || undefined;
  if (isFocal(focal, name)) return drop(ctx, page, "focal", name);
  if (dropNotAName(ctx, page, name, handle)) return;
  if (!hasFullName(name) && !handle) return drop(ctx, page, "no-full-name", name);
  const fRef = refOf(focal);

  // A on a target's page: an A–D link, shown as "We think you know them" on D itself.
  if (focal.id !== "a" && isA(ctx, name, handle)) {
    const a = ctx.snap.people.a;
    const pa = widen(p, page, [fRef, refOf(a)]);
    const ok = acceptEdge(pa.quote, fRef, refOf(a), page.text, author);
    // D42 follow-up: A's own post naming D ("I was on Maya Lee's show") is A speaking.
    const byA = ok.ok ? null : byOther(page, pa.quote, a, fRef);
    if (!ok.ok && !byA) { reject(ctx, { url: page.url, from: focal.id, to: "a", quote: pa.quote, reason: ok.reason }, page.text, fRef, refOf(a)); return; }
    const edge = storeLink(ctx, focal, "a", pa, page, foundVia, byA, ok.ok ? ok.authorMatch : undefined);
    if (!edge) return drop(ctx, page, "dup", name);
    ctx.snap.aLinked[focal.id] ??= edge.id;
    suggestFor(ctx, focal.id);
    return;
  }
  if (focal.id === "a" && isA(ctx, name, handle)) return drop(ctx, page, "is-a", name);

  const pRef: NameRef = { name, aliases: handle ? [handle] : [] };
  p = widen(p, page, [fRef, pRef]);
  const ok = acceptEdge(p.quote, fRef, pRef, page.text, author);
  // D42 follow-up: the other person wrote the page ("I just sat down with Ale Penno …" on their
  // own post). Tried only with what the mention itself would store; re-derived below once stored.
  const mention = { name, aliases: pRef.aliases, handles: handle ? [handle] : [], urls: [page.url] };
  const failed = ok.ok ? null : ok.reason;
  const tentative = failed ? byOther(page, p.quote, mention, fRef) : null;
  if (failed && !tentative) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: failed }, page.text, fRef, pRef); return; }
  // The quote names A in full, but the page may be about a namesake (D35 follow-up).
  if (!about) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: "not_about_a" }); return; }
  const { id: pid } = addMention(ctx, {
    name, ...(handle ? { handle } : {}), ...(p.role ? { role: p.role } : {}), ...(p.org ? { org: p.org } : {}),
    url: page.url, quote: p.quote,
  });
  if (pid === focal.id) return drop(ctx, page, "focal", name);
  if (pid === "a") {
    if (focal.id === "a") return drop(ctx, page, "is-a", name);
    return onLinked(ctx, focal, page, { ...p, name: ctx.snap.people.a.name }, foundVia, about, author, ring2);
  }
  // The eval re-derives the author from the stored person, so the stored person must reproduce it.
  const byP = tentative ? byOther(page, p.quote, ctx.snap.people[pid], fRef, name) : null;
  if (failed && !byP) { reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: failed }, page.text, fRef, pRef); return; }
  const edge = storeLink(ctx, focal, pid, p, page, foundVia, byP, ok.ok ? ok.authorMatch : undefined);
  if (!edge) return drop(ctx, page, "dup", name);
  // Before person.near goes out, so the chip arrives with its photo (#27).
  attachPhoto(ctx.snap.people[pid], page, name);
  if (focal.id === "a") {
    ctx.snap.aLinked[pid] ??= edge.id;
    suggestFor(ctx, pid);
    return;
  }
  const [from, to] = edge.from === focal.id ? [refOf(focal), refOfPerson(ctx, pid, pRef)] : [refOfPerson(ctx, pid, pRef), refOf(focal)];
  const check = () => acceptEdge(edge.evidenceQuote, from, to, page.text, edge.authorMatch).ok;
  if (ring2) addRing2(ctx, ring2.dId, focal.id, pid, edge, check);
  else addNear(ctx, focal.id, pid, "linked", { edge, check });
}

/**
 * D50: someone linked to `via`, a ring-1 person of target `dId`. A new person joins dId's list as
 * ring 2 (person.near with via and depth 2); someone already around dId, a target or A gets only
 * the edge (edge.added with via, so the UI can draw the link to `via`). The edge itself is stored
 * already, through acceptEdge like every other (rule 1).
 */
function addRing2(ctx: StepCtx, dId: string, via: string, pid: string, edge: Edge, check: () => boolean) {
  if (process.env.NODE_ENV !== "production" && !check()) {
    ctx.run.emit({ type: "error", step: "orbit", message: `Dev check: an unverified ring-2 link to ${pid} was blocked`, recoverable: true });
    return;
  }
  const list = (ctx.snap.near[dId] ??= []);
  const targets = new Set(ctx.snap.targets.map(t => t.person.id));
  const have = list.find(n => n.personId === pid);
  if (have || pid === "a" || targets.has(pid)) {
    if (have && !targets.has(pid)) ctx.run.emit({ type: "edge.added", dId, personId: pid, edge, via, depth: 2 });
    return;
  }
  list.push({ personId: pid, ring: "linked", via, depth: 2 });
  const st = states.get(ctx.run);
  if (st && !st.inOrbit.has(pid)) { st.inOrbit.add(pid); ctx.bumpStats({ people: 1 }); }
  ctx.run.emit({ type: "person.near", dId, ring: "linked", person: structuredClone(ctx.snap.people[pid]), edge, via, depth: 2 });
  suggestFor(ctx, pid);
}

/**
 * D42 in the other direction (follow-up): the page's author is the *other* person, not the focal
 * one, and the quote is them speaking in the first person and naming the focal person inside the
 * quote. The same acceptEdge rule with the two ends swapped; the edge is stored from the author,
 * as the eval re-derives the match for an edge's `from`. `mentionName` is how this page names
 * the author when a merge stored them under another spelling.
 */
function byOther(page: Page, quote: string, who: { name: string; aliases: string[]; handles: string[]; urls?: string[] }, focalRef: NameRef, mentionName?: string): AuthorMatch | null {
  const author = ownVoice(page) ? pageAuthorMatch(page, { name: who.name, aliases: who.aliases, handles: who.handles, urls: who.urls ?? [] }) : null;
  if (!author) return null;
  const ref: NameRef = { name: mentionName ?? who.name, aliases: [...who.aliases, ...who.handles, who.name] };
  const ok = acceptEdge(quote, ref, focalRef, page.text, author);
  return ok.ok && ok.authorMatch ? author : null;
}

function onOrg(ctx: StepCtx, focal: Focal, page: Page, foundVia: string[], p: Extracted) {
  const name = p.name.trim();
  const handle = p.handle?.trim() || undefined;
  const org = focal.org!;
  if (isFocal(focal, name)) return drop(ctx, page, "focal", name);
  if (isA(ctx, name, handle)) return drop(ctx, page, "is-a", name);
  if (dropNotAName(ctx, page, name, handle)) return;
  if (!hasFullName(name) && !handle) return drop(ctx, page, "no-full-name", name);
  const pRef: NameRef = { name, aliases: handle ? [handle] : [] };
  // A roster prints one name per line, so the widened run may span lines; it must still name
  // the target too, and orgEvidenceOk (unchanged) still wants the org within 600 characters.
  p = widen(p, page, [refOf(focal), pRef], true);
  if (!orgEvidenceOk(p.quote, pRef, org, page.text)) {
    reject(ctx, { url: page.url, from: focal.id, to: name, quote: p.quote, reason: orgRejectReason(p.quote, pRef, page.text) }, page.text, null, pRef);
    addSeen(ctx, focal, page, p, "org_check");
    return;
  }
  const { id: pid } = addMention(ctx, {
    name, ...(handle ? { handle } : {}), ...(p.role ? { role: p.role } : {}), org, url: page.url, quote: p.quote,
  });
  if (pid === focal.id || pid === "a") return drop(ctx, page, pid === "a" ? "is-a" : "focal", name);
  const person = ctx.snap.people[pid];
  attachPhoto(person, page, name);
  const evidence = { url: page.url, quote: p.quote, ...(p.widened ? { quoteWidened: true as const } : {}) };
  person.orgEvidence ??= evidence;
  person.org ??= org;
  // The target's own words naming them: an edge as well, so the person.near goes out once, linked.
  const author = teammateOnOwnPage(p.quote, focal, refOfPerson(ctx, pid, pRef), page);
  const edge = author ? storeEdge(ctx, focal.id, pid, "worked_with", page, p.quote, foundVia, { authorMatch: author, focalId: focal.id, speaker: focal.id, widened: p.widened }) : undefined;
  if (edge) addNear(ctx, focal.id, pid, "linked", { edge, check: () => acceptEdge(edge.evidenceQuote, refOf(focal), refOfPerson(ctx, pid, pRef), page.text, edge.authorMatch).ok });
  else addNear(ctx, focal.id, pid, "org", { orgEvidence: evidence, check: () => orgEvidenceOk(evidence.quote, refOfPerson(ctx, pid, pRef), org, page.text) });
}

/**
 * D60: a name on a fetched page about the target's org that failed only the org check, or was cut
 * by the per-page cap, is listed as seen: unverified, with its url and quote. The quote must be on
 * the page and name them (verifyQuote, unchanged), so the only thing unproven is the org. A seen
 * name is never a Person, never near, never an edge and never counted (rules 1 and 2); tapping it
 * runs the known-name check (#29), and only what that proves joins the orbit. One entry per name
 * per run, none for someone already in the index, at most MAX_SEEN_PER_TARGET per target.
 */
function addSeen(ctx: StepCtx, focal: Focal, page: Page, p: Extracted, why: Seen["why"]) {
  if (page.via === "snippet" || !ctx.snap.targets.some(t => t.person.id === focal.id)) return;
  const name = p.name.trim();
  if (!hasFullName(name) || notAName(name) || isFocal(focal, name) || isA(ctx, name)) return;
  if (!verifyQuote(p.quote, page.text).ok || findName(name, [], p.quote) < 0) return;
  const key = normName(name);
  const known = (n: string) => normName(n) === key;
  if (Object.values(ctx.snap.people).some(x => [x.name, ...x.aliases].some(known))) return;
  const all = (ctx.snap.seen ??= {});
  if (Object.values(all).some(list => list.some(s => known(s.name)))) return;
  const list = (all[focal.id] ??= []);
  if (list.length >= MAX_SEEN_PER_TARGET) return;
  const role = p.role?.trim();
  const seen: Seen = { name, ...(role ? { role } : {}), url: page.url, quote: p.quote.trim(), why };
  list.push(seen);
  ctx.run.emit({ type: "person.seen", dId: focal.id, seen: structuredClone(seen) });
}

// A reshare or repost carries someone else's post under the sharer's name and URL, so its "I"
// and "we" may be the original author's (live: Paul Neuhart's reshare of Ethan Seldner's hiring
// post). Such a page is nobody's own voice: no D42 author match, either end.
const RESHARE = /\b(?:reshared|reposted) from\b|\breposted this\b/i;
export const ownVoice = (page: Pick<Page, "text">) => !RESHARE.test(page.text);

/**
 * D42 follow-up 2: an org-ring quote on the target's own page, in the target's own voice, that
 * names the colleague ("I work with Nikolai Garnett on analytics", "my teammate Jo Roe") is a
 * direct link, not only a shared employer. Returns the author match when the quote passes
 * acceptEdge exactly as D42 defines it (pageAuthorMatch on the target, first person, no other
 * voice, the colleague named inside the quote); never on a team page (pageAuthorMatch), a roster
 * line (no first person) or a reshare. The person keeps their orgEvidence as well.
 */
export function teammateOnOwnPage(quote: string, focal: Focal, mention: NameRef, page: Pick<Page, "url" | "title" | "text">): AuthorMatch | null {
  if (!ownVoice(page)) return null;
  const author = pageAuthorMatch(page, { ...refOf(focal), handles: focal.handles, urls: focal.urls ?? [] });
  if (!author || !firstPersonByAuthor(quote) || findName(mention.name, mention.aliases, quote) < 0) return null;
  return acceptEdge(quote, refOf(focal), mention, page.text, author).ok ? author : null;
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

/**
 * Which end an edge starts from. A directional relation (hosted, invested_in, …) follows the
 * orbit model's `direction` when it gave one (05 § Step 4 → Direction); otherwise, and for every
 * other relation, the author of the page comes first (D42), else the focal person.
 */
export function orient(focalId: string, pid: string, relation: string, direction: string | null | undefined, byOtherAuthor: boolean): [string, string] {
  const d = DIRECTED.includes(toRelation(relation)) ? toDirection(direction) : undefined;
  if (d) return d === "other_to_focal" ? [pid, focalId] : [focalId, pid];
  return byOtherAuthor ? [pid, focalId] : [focalId, pid];
}

// D50 follow-up: the orbit model read "Every week, Nathan Bush … will share the news" as Gavin
// hosting Nathan, and a town-hall recap as "collaborated". The quote must carry the verb: a
// hosting word for hosted / guest_of, a making-together word for collaborated / worked_with.
const HOSTING = /\b(?:host(?:s|ed|ing)?|co-?host(?:s|ed)?|interview(?:s|ed|ing)?|sits? down with|sat down with|joined (?:us|me)|joins (?:us|me)|guests?|on the (?:show|podcast|pod|stream|livestream|channel)|episodes?|podcast|having me|had me on)\b/i;
const MAKING = /\b(?:built|build(?:s|ing)?|made|launch(?:ed|es|ing)?|co-?found(?:ed|ers?|ing)|co-?wr(?:ote|itten|iting)|co-?author(?:s|ed)?|co-?creat(?:ed|ors?)|co-?produc(?:ed|ers?)|work(?:s|ed|ing)? (?:on|with|together|alongside)|partner(?:s|ed|ing|ship)?|collab\w*|teamed up|(?:filmed|recorded|shot|created|wrote|produced|designed|developed|ran|organi[sz]ed|started)\b.{0,80}\btogether)\b/i;
const NEEDS: Partial<Record<Relation, RegExp>> = { hosted: HOSTING, guest_of: HOSTING, collaborated: MAKING, worked_with: MAKING };
// A downgraded link is a mention, not a tie: it scores like a weak "other".
export const DOWNGRADE_FACTOR = 0.6;

/** The relation the quote supports: the model's, or "other" when the quote has no verb for it. */
export function groundRelation(relation: Relation, quote: string): { relation: Relation; downgraded: boolean } {
  const re = NEEDS[relation];
  return re && !re.test(quote) ? { relation: "other", downgraded: true } : { relation, downgraded: false };
}

// One link from this page between the focal person and `pid`, oriented and stored.
function storeLink(ctx: StepCtx, focal: Focal, pid: string, p: Extracted, page: Page, foundVia: string[], byOtherAuthor: AuthorMatch | null, focalAuthor?: AuthorMatch): Edge | undefined {
  const g = groundRelation(toRelation(p.relation), p.quote);
  const [from, to] = orient(focal.id, pid, g.relation, p.direction, !!byOtherAuthor);
  const speaker = byOtherAuthor ? pid : focalAuthor ? focal.id : undefined;
  return storeEdge(ctx, from, to, g.relation, page, p.quote, foundVia, { authorMatch: byOtherAuthor ?? focalAuthor, focalId: focal.id, speaker, widened: p.widened, downgraded: g.downgraded });
}

const refById = (ctx: StepCtx, id: string): NameRef => {
  const p = ctx.snap.people[id];
  return p ? { name: p.name, aliases: [...p.aliases, ...p.handles] } : { name: id, aliases: [] };
};

/**
 * hosted / guest_of as stored: hosted(host → guest). The quote decides when it says who hosts
 * (hostOf); otherwise the oriented edge, with guest_of turned into hosted (canonicalEdge, D43).
 */
export function directedEdge(quote: string, e: { from: string; to: string; relation: Relation }, from: NameRef, to: NameRef, speaker?: "a" | "b") {
  if (e.relation !== "hosted" && e.relation !== "guest_of") return canonicalEdge(e);
  const h = hostOf(quote, from, to, speaker);
  if (h === "unknown") return canonicalEdge(e);
  return h === "a" ? { from: e.from, to: e.to, relation: "hosted" as const } : { from: e.to, to: e.from, relation: "hosted" as const };
}

// One record per link (05 § People index → Edge dedupe): the same quote under www. and not, or
// as guest_of one way and hosted the other, is a repeat. A repeat with higher confidence
// replaces the stored fields in place (the id other records point at stays); the same quote for
// the same pair on a mirror host only adds that url to `alsoAt`. Either way it returns
// undefined, so no second person.near or edge.added goes out.
type StoreOpts = { authorMatch?: AuthorMatch; focalId: string; speaker?: string; widened?: true; downgraded?: boolean };

function storeEdge(ctx: StepCtx, from: string, to: string, relation: string, page: Page, quote: string, foundVia: string[], o: StoreOpts): Edge | undefined {
  const rel = toRelation(relation);
  const speaker = o.speaker === from ? "a" as const : o.speaker === to ? "b" as const : undefined;
  const dir = directedEdge(quote, { from, to, relation: rel }, refById(ctx, from), refById(ctx, to), speaker);
  const id = edgeId(dir.from, dir.to, page.url, quote);
  if (ctx.snap.edges.some(e => e.id === id)) return undefined;
  const other = from === o.focalId ? to : from;
  const display = displayQuoteFor(quote, page.text, refById(ctx, other), refById(ctx, o.focalId));
  const edge: Edge = {
    id, ...dir,
    evidenceUrl: page.url, evidenceQuote: quote.trim(),
    evidenceVia: page.via === "snippet" ? "snippet" : "page",
    pageDate: page.date,
    confidence: Math.round(edgeConfidence(rel, page.date) * (o.downgraded ? DOWNGRADE_FACTOR : 1) * 1000) / 1000,
    foundVia: [...foundVia],
    ...(o.authorMatch ? { authorMatch: o.authorMatch } : {}),
    ...(display && display !== quote.trim() ? { displayQuote: display } : {}),
    ...(o.widened ? { quoteWidened: true as const } : {}),
  };
  const key = edgeKey(edge);
  const have = ctx.snap.edges.find(e => edgeKey(e) === key);
  if (have) {
    if (edge.confidence > have.confidence) Object.assign(have, { ...edge, id: have.id, foundVia: [...new Set([...have.foundVia, ...foundVia])] });
    return undefined;
  }
  const mirror = ctx.snap.edges.find(e => mirrorKey(e) === mirrorKey(edge));
  if (mirror) {
    if (!edgeUrls(mirror).some(u => edgeUrlKey(u) === edgeUrlKey(page.url))) mirror.alsoAt = [...(mirror.alsoAt ?? []), page.url];
    mirror.foundVia = [...new Set([...mirror.foundVia, ...foundVia])];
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

// ---- Direction and receipts (D43 follow-up 2) ----


// Where the quote names this person: a full form first (name, alias, first + last, honorific
// and credentials stripped); only if none, a first or last name of 3+ letters ("Ale with Glen
// Schofield"). Positions are in norm(quote). Direction only: verification never uses this.
function nameSpan(q: string, who: NameRef): Span | null {
  const parts = norm(splitName(who.name).name).split(" ").filter(Boolean);
  const full = [who.name, splitName(who.name).name, ...who.aliases].map(n => norm(n)).filter(n => n.includes(" "));
  if (parts.length > 2) full.push(`${parts[0]} ${parts.at(-1)}`);
  const loose = parts.length >= 2 ? [parts[0], parts.at(-1)!].filter(w => w.length >= 3) : [];
  for (const forms of [full, loose]) {
    let best: Span | null = null;
    for (const v of forms) {
      const m = new RegExp(`(^|[^a-z0-9@])${escapeRe(v)}(?=[^a-z0-9]|$)`).exec(q);
      if (m && (!best || m.index < best.at)) best = { at: m.index + m[1].length, end: m.index + m[0].length };
    }
    if (best) return best;
  }
  return null;
}

// The label right before or after a name: "your host, Eitan Koter", "hosted by X", "X, host of",
// "on X's show", "X's guest"; or "my guest X", "X joins us".
const HOST_BEFORE = /(?:\bhost(?:ed by)?|\b(?:interviewed|presented|moderated|welcomed) by)[\s,:-]*(?:is\s+)?$/;
const HOST_AFTER = /^(?:,?\s*(?:the |your |our )?(?:co-?)?host\b|'s\s+(?:[\w-]+\s+){0,3}?(?:show|podcast|guest|channel|program|programme|livestream)\b)/;
const GUEST_BEFORE = /\bguests?[\s,:-]*(?:is\s+|today\s+is\s+)?$/;
const GUEST_AFTER = /^(?:,?\s*(?:my |our |the |a |this week's |today's )?(?:special )?guest\b|\s+(?:joins|joined|is joining) (?:us|me)\b|\s+(?:was|is) (?:a |our |my |the )?guest\b)/;
// Between two names: "Y was interviewed by X", "Y, a guest on X's show", "Y joins X" (the second
// hosts); "X sits down with Y", "X welcomes Y", "X dives deep into … Y", "X is joined by Y" (the first).
const SECOND_HOSTS = /\b(?:hosted|interviewed|welcomed|invited|presented|moderated) by\b|\bguests? (?:of|on)\b|\b(?:appears?|appeared|was|is|comes?|came) on\b|\b(?:joins|joined)\s*$/;
const FIRST_HOSTS = /\b(?:sits?|sat) down with\b|\b(?:talks?|talked|chats?|chatted|speaks?|spoke|catches up|caught up)\s+(?:with|to)\b|\b(?:welcomes?|welcomed|interviews?|interviewed|hosts?|hosted|invites?|invited|meets?|is joined by|was joined by|spends?|spent|dives? (?:deep )?into|digs? into)\b/;
// A first-person quote: "Thank you to Jane Roe for having me on" (the named person hosts);
// "I spent some time with … Davide Pinto", "my guest", "we meet Nina Freeman" (the speaker hosts).
const FIRST_PERSON_WORD = /(?:^|[^a-z'])(?:i|me|my|we|i'm|i've|we're)(?=[^a-z']|$)/;
const SPEAKER_GUEST = /\bhaving me\b|\bhad me\b|\binvited me\b|\bhosting me\b|\bguest (?:of|on)\b|\bi (?:was|am) (?:on|a guest)\b|\bmy (?:episode|interview|appearance) (?:on|with)\b/;
const SPEAKER_HOSTS = /\b(?:i|we)\s+(?:[\w']+\s+){0,2}?(?:invited|welcomed?|interviewed|hosted|hosting|sat down with|sit down with|spent (?:some )?time with|spoke with|talked (?:with|to)|chatted with|meet|met)\b|\bto (?:welcome|host)\b|\bwelcom(?:e|ed|ing) (?:my|our)\b|\bmy (?:special )?guests?\b|\bjoined me\b|\bjoining (?:me|us)\b|\bon my (?:show|podcast|channel)\b/;
const MAX_BETWEEN = 160;

/**
 * Who hosts, read from the quote alone (D43 follow-up 2): "a", "b", or "unknown". The orbit
 * model's relation is about the focal person and was often turned around (live round 4: 6 of 8
 * hosted edges backwards), so a quote that says who hosts settles it. `speaker` is whoever a
 * first-person quote is by, when known (the page's author); otherwise the one of the two the
 * quote doesn't name.
 */
export function hostOf(quote: string, a: NameRef, b: NameRef, speaker?: "a" | "b"): "a" | "b" | "unknown" {
  const q = norm(quote).replace(/[“”"]/g, " ").replace(/\s+/g, " ");
  const ma = nameSpan(q, a), mb = nameSpan(q, b);
  const other = (x: "a" | "b") => (x === "a" ? "b" : "a");

  // A label beside a name.
  const host = new Set<"a" | "b">(), guest = new Set<"a" | "b">();
  for (const [who, m] of [["a", ma], ["b", mb]] as const) {
    if (!m) continue;
    const before = q.slice(Math.max(0, m.at - 40), m.at), after = q.slice(m.end, m.end + 60);
    if (HOST_BEFORE.test(before) || HOST_AFTER.test(after)) host.add(who);
    if (GUEST_BEFORE.test(before) || GUEST_AFTER.test(after)) guest.add(who);
  }
  const hosts = new Set([...host, ...[...guest].map(other)].filter(x => !(host.has(x) && guest.has(x))));
  if (hosts.size === 1) return [...hosts][0];

  // A verb between the two names.
  if (ma && mb) {
    const [first, second]: ["a" | "b", "a" | "b"] = ma.at < mb.at ? ["a", "b"] : ["b", "a"];
    const [s1, s2] = first === "a" ? [ma, mb] : [mb, ma];
    const between = q.slice(s1.end, s2.at);
    if (between.length <= MAX_BETWEEN) {
      if (SECOND_HOSTS.test(between)) return second;
      if (FIRST_HOSTS.test(between)) return first;
      // A caption that opens the quote: "Ale with Glen Schofield, creator of Dead Space."
      if (s1.at <= 1 && /^\s*with\s*$/.test(between)) return first;
    }
  }

  // A first-person quote: the speaker is given, or is the one the quote doesn't name.
  if (FIRST_PERSON_WORD.test(q)) {
    const spk = speaker ?? (ma && !mb ? "b" : mb && !ma ? "a" : undefined);
    if (spk) {
      if (SPEAKER_GUEST.test(q)) return other(spk);
      if (SPEAKER_HOSTS.test(q)) return spk;
    }
  }
  return "unknown";
}

// The quote's place in the original text: exact, or ignoring case and runs of whitespace.
function locate(quote: string, text: string): Span | null {
  const q = quote.trim();
  const at = text.indexOf(q);
  if (at >= 0) return { at, end: at + q.length };
  const m = new RegExp(q.split(/\s+/).map(escapeRe).join("\\s+"), "i").exec(text);
  return m ? { at: m.index, end: m.index + m[0].length } : null;
}

/** The quote cut back to its last whole word, with "…", when the page shows it was cut mid-word; else null. */
export function trimCut(quote: string, text: string): string | null {
  const q = quote.trim();
  const at = locate(q, text);
  if (!at || !/[\p{L}\p{N}]$/u.test(q) || !/^[\p{L}\p{N}]/u.test(text.slice(at.end))) return null;
  const cut = q.replace(/\s*\S+$/, "").replace(/[\s,;:–—-]+$/, "");
  return cut ? `${cut}…` : null;
}

/**
 * What a receipt shows for an edge whose quote doesn't name `other` in full or was cut mid-word
 * (live round 4: "“HPV has the incredible ability to integrate itself into a human’s ch"). The
 * shortest run of whole sentences on the page that starts or ends at the quote's sentence, holds
 * both names, stays within 600 characters of the quote and is at most 320 characters; failing
 * that, the quote trimmed to a word boundary. Null when the quote is fine as it is. Display
 * only: evidenceQuote, the text verifyQuote checked, is never changed.
 */
export function displayQuoteFor(quote: string, text: string, other: NameRef, focal: NameRef): string | null {
  const named = (s: string, who: NameRef) => findName(who.name, who.aliases, s) >= 0;
  const cut = trimCut(quote, text);
  if (named(quote, other)) return cut;
  const at = locate(quote, text);
  const spans = at ? sentenceSpans(text) : [];
  const i = spans.findIndex(s => s.at <= at!.at && at!.at < Math.max(s.end, s.at + 1));
  let best: string | null = null;
  for (let j = i; i >= 0 && j >= Math.max(0, i - 3); j--) {
    for (let k = i; k < Math.min(spans.length, i + 4); k++) {
      if (at!.at - spans[j].at > NEAR || spans[k].end - at!.at > NEAR) continue;
      const run = text.slice(spans[j].at, spans[k].end).replace(/\s+/g, " ").trim();
      if (run.length > WIDEN_MAX || (best && run.length >= best.length)) continue;
      if (named(run, other) && named(run, focal)) best = run;
    }
  }
  return best ?? cut;
}
