// A hand-written research world for the phase-1 tests (#11-#14): pages, search results and
// model replies for one goal. Names and URLs are placeholders, like the mock streams in
// eval/fixtures/*.jsonl; nothing here is a real person or a recorded live run. Used only by tests.
import { htmlPage, orbitKey, peopleUrl, type ExaResult, type FakeWorld } from "../../../lib/testing/fakeNet";

export const PROFILE = { name: "Kay Brooks", about: "beauty creator, 40k on YouTube", links: ["https://linktr.ee/kaybeauty"] };
export const GOAL = "get a skincare brand deal";

export const URL = {
  linktree: "https://linktr.ee/kaybeauty",
  team: "https://glowrecipe.example/team",
  panels: "https://creatorweek.example/2025/panels",
  speakers: "https://creatorweek.example/2025/speakers",
  podcast: "https://podcast.example/ep12",
  collab: "https://youtube.example/kay-jordan-collab",
  mayaLi: "https://www.linkedin.com/in/example-maya",
  devLi: "https://www.linkedin.com/in/example-dev",
};

export const SAMPLE_REAL = "Every Sunday I test one new serum on my oily skin and tell you the truth, even when the brand sent it for free.";
export const SAMPLE_FAKE = "I once flew to Paris for a launch party with the whole Dior executive team.";

export const PAGES: Record<string, string> = {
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
  ], [], "2025-08-15"),
};

const SEARCH: { match: (q: string, domains: string[]) => boolean; results: ExaResult[] }[] = [
  { match: (q, d) => d.includes("linkedin.com") && /glow recipe/i.test(q), results: [
    { url: URL.mayaLi, title: "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn", text: "Maya Lee. Creator Partnerships Manager at Glow Recipe. Greater Toronto Area." },
  ] },
  { match: (q, d) => d.includes("linkedin.com") && /topicals/i.test(q), results: [
    { url: URL.devLi, title: "Dev Rao - Influencer Marketing Lead - Topicals | LinkedIn", text: "Dev Rao. Influencer Marketing Lead at Topicals. New York." },
  ] },
  { match: q => /glow recipe creator partnerships team/i.test(q), results: [{ url: URL.team, title: "Our team | Glow Recipe" }] },
  { match: q => /"Maya Lee" podcast OR interview OR panel/i.test(q), results: [{ url: URL.panels, title: "Creator Week 2025 panels", publishedDate: "2025-06-02" }] },
  { match: q => /"Glow Recipe" team OR about/i.test(q), results: [{ url: URL.team, title: "Our team | Glow Recipe" }] },
  { match: q => /creator week 2025 panel speakers/i.test(q), results: [{ url: URL.speakers, title: "Creator Week 2025 speakers" }] },
  { match: q => /"Dev Rao" podcast OR interview OR panel/i.test(q), results: [{ url: URL.podcast, title: "Glow Talk episode 12" }] },
  { match: q => /"Kay Brooks" collab/i.test(q), results: [{ url: URL.collab, title: "Night routine collab" }] },
];

const people = (list: object[]) => ({ people: list });

// Orbit replies by "focal|url". Each list mixes real links with one the page doesn't support.
const ORBIT: Record<string, object> = {
  [`Maya Lee|${URL.panels}`]: people([
    { name: "Jordan Park", handle: "@jordanpark", role: "Beauty creator", org: null, ring: "linked", relation: "collaborated",
      quote: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park" },
    { name: "Lena Ortiz", handle: null, role: null, org: null, ring: "linked", relation: "hosted",
      quote: "Lena Ortiz co-hosted the trust panel with Maya Lee at Creator Week." },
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

export function llmReply(prompt: string): unknown {
  if (prompt.startsWith("You summarise who the user is")) {
    return {
      aboutA: "Kay Brooks is a beauty creator with 40k YouTube subscribers who reviews skincare for oily skin.",
      goal: { intent: "Land a paid deal with an indie skincare brand", domain: "creator brand deals", constraints: [] },
      aliases: ["Kay Beauty"], orgs: [], isCreator: true,
      styleSamples: [SAMPLE_REAL, SAMPLE_FAKE],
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
  if (prompt.startsWith("You find people connected to")) {
    const k = orbitKey(prompt);
    return (k && ORBIT[`${k.focal}|${k.url}`]) ?? people([]);
  }
  if (prompt.startsWith("You are researching people connected to")) {
    return prompt.includes("Maya Lee") && prompt.includes("Creator Week")
      ? { queries: [{ q: "Creator Week 2025 panel speakers", lead: "Creator Week 2025 panel speaker list" }] }
      : { queries: [] };
  }
  return undefined;
}

export const world: FakeWorld = {
  llm: llmReply,
  search: (q, d) => SEARCH.filter(s => s.match(q, d)).flatMap(s => s.results),
  pages: PAGES,
};
