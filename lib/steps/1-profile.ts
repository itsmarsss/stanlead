// Step 1 · Profile and link-in-bio pivot (dev/docs/05-pipeline.md § Step 1, #11).
// Reads A's links (and the socials behind a link-in-bio page), takes handles and the booking
// link from URLs in code, asks the fast model who A is, and keeps only style samples that are
// really on A's pages. Writes snap.normalized first from the user's own words, so a timeout
// or a failed fetch still leaves a usable profile. A's Stan Store (D43) also says what A sells
// and for whom: offers are read from the store page in code, the model adds missed ones and the
// audience, and every offer is checked against the page text before it is stored. Writing samples
// for Your voice (D38) also come from code: the store's bio and product descriptions, first-person
// passages on A's pages, and A's first two newsletter posts, all from A's own pages only.
// Code decides first whether the store is A's at all (storeOwner): someone else's store gives
// nothing, not its offers, samples, name, handle or socials.
// With no name given (D48: a goal plus one link), A's name is read from A's page titles in code,
// then the store's, then the model's (kept only if it is written on one of A's pages); until then
// A is "You", and if nothing gives a name the run goes on as "You".
import { fetchPage } from "../fetchPage";
import { anySignal, timeoutSignal } from "../http";
import {
  deriveAudience, firstPersonPassages, handleFromUrl, handlesFromUrls, isLinkInBio, isPlaceholderName, isStoreOf, isStorefront,
  looksLikePersonName, nameFromPages, newsletterIndex, OFFER_KINDS, offerKind, offersOnPages, parseStorefront, pickBookingUrl,
  pickStyleSamples, postLinks, productUrlFor, storeOwner, storeSamples, storefrontUrl, verifiedName, type SampleCandidate,
} from "../handles";
import { llm } from "../llm";
import { indexFor } from "../people";
import { samePlace, schoolIn, schoolOf } from "../places";
import { profilePrompt, type ProfileOut } from "../prompts/profile";
import { domainOf } from "../search";
import type { Offer, OfferKind, Page, RunSnapshot, StyleSource } from "../types";
import { verifyQuote } from "../verify";
import type { Step, StepCtx } from "./types";

const MAX_LINKS = 3;

export const profile: Step = {
  id: "profile",
  label: "Reading about you",
  timeoutMs: 8_000,
  run,
};

