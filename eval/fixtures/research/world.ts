// A hand-written research world for the pipeline tests (#11-#17, #23): pages, search results and
// model replies for one goal, phase 1 and phase 2. scripts/record-demo.ts also records the
// synthetic cached demo from it. Names and URLs are placeholders, like the mock streams in
// eval/fixtures/*.jsonl; nothing here is a real person or a recorded live run. Used only by tests.
import { readFileSync } from "node:fs";
import { htmlPage, orbitKey, peopleUrl, type ExaResult, type FakeWorld } from "../../../lib/testing/fakeFetch";

export const PROFILE = { name: "Kay Brooks", about: "beauty creator, 40k on YouTube", links: ["https://linktr.ee/kaybeauty"] };
export const GOAL = "get a skincare brand deal";

export const URL = {
  linktree: "https://linktr.ee/kaybeauty",
  stan: "https://stan.store/kaybeauty",
  team: "https://glowrecipe.example/team",
  panels: "https://creatorweek.example/2025/panels",
  speakers: "https://creatorweek.example/2025/speakers",
  podcast: "https://podcast.example/ep12",
  collab: "https://youtube.example/kay-jordan-collab",
  mayaLi: "https://www.linkedin.com/in/example-maya",
  devLi: "https://www.linkedin.com/in/example-dev",
  mayaFund: "https://glowrecipe.example/blog/creator-fund",
  mayaPodcast: "https://podcast.example/ep20",
  devBlog: "https://topicals.example/news/creator-budget",
};

// The taps the e2e test and the recorded demo make (by name): the worked example's three paths.
export const DEMO_TAPS: Record<string, { closeness: 1 | 2 | 3; voiceNote?: string }> = {
  "Jordan Park": { closeness: 3, voiceNote: "We filmed a night routine collab together last summer" },
  "Sam Okafor": { closeness: 2 },
  "Priya Shah": { closeness: 3 },
};

export const SAMPLE_REAL = "Every Sunday I test one new serum on my oily skin and tell you the truth, even when the brand sent it for free.";
export const SAMPLE_FAKE = "I once flew to Paris for a launch party with the whole Dior executive team.";

// Kay's Stan Store (D43), behind her Linktree: a page built in the real storefront's shape with two
// offers and one template card she never filled in.
export const STAN_HTML = readFileSync(new globalThis.URL("../pages/stan-store.html", import.meta.url), "utf8");
export const OFFERS = [
  { title: "Oily Skin Routine Course", kind: "course", price: "$49", url: "https://stan.store/kaybeauty/p/oily-skin-routine-course" },
  { title: "1:1 Routine Call", kind: "coaching", price: "$35", url: "https://stan.store/kaybeauty/p/11-routine-call" },
] as const;
export const AUDIENCE = "people with oily, acne-prone skin who want a simple routine they can keep";
export const OFFER_FAKE = "Glass Skin Masterclass in Seoul";

export const PAGES: Record<string, string> = {
  [URL.stan]: STAN_HTML,
  [URL.linktree]: htmlPage("Kay Brooks | Linktree", [
    "Kay Brooks makes honest skincare reviews for oily and acne-prone skin from a tiny Toronto bathroom.",
    SAMPLE_REAL,
    "Book a one-on-one routine call or grab my free oily-skin starter guide below.",
  ], [
    "https://www.instagram.com/kaybeauty/", "https://www.youtube.com/@kaybeauty", "https://www.tiktok.com/@kaybeauty?lang=en",
    "https://stan.store/kaybeauty", "https://www.instagram.com/p/Cx123/",
  ]),
  [URL.team]: htmlPage("Our team | Glow Recipe", [
    "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023 after six years in beauty retail.",
    "Chris Tan, Social Lead at Glow Recipe, runs the brand's TikTok and creator seeding.",
    "Kay Brooks reviewed our watermelon toner last spring.",
  ], [], "2025-03-01"),
  [URL.panels]: htmlPage("Creator Week 2025 panels", [
    "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park, moderated by the Creator Week team.",
    "The afternoon session covered affiliate links and disclosure rules.",
    "Maya Lee and Jordan Park both spoke at Creator Week 2025 in Toronto.",
  ], [], "2025-06-02"),
  [URL.speakers]: htmlPage("Creator Week 2025 speakers", [
    "Chris Tan and Maya Lee ran the Glow Recipe creator summit workshop together on day two.",
  ], [], "2025-06-02"),
  [URL.podcast]: htmlPage("Glow Talk episode 12", [
    "Dev Rao joined host Sam Okafor on episode 12 of Glow Talk to talk about influencer budgets.",
    "Dev Rao and Kay Brooks filmed a Topicals routine together in March, which Dev called the best-performing video of the quarter.",
  ], [], "2025-04-10"),
  [URL.collab]: htmlPage("Night routine collab", [
    "Kay Brooks and Jordan Park filmed a nighttime skincare routine together for both channels.",
    "Watch the full routine on YouTube at @kaybeauty.",
    "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage.",
  ], [], "2025-08-15"),
  // Hook pages (#16): recent things the targets said or did.
  [URL.mayaFund]: htmlPage("Introducing the creator fund | Glow Recipe", [
    "Maya Lee announced a new creator fund for mid-size skincare creators in January.",
    "The fund pays creators for honest long-term reviews rather than one-off posts, Maya Lee said.",
  ], [], "2026-01-20"),
  [URL.mayaPodcast]: htmlPage("Glow Talk episode 20: Glow Recipe's Maya Lee", [
    "On episode 20, Maya Lee explained that she reads every creator pitch that includes real skin results.",
  ], [], "2026-02-11"),
  [URL.devBlog]: htmlPage("Our creator budget | Topicals", [
    "Dev Rao wrote that the brand will double its creator budget this year, with a focus on acne-prone skin.",
  ], [], "2026-03-02"),
};

