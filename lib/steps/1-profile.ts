// Step 1 · Profile and link-in-bio pivot (dev/docs/05-pipeline.md § Step 1, #11).
// Reads A's links (and the socials behind a link-in-bio page), takes handles and the booking
// link from URLs in code, asks the fast model who A is, and keeps only style samples that are
// really on A's pages. Writes snap.normalized first from the user's own words, so a timeout
// or a failed fetch still leaves a usable profile.
import { fetchPage } from "../fetchPage";
import { handlesFromUrls, isLinkInBio, pickBookingUrl } from "../handles";
import { llm } from "../llm";
import { indexFor } from "../people";
import { profilePrompt } from "../prompts/profile";
import { domainOf } from "../search";
import type { Page, RunSnapshot } from "../types";
import { verifyQuote } from "../verify";
import type { Step, StepCtx } from "./types";

const MAX_LINKS = 3;
const MAX_STYLE_SAMPLES = 5;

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
  // Only A's own links and the links on A's link-in-bio pages count as A's.
  const own = [...links, ...pages.filter(p => isLinkInBio(p.requested)).flatMap(p => p.page.links)];
  const platforms = platformsFromUrls(own);
  const base = { ...snap.normalized!, handles: handlesFromUrls(own), bookingUrl: pickBookingUrl(own), ...(platforms.length ? { platforms } : {}) };
  writeNormalized(ctx, base);

  const readable = pages.filter(p => p.page.text.trim().length > 0);
  if (!readable.length || ctx.signal.aborted) return;
  const out = await llm({
    tier: "fast", tag: "profile", signal: ctx.signal, schema: profilePrompt.schema,
    prompt: profilePrompt.build({
      name: snap.profile.name, about: snap.profile.about, goal: snap.goal,
      pages: readable.map(p => ({ url: p.page.url, text: p.page.text })),
    }),
  }, ctx.run);
  if (!out) return;

  const texts = readable.map(p => p.page.text);
  const styleSamples = out.styleSamples
    .filter(s => texts.some(t => verifyQuote(s, t).ok))
    .slice(0, MAX_STYLE_SAMPLES);
  writeNormalized(ctx, {
    ...base,
    aboutA: out.aboutA.trim() || base.aboutA,
    goal: {
      intent: out.goal.intent.trim() || base.goal.intent,
      domain: out.goal.domain.trim(),
      constraints: out.goal.constraints.filter(Boolean),
    },
    aliases: unique(out.aliases.filter(a => a.trim() && a.trim().toLowerCase() !== snap.profile.name.trim().toLowerCase())),
    orgs: unique(out.orgs.filter(Boolean)),
    isCreator: out.isCreator,
    styleSamples,
    ...world(out, platforms),
  });
}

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
  const focal = [ctx.snap.profile.name];
  const got = await Promise.all(links.map(async url => {
    ctx.progress(`Reading ${domainOf(url) || url}`, url);
    const page = await fetchPage(url, undefined, { signal: ctx.signal, focal, h: ctx.run }).catch(() => null);
    if (page) ctx.bumpStats({ pagesRead: 1 });
    return page ? { requested: url, page } : null;
  }));
  return got.filter((x): x is Read => !!x);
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