async function run(ctx: StepCtx) {
  const { snap } = ctx;
  const links = snap.profile.links.slice(0, MAX_LINKS);
  writeNormalized(ctx, basic(snap));
  if (!links.length) return;

  const pages = await readLinks(ctx, links);
  // A's own pages first, so a store behind them is checked against the name they give.
  const asked = isPlaceholderName(snap.profile.name);
  adoptName(ctx, nameFromPages(pages.filter(p => !isStorefront(p.requested)).map(p => ({ url: p.page.url, title: p.page.title }))));
  // Only A's own links and the links on A's link-in-bio pages count as A's.
  const ownOf = (ps: Read[]) => [...links, ...ps.filter(p => isLinkInBio(p.requested)).flatMap(p => p.page.links)];
  const found = await readStore(ctx, pages, ownOf(pages));
  const notA = found && !isAs(ctx, found, ownOf(pages.filter(p => p !== found))) ? handleFromUrl(found.requested) : null;
  const store = notA === null ? found : null;
  if (found && !store && pages.includes(found)) pages.splice(pages.indexOf(found), 1);
  if (store && !pages.includes(store)) pages.push(store);
  const own = ownOf(pages).filter(u => !notA || !isStoreOf(u, notA));
  const platforms = platformsFromUrls(own);
  const fromStore = store ? parseStorefront(store.page, store.requested) : null;
  if (fromStore?.name && looksLikePersonName(fromStore.name)) adoptName(ctx, fromStore.name);
  const pageTexts = () => pages.filter(p => p.page.text.trim()).map(p => p.page.text);
  const offers = fromStore ? offersOnPages(fromStore.offers, pageTexts()) : [];
  const storeName = fromStore?.name && fromStore.name.toLowerCase() !== snap.profile.name.trim().toLowerCase() ? [fromStore.name] : [];
  const fromPages = codeSamples(pages, store);
  const base = {
    ...snap.normalized!, aliases: storeName, handles: handlesFromUrls(own), bookingUrl: pickBookingUrl(own),
    isCreator: isCreatorOf(own, [snap.profile.about ?? "", snap.goal]),
    ...(platforms.length ? { platforms } : {}), ...(offers.length ? { offers, ...audienceOf("", offers) } : {}),
    ...samplesOf(fromPages),
  };
  writeNormalized(ctx, base);

  // A's newsletter posts are read alongside the profile call; it doesn't need them.
  const posts = readPosts(ctx, own);
  const readable = pages.filter(p => p.page.text.trim().length > 0);
  const out = readable.length > 0 && !ctx.signal.aborted ? await llm({
    tier: "fast", tag: "profile", signal: ctx.signal, schema: profilePrompt.schema,
    prompt: profilePrompt.build({
      name: snap.profile.name, about: snap.profile.about, goal: snap.goal,
      pages: readable.map(p => ({ url: p.page.url, text: p.page.text })),
      ...(store ? { store: { offers } } : {}),
      ...(asked && isPlaceholderName(snap.profile.name) ? { askName: true } : {}),
    }),
  }, ctx.run) : null;
  const fromPosts = (await posts).flatMap(p => firstPersonPassages(p.page.text, { url: p.page.url, kind: "post" }));
  if (!out) {
    if (fromPosts.length) writeNormalized(ctx, { ...base, ...samplesOf([...fromPages, ...fromPosts]) });
    return;
  }

  adoptName(ctx, verifiedName(out.name, readable.map(p => p.page)));
  // The model's picks count only when they are really on one of A's pages.
  const fromModel = out.styleSamples.flatMap((s): SampleCandidate[] => {
    const page = readable.find(p => verifyQuote(s, p.page.text).ok);
    if (!page) return [];
    const same = fromPages.find(c => c.url === page.page.url && c.text.toLowerCase() === s.trim().toLowerCase());
    return [{ text: s.trim(), url: page.page.url, kind: same?.kind ?? "page", model: true }];
  });
  writeNormalized(ctx, {
    ...base,
    aboutA: out.aboutA.trim() || base.aboutA,
    goal: {
      intent: out.goal.intent.trim() || base.goal.intent,
      domain: out.goal.domain.trim(),
      constraints: out.goal.constraints.filter(Boolean),
    },
    aliases: unique([...storeName, ...out.aliases].filter(a => a.trim() && a.trim().toLowerCase() !== snap.profile.name.trim().toLowerCase())),
    orgs: unique(out.orgs.filter(Boolean)),
    isCreator: isCreatorOf(own, [snap.profile.about ?? "", snap.goal, out.aboutA]),
    ...samplesOf([...fromModel, ...fromPages, ...fromPosts]),
    ...world(out, platforms),
    ...(store ? storeFields(out, offers, store, pageTexts) : {}),
  });
  seedSchools(ctx, out.schools ?? [], readable);
}

// Platforms where a handle means A publishes to an audience (GitHub, X and Medium don't, alone).
const CONTENT_PLATFORMS = new Set(["YouTube", "TikTok", "Instagram", "Twitch", "Substack"]);
const CREATOR_WORDS = /\b(audiences?|followers?|subscribers?|creators?|content|influencers?|brand deals?|sponsors?(hips?)?)\b/i;