const SEARCH: { match: (q: string, domains: string[]) => boolean; results: ExaResult[] }[] = [
  { match: (q, d) => d.includes("linkedin.com") && /glow recipe/i.test(q), results: [
    { url: URL.mayaLi, title: "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn", text: "Maya Lee. Creator Partnerships Manager at Glow Recipe. Greater Toronto Area." },
  ] },
  { match: (q, d) => d.includes("linkedin.com") && /topicals/i.test(q), results: [
    { url: URL.devLi, title: "Dev Rao - Influencer Marketing Lead - Topicals | LinkedIn", text: "Dev Rao. Influencer Marketing Lead at Topicals. New York." },
  ] },
  { match: q => /glow recipe creator partnerships team/i.test(q), results: [{ url: URL.team, title: "Our team | Glow Recipe" }] },
  { match: q => /"Maya Lee"(?: "[^"]+")? interview OR podcast OR panel/i.test(q), results: [{ url: URL.panels, title: "Creator Week 2025 panels", publishedDate: "2025-06-02" }] },
  { match: q => /"Glow Recipe" team OR about/i.test(q), results: [{ url: URL.team, title: "Our team | Glow Recipe" }] },
  { match: q => /creator week 2025 panel speakers/i.test(q), results: [{ url: URL.speakers, title: "Creator Week 2025 speakers" }] },
  { match: q => /"Dev Rao"(?: "[^"]+")? interview OR podcast OR panel/i.test(q), results: [{ url: URL.podcast, title: "Glow Talk episode 12" }] },
  { match: q => /"Kay Brooks" collab/i.test(q), results: [{ url: URL.collab, title: "Night routine collab" }] },
  // Hooks searches (05 § Step 7 → Hooks).
  { match: q => /"Maya Lee"( "Glow Recipe")? interview OR talk OR post/i.test(q), results: [
    { url: URL.mayaFund, title: "Introducing the creator fund | Glow Recipe", publishedDate: "2026-01-20" },
    { url: URL.mayaPodcast, title: "Glow Talk episode 20", publishedDate: "2026-02-11" },
  ] },
  { match: q => /"Glow Recipe" news OR launch/i.test(q), results: [{ url: URL.mayaFund, title: "Introducing the creator fund | Glow Recipe" }] },
  { match: q => /"Dev Rao"( "Topicals")? interview OR talk OR post/i.test(q), results: [{ url: URL.devBlog, title: "Our creator budget | Topicals" }] },
];

const people = (list: object[], places?: object[]) => (places ? { people: list, places } : { people: list });

// Orbit replies by "focal|url". Each list mixes real links with one the page doesn't support.
const ORBIT: Record<string, object> = {
  [`Maya Lee|${URL.panels}`]: people([
    { name: "Jordan Park", handle: "@jordanpark", role: "Beauty creator", org: null, ring: "linked", relation: "collaborated",
      quote: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park" },
    { name: "Lena Ortiz", handle: null, role: null, org: null, ring: "linked", relation: "hosted",
      quote: "Lena Ortiz co-hosted the trust panel with Maya Lee at Creator Week." },
  ], [
    // D39: a place Maya and Jordan (ring 1) share with Kay, and one the page doesn't support.
    { name: "Creator Week 2025", type: "event", quote: "Maya Lee and Jordan Park both spoke at Creator Week 2025 in Toronto." },
    { name: "Milan Beauty Summit", type: "event", quote: "Maya Lee gave the keynote at the Milan Beauty Summit in 2024." },
  ]),
  [`Maya Lee|${URL.team}`]: people([
    { name: "Priya Shah", handle: null, role: "Brand Marketing Lead", org: "Glow Recipe", ring: "org", relation: "other",
      quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023" },
    { name: "Chris Tan", handle: null, role: "Social Lead", org: "Glow Recipe", ring: "org", relation: "other",
      quote: "Chris Tan, Social Lead at Glow Recipe, runs the brand's TikTok and creator seeding." },
  ]),
  [`Maya Lee|${URL.speakers}`]: people([
    { name: "Chris Tan", handle: null, role: "Social Lead", org: "Glow Recipe", ring: "linked", relation: "worked_with",
      quote: "Chris Tan and Maya Lee ran the Glow Recipe creator summit workshop together on day two." },
  ]),
  [`Dev Rao|${URL.podcast}`]: people([
    { name: "Sam Okafor", handle: null, role: "Podcast host", org: null, ring: "linked", relation: "guest_of",
      quote: "Dev Rao joined host Sam Okafor on episode 12 of Glow Talk to talk about influencer budgets." },
    { name: "Kay Brooks", handle: null, role: null, org: null, ring: "linked", relation: "collaborated",
      quote: "Dev Rao and Kay Brooks filmed a Topicals routine together in March" },
  ]),
  [`Kay Brooks|${URL.collab}`]: people([
    { name: "Jordan Park", handle: "@jordanpark", role: null, org: null, ring: "linked", relation: "collaborated",
      quote: "Kay Brooks and Jordan Park filmed a nighttime skincare routine together for both channels." },
  ], [
    // A's side of the shared place (D39), written the way a different page spells it.
    { name: "CreatorWeek 2025", type: "event", quote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage." },
  ]),
};

export const SPEC_REPLY = {
  namedTargets: [],
  roles: ["Creator Partnerships Manager", "Influencer Marketing Lead"],
  orgTypes: ["indie skincare brand"],
  exampleOrgs: ["Glow Recipe", "Topicals", "Bubble Skincare"],
  queries: [
    "Glow Recipe creator partnerships team",
    'site:linkedin.com/in "Creator Partnerships" "Glow Recipe"',
    'site:linkedin.com/in "Influencer Marketing" "Topicals"',
    'site:linkedin.com/in "Influencer Marketing" "Bubble Skincare"',
    "glow recipe creator partnerships team",
    "indie skincare brand creator partnerships interview",
  ],
  mustHave: [],
  why: "Mid-size brands run creator deals in-house",
};

// Phase-2 replies (#15-#17). Every name, org and link they use comes from the prompt.
const HOOKS: Record<string, object[]> = {
  "Maya Lee": [
    { hook: "Launched a creator fund for mid-size skincare creators", quote: "Maya Lee announced a new creator fund for mid-size skincare creators in January.", url: URL.mayaFund, date: "2026-01-20" },
    { hook: "Reads every pitch that shows real skin results", quote: "she reads every creator pitch that includes real skin results", url: URL.mayaPodcast, date: "2026-02-11" },
    { hook: "Spoke at a summit in Milan", quote: "Maya Lee gave the keynote at the Milan beauty summit.", url: URL.mayaPodcast, date: "2026-02-11" },
  ],
  "Dev Rao": [
    { hook: "Doubling the Topicals creator budget this year", quote: "Dev Rao wrote that the brand will double its creator budget this year", url: URL.devBlog, date: "2026-03-02" },
  ],
};

function noteReply(prompt: string) {
  const said = prompt.match(/Transcript: "([\s\S]*?)"\nReturn JSON/)?.[1] ?? "";
  const words = said.split(/\s+/).slice(0, 8).join(" ");
  if (/haven't talked in years/i.test(said)) return { closenessAdjust: 0, sharedContext: "did two collabs", lastContact: "years_ago", willingToAsk: true };
  if (/don't really want to ask/i.test(said)) return { closenessAdjust: 0, sharedContext: words, lastContact: "unknown", willingToAsk: false };
  return { closenessAdjust: 0, sharedContext: words, lastContact: "recent", willingToAsk: true };
}

function whyReply(prompt: string) {
  const paths = JSON.parse(prompt.match(/PATHS: (\[[\s\S]*\])/)![1]) as { pathId: string; kind: string; nodes: { name: string }[]; edges: { relation: string }[] }[];
  return { why: paths.map(p => {
    const [b, d] = [p.nodes[1]?.name, p.nodes.at(-1)?.name];
    const text = p.kind === "known" ? `You already know ${d}, and a public page links you two.`
      : p.kind === "company" ? `${b} works at the same company as ${d}, so an internal intro is easy to ask for.`
      : `${b} and ${d} have ${p.edges.length} public ${p.edges[0]?.relation ?? "link"} record${p.edges.length === 1 ? "" : "s"} together.`;
    return { pathId: p.pathId, text };
  }) };
}

const first = (name: string) => name.trim().split(/\s+/)[0];

// Written to pass the message rubric (lib/messages.lint.ts, D38) on every fixture path, so the
// pipeline tests see one writing call per path; the made-up talking-point link is replaced by the
// hook the point comes from (round four's sourced points), and the eval tests plant one instead.
function messagesReply(prompt: string) {
  const a = first(prompt.match(/^You write warm-introduction messages for (.+?)[,.]/)?.[1] ?? "Me");
  const pathLine = prompt.match(/\nPATH: (.+)\n/)?.[1] ?? "";
  const hops = pathLine.split(" -> ").map(x => first(x.replace(/ \(.*$/, "")));
  const hooksLine = prompt.match(/\nHOOKS ABOUT D: (.+)\n/)?.[1] ?? "none";
  const hookUrl = hooksLine.match(/\((https?:\/\/[^,]+),/)?.[1] ?? null;
  const dHeadline = pathLine.match(/\(([^)]*)\)$/)?.[1] ?? "work";
  const hook = hooksLine === "none" ? dHeadline : hooksLine.replace(/ \(https?:.*$/, "").toLowerCase();
  const bd = prompt.match(/\nHOW B KNOWS D \(evidence\): (.+)\n/)?.[1] ?? "";
  const shared = bd.match(/"([^"]+)"/)?.[1] ?? bd;
  const evidence = prompt.match(/\n(?:HOW B KNOWS D \(evidence\)|A and D have a public connection): \w+: "([^"]+)"/)?.[1] ?? shared;
  const generic = prompt.includes("Write in a clear, friendly, neutral tone");
  const d = hops.at(-1)!;
  const toD = generic
    ? `Hi ${d}, you did this: ${hook}. My name is ${a} and I review skincare for oily skin. Would a 15-minute call next week work to discuss a paid review series? Thanks, ${a}`
    : `${d}, saw this: ${hook}. I test one serum every week on oily skin and tell people the truth. Want to do a 15-minute call next week?`;
  const withD = [
    { point: "Honest long-term reviews for oily skin", url: hookUrl },
    { point: evidence.split(/\s+/).slice(0, 10).join(" "), url: null },
    { point: `Your ${hook.split(/\s+/).slice(0, 8).join(" ")}`, url: "https://made-up.example/not-a-hook" },
  ];
  if (hops.length === 2) return { toD, subjectLine: "Paid review series idea", talkingPoints: { withB: [], withD } };
  const b = hops[1];
  return {
    toB: generic
      ? `Hi ${b}, you were part of this: ${shared}. Would you be willing to introduce me to ${d}? I would like to pitch a paid review series. If it's not a fit, no worries. I wrote a blurb you can forward, and the card link is below. Thanks, ${a}`
      : `${b}, saw this: ${shared}. Could you intro me to ${d}? I want to pitch a paid review series, and I can shout out your channel in return. If it's not a fit, no worries. Blurb to forward and the card link are below.`,
    forwardable: `Wanted to introduce ${a}, who reviews skincare for oily skin. Given this (${hook}), a paid review series could fit. Want me to connect you two by email?`,
    toD,
    subjectLine: "Paid review series idea",
    talkingPoints: { withB: [`The intro to ${d}`, "A shout-out to my YouTube subscribers in return", "A paid review series"], withD },
  };
}

// The style card for Kay's samples (D38); "the brand sent it for free" is in SAMPLE_REAL, the
// last phrase is invented and must be dropped.
const STYLE_CARD = {
  sentenceLength: "medium", formality: "casual", greeting: null, signOff: null, emoji: "none",
  punctuation: "plain, commas, no exclamation marks",
  phrases: ["tell you the truth", "the brand sent it for free", "glow up season"],
};

function fallbackReply(prompt: string) {
  const urls = [...prompt.matchAll(/^- .+ \((https?:\/\/[^,]+), /gm)].map(m => m[1]);
  if (!urls.length) return { steps: [] };
  const at = (i: number) => urls[i % urls.length];
  return { steps: [
    { action: "Leave a thoughtful comment on the creator fund post", where: "the creator fund announcement", url: at(0), why: "Shows you follow their work" },
    { action: "Share a routine that builds on their advice", where: "your channel, linking their post", url: at(1), why: "Builds on what they care about" },
    { action: "Reply with real skin results", where: "the podcast episode thread", url: at(2), why: "They read pitches with results" },
    { action: "Email the whole team", where: "a made-up page", url: "https://made-up.example/team", why: "Not a hook" },
  ] };
}

export function llmReply(prompt: string): unknown {
  if (prompt.startsWith("The user described their relationship with")) return noteReply(prompt);
  if (prompt.startsWith("For each path, write one")) return whyReply(prompt);
  if (prompt.startsWith("From these pages, list up to 3 recent")) {
    const name = prompt.match(/specific things (.+?) \(/)?.[1] ?? "";
    return { hooks: HOOKS[name] ?? [] };
  }
  if (prompt.startsWith("You write warm-introduction messages for")) return messagesReply(prompt);
  if (prompt.startsWith("Describe how")) return STYLE_CARD;
  if (prompt.includes("There is no warm path yet.")) return fallbackReply(prompt);
  if (prompt.startsWith("You summarise who the user is")) {
    return {
      aboutA: "Kay Brooks is a beauty creator with 40k YouTube subscribers who reviews skincare for oily skin.",
      goal: { intent: "Land a paid deal with an indie skincare brand", domain: "creator brand deals", constraints: [] },
      aliases: ["Kay Beauty"], orgs: [], isCreator: true,
      styleSamples: [SAMPLE_REAL, SAMPLE_FAKE],
      locations: ["Toronto"], platforms: ["YouTube"], topics: ["oily skin", "skincare reviews"],
      // D43: one offer code already read (a duplicate) and one the store doesn't have (dropped).
      offers: [{ title: "1:1 Routine Call", kind: "coaching", price: "$35" }, { title: OFFER_FAKE, kind: "event", price: "$299" }],
      audience: AUDIENCE,
    };
  }
  if (prompt.startsWith("About the user:")) return SPEC_REPLY;
  if (prompt.startsWith("From this page, list real people")) {
    if (peopleUrl(prompt) === URL.team) {
      return people([
        { name: "Priya Shah", role: "Brand Marketing Lead", org: "Glow Recipe", quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023" },
        { name: "Kay Brooks", role: "Creator", org: null, quote: "Kay Brooks reviewed our watermelon toner last spring." },
        { name: "Nina Volkova", role: "VP Global Partnerships", org: "Glow Recipe", quote: "Nina Volkova leads global partnerships at Glow Recipe." },
      ]);
    }
    return people([]);
  }
  if (prompt.startsWith("User:") && prompt.includes("Score each person 0-1")) {
    const ids = [...prompt.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
    const fit: Record<string, [number, string]> = {
      maya: [0.94, "Runs creator deals at a brand in your niche"],
      dev: [0.88, "Leads influencer budgets at Topicals"],
      priya: [0.3, "Brand marketing, not creator deals"],
    };
    return { scores: ids.map(id => {
      const [f, reason] = fit[id.split("-")[0]] ?? [0.1, "Unrelated"];
      return { id, fit: f, reason };
    }) };
  }
  if (prompt.startsWith("Re-check targets against their own latest posts")) {
    // D47: nothing in this world's hooks contradicts a target's fit.
    const ids = JSON.parse(prompt.match(/TARGETS: (\[.*\])/)![1]) as { id: string }[];
    return { checks: ids.map(({ id }) => ({ id, stillFits: true, reason: "nothing contradicts the fit", kind: null, hookUrl: null })) };
  }
  if (prompt.startsWith("You find people connected to")) {
    const k = orbitKey(prompt);
    return (k && ORBIT[`${k.focal}|${k.url}`]) ?? people([]);
  }
  if (prompt.startsWith("You are researching people connected to")) {
    // Three leads in the model's order; lead affinity (D39) runs the Toronto one first.
    return prompt.includes("Maya Lee") && prompt.includes("Creator Week")
      ? { queries: [
        { q: '"Glow Recipe" creator summit workshop', lead: "Glow Recipe creator summit workshop" },
        { q: "Creator Week 2025 panel speakers", lead: "Creator Week 2025 panel speaker list" },
        { q: "Creator Week 2025 Toronto panel", lead: "Creator Week 2025 panel" },
      ] }
      : { queries: [] };
  }
  return undefined;
}

export const world: FakeWorld = {
  llm: llmReply,
  search: (q, d) => SEARCH.filter(s => s.match(q, d)).flatMap(s => s.results),
  pages: PAGES,
};