/**
 * Is A a creator? Code decides (D45 follow-up), never the model: live, a Waterloo CS student with
 * only a GitHub link came back `isCreator: true`. A creator has a home for an audience among A's
 * own links (a link-in-bio page or Stan Store, or a profile handle on a content platform) AND
 * A's words (the about line, the goal, the model's summary of A's pages) talk about an audience,
 * followers, content or being a creator. A developer with a GitHub link is not one.
 */
export function isCreatorOf(own: string[], words: string[]): boolean {
  const home = own.some(u => isLinkInBio(u) || (!!handleFromUrl(u) && platformsFromUrls([u]).some(p => CONTENT_PLATFORMS.has(p))));
  return home && words.some(w => CREATOR_WORDS.test(w));
}

const MAX_MENTION = 300;

/**
 * A's schools as A's own places (D39 follow-up 2), so a target's checked place whose quote names
 * the school becomes shared ground. Only a school A's about line or one of A's pages names, the
 * quote being that text; it is labelled as A's own words (fromProfile, url ""), never a public
 * source, and the target's side must still be a checked quote on their page.
 */
function seedSchools(ctx: StepCtx, schools: string[], pages: Read[]) {
  const about = ctx.snap.profile.about?.trim() ?? "";
  for (const name of unique(schools)) {
    const quote = mentionOf(name, about) ?? pages.map(p => mentionOf(name, p.page.text)).find(q => q !== undefined);
    if (!quote) continue;
    const list = ((ctx.snap.places ??= { found: {}, shared: [] }).found.a ??= []);
    if (list.some(p => p.fromProfile && samePlace(p, { name, type: "school" }))) continue;
    list.push({ name, type: "school", quote, url: "", fromProfile: true });
  }
}

// The line of `text` that names the school (its own words, or the alias table's), or undefined.
function mentionOf(name: string, text: string): string | undefined {
  const school = schoolOf(name);
  const names = (line: string) => line.toLowerCase().includes(name.toLowerCase()) || (!!school && schoolIn(line)?.school === school);
  const line = text.split("\n").map(l => l.trim()).find(l => l && names(l));
  return line ? line.slice(0, MAX_MENTION) : undefined;
}

// Code's samples from the pages already read: the store's bio and descriptions, and first-person
// passages on A's other pages. Every page here is one of A's links or the store behind them.
// ownText (keepShort) keeps the store's bio, which page.text loses to Readability.
function codeSamples(pages: Read[], store: Read | null): SampleCandidate[] {
  return pages.flatMap(p => {
    const text = p.page.ownText ?? p.page.text;
    return p === store
      ? storeSamples({ ...p.page, text }, p.requested).map(c => ({ ...c, url: p.page.url }))
      : firstPersonPassages(text, { url: p.page.url, kind: "page" });
  });
}

function samplesOf(cands: SampleCandidate[]): { styleSamples: string[]; styleSampleSources?: StyleSource[] } {
  const { samples, sources } = pickStyleSamples(cands);
  return { styleSamples: samples, ...(sources.length ? { styleSampleSources: sources } : {}) };
}

const POST_MS = 2_500;
const MAX_POSTS = 2;

// A's first two newsletter posts (Substack, Beehiiv, Medium among A's own URLs): post links A
// gave, else the publication's post list, one extra read. Each read has a short cap and stops
// with the step, and whatever arrived by then is used.
async function readPosts(ctx: StepCtx, own: string[]): Promise<Read[]> {
  const index = newsletterIndex(own);
  if (!index || ctx.signal.aborted) return [];
  let urls = postLinks(own, index, MAX_POSTS);
  if (urls.length < MAX_POSTS) {
    const list = await readOne(ctx, index);
    urls = postLinks([...urls, ...(list?.page.links ?? [])], index, MAX_POSTS);
  }
  const got = await Promise.all(urls.map(u => readOne(ctx, u)));
  return got.filter((x): x is Read => !!x);
}

// Post pages are read the default way: Readability keeps the post and drops the comments under it.
async function readOne(ctx: StepCtx, url: string): Promise<Read | null> {
  if (ctx.signal.aborted) return null;
  ctx.progress(`Reading ${domainOf(url) || url}`, url);
  const page = await fetchPage(url, undefined, {
    signal: anySignal(ctx.signal, timeoutSignal(POST_MS)), focal: focalOf(ctx), h: ctx.run,
  }).catch(() => null);
  if (!page) return null;
  ctx.bumpStats({ pagesRead: 1 });
  return { requested: url, page };
}

const STORE_MS = 3_000;

// A's Stan Store page: one of A's links, or (behind a link-in-bio page) fetched now with a short
// budget, so the profile call still has time to answer inside the step's 8 s.
async function readStore(ctx: StepCtx, pages: Read[], own: string[]): Promise<Read | null> {
  const read = pages.find(p => isStorefront(p.requested) || isStorefront(p.page.url));
  if (read) return read;
  const url = storefrontUrl(own);
  if (!url || ctx.signal.aborted) return null;
  ctx.progress(`Reading ${domainOf(url) || url}`, url);
  const page = await fetchPage(url, undefined, { signal: anySignal(ctx.signal, timeoutSignal(STORE_MS)), focal: focalOf(ctx), h: ctx.run, keepShort: true }).catch(() => null);
  if (!page) return null;
  ctx.bumpStats({ pagesRead: 1 });
  return { requested: url, page };
}

// Is the store A's? Code decides from the store's name and A's own words and links (storeOwner).
// When it isn't, the debug overlay and the feed say so, and nothing on it is used.
function isAs(ctx: StepCtx, store: Read, otherUrls: string[]): boolean {
  const { name } = parseStorefront(store.page, store.requested);
  const owner = storeOwner({ storeName: name, store: store.requested, name: ctx.snap.profile.name, about: ctx.snap.profile.about, otherUrls });
  if (owner.own) return true;
  const where = store.requested.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
  const note = `Link ${where} looks like someone else's page (name mismatch); ignored`;
  ctx.run.emit({ type: "debug", kind: "page", detail: { tag: "profile:not-own", cache: false, url: store.requested, note } });
  ctx.progress(`${where} looks like ${name ? `${name}'s` : "someone else's"} page, not yours; skipped`, store.requested);
  return false;
}

// The store's offers (code's first, then the model's, each checked on the page) and the audience line.
function storeFields(out: ProfileOut, fromCode: Offer[], store: Read, texts: () => string[]): { offers?: Offer[]; audience?: string; audienceSource?: "model" | "derived" } {
  const fromModel: Offer[] = (out.offers ?? []).map(o => {
    const url = productUrlFor(o.title, store.page.links, store.requested);
    return { title: o.title, kind: kindOf(o.kind, o.title), ...(o.price ? { price: o.price } : {}), ...(url ? { url } : {}) };
  });
  const offers = offersOnPages([...fromCode, ...fromModel], texts());
  return { ...(offers.length ? { offers } : {}), ...audienceOf(out.audience ?? "", offers) };
}

// The model's one line, else (with offers) one derived from the offer titles in code.
function audienceOf(fromModel: string, offers: Offer[]): { audience?: string; audienceSource?: "model" | "derived" } {
  const line = fromModel.split("\n")[0].trim().slice(0, 200);
  if (line) return { audience: line, audienceSource: "model" };
  const derived = deriveAudience(offers);
  return derived ? { audience: derived, audienceSource: "derived" } : {};
}

const kindOf = (k: string | null | undefined, title: string): OfferKind => {
  const kind = (k ?? "").trim().toLowerCase();
  return (OFFER_KINDS as string[]).includes(kind) ? kind as OfferKind : offerKind(title);
};

const MAX_TOPICS = 5;

// The world fields (D39), only when the model or A's links gave something: older runs and tests
// see the same normalized profile as before.
function world(out: { schools?: string[] | null; locations?: string[] | null; platforms?: string[] | null; topics?: string[] | null }, fromLinks: string[]) {
  const f = {
    schools: unique(out.schools ?? []), locations: unique(out.locations ?? []),
    platforms: unique([...fromLinks, ...(out.platforms ?? [])]), topics: unique(out.topics ?? []).slice(0, MAX_TOPICS),
  };
  return Object.fromEntries(Object.entries(f).filter(([, v]) => v.length)) as Partial<typeof f>;
}

// Platforms A publishes on, read from the hosts of A's own links (deterministic, no model).
const PLATFORM_HOSTS: [RegExp, string][] = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"], [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)twitch\.tv$/, "Twitch"], [/(^|\.)substack\.com$/, "Substack"], [/(^|\.)(twitter|x)\.com$/, "X"],
  [/(^|\.)github\.com$/, "GitHub"], [/(^|\.)medium\.com$/, "Medium"],
];

export function platformsFromUrls(urls: string[]): string[] {
  const out: string[] = [];
  for (const u of urls) {
    let host = "";
    try { host = new URL(u).hostname.toLowerCase(); } catch { continue; }
    const hit = PLATFORM_HOSTS.find(([re]) => re.test(host));
    if (hit && !out.includes(hit[1])) out.push(hit[1]);
  }
  return out;
}

type Read = { requested: string; page: Page };

// At most 3 links at once. fetchPage goes through the shared page pool and gives up when the
// step's signal fires, so one slow link can't hold the step past its 8 s timeout.
async function readLinks(ctx: StepCtx, links: string[]): Promise<Read[]> {
  const focal = focalOf(ctx);
  const got = await Promise.all(links.map(async url => {
    ctx.progress(`Reading ${domainOf(url) || url}`, url);
    // keepShort: these are A's own pages, where a short bio line is writing, not a menu.
    const page = await fetchPage(url, undefined, { signal: ctx.signal, focal, h: ctx.run, keepShort: true }).catch(() => null);
    if (page) ctx.bumpStats({ pagesRead: 1 });
    return page ? { requested: url, page } : null;
  }));
  return got.filter((x): x is Read => !!x);
}

// "You" is not a name to keep a window around on a long page.
const focalOf = (ctx: StepCtx) => isPlaceholderName(ctx.snap.profile.name) ? [] : [ctx.snap.profile.name];

// A gave no name and one was read (D48): it replaces the "You" placeholder everywhere A's name is
// read (the profile, A's person), once. A name A typed is never replaced.
function adoptName(ctx: StepCtx, name: string | undefined) {
  if (!name || !isPlaceholderName(ctx.snap.profile.name)) return;
  ctx.snap.profile.name = name;
  const a = ctx.snap.people.a;
  if (a) {
    a.name = name;
    a.aliases = a.aliases.filter(x => x.trim().toLowerCase() !== name.toLowerCase());
  }
  ctx.progress(`Reading your page… you're ${name}`);
}

type Normalized = NonNullable<RunSnapshot["normalized"]>;

// The user's own words: the about line is aboutA and the goal is taken as written.
function basic(snap: RunSnapshot): Normalized {
  return {
    aboutA: snap.profile.about?.trim() ?? "",
    goal: { intent: snap.goal.trim(), domain: "", constraints: [] },
    aliases: [], handles: [], orgs: [], isCreator: false, styleSamples: [],
  };
}

// snap.normalized and A's seed in the people index stay in step.
function writeNormalized(ctx: StepCtx, n: Normalized) {
  const clean: Normalized = { ...n };
  if (!clean.bookingUrl) delete clean.bookingUrl;
  ctx.snap.normalized = clean;
  indexFor(ctx.run).seed({ id: "a", name: ctx.snap.profile.name, aliases: n.aliases, handles: n.handles });
}

function unique(xs: string[]): string[] {
  const seen = new Set<string>();
  return xs.map(x => x.trim()).filter(x => x && !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
}
