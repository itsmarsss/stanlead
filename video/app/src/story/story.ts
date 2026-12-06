// The film's story data: StanLead's fictional fixture world (eval/fixtures/demo-phase1.jsonl,
// demo-phase2.jsonl, demo-card.json, research/world.ts on origin/main), with the brand renames
// applied for the video. Every name here is fictional; the film opens with EXAMPLE_LABEL.
// The real numbers (REAL_NUMBERS) are a separate source and only ever appear on their own card.
//
// Re-exported as ./run.ts and ../v2/names.ts so every agent imports the same facts.

export const EXAMPLE_LABEL = "An example. Names are fictional.";

// ─── Renames (fixture text → film text) ──────────────────────────────────────────────────────
const RENAMES: [RegExp, string][] = [
  [/Glow Recipe/g, "Dewline"], [/glowrecipe\.example/g, "dewline.example"], [/glow-recipe/g, "dewline"],
  [/Topicals/g, "Fable Skin"], [/topicals\.example/g, "fableskin.example"],
  [/Bubble Skincare/g, "Lumen Skin"],
  [/Dew Drops/g, "Daily Dew Serum"], [/dew-drops/g, "daily-dew-serum"],
  [/stan\.example\/kaybeauty/g, "stan.store/kaybeauty"],
];
/** Fixture text → film text (brand renames). */
export function brand(text: string): string {
  return RENAMES.reduce((s, [re, to]) => s.replace(re, to), text);
}

// ─── People ─────────────────────────────────────────────────────────────────────────────────
export interface Person { id: string; name: string; headline?: string; org?: string; handle?: string }

export const PEOPLE: Record<string, Person> = {
  you: { id: "you", name: "Kay Brooks", headline: "Beauty creator, 40k on YouTube", handle: "@kaybeauty" },
  "maya-lee": { id: "maya-lee", name: "Maya Lee", headline: "Creator Partnerships Manager", org: "Dewline" },
  "dev-rao": { id: "dev-rao", name: "Dev Rao", headline: "Influencer Marketing Lead", org: "Fable Skin" },
  "lena-ortiz": { id: "lena-ortiz", name: "Lena Ortiz", headline: "Head of Creator Partnerships", org: "Lumen Skin" },
  "jordan-park": { id: "jordan-park", name: "Jordan Park", headline: "Beauty creator", handle: "@jordanpark" },
  "aisha-khan": { id: "aisha-khan", name: "Aisha Khan", headline: "Host, Skin Deep podcast" },
  "nina-cho": { id: "nina-cho", name: "Nina Cho", headline: "Beauty creator" },
  "chris-tan": { id: "chris-tan", name: "Chris Tan", headline: "Social Media Lead", org: "Dewline" },
  "priya-shah": { id: "priya-shah", name: "Priya Shah", headline: "Brand Marketing Lead", org: "Dewline" },
  "tom-reyes": { id: "tom-reyes", name: "Tom Reyes", headline: "Skincare creator" },
  "ben-alvarez": { id: "ben-alvarez", name: "Ben Alvarez", headline: "Retail Partnerships", org: "Dewline" },
  "hana-mori": { id: "hana-mori", name: "Hana Mori", headline: "Community Manager", org: "Dewline" },
  "sam-okafor": { id: "sam-okafor", name: "Sam Okafor", headline: "Host, Shelf Life podcast" },
  "lucas-meyer": { id: "lucas-meyer", name: "Lucas Meyer", headline: "Creator manager, Northwind Talent" },
  "rosa-diaz": { id: "rosa-diaz", name: "Rosa Diaz", headline: "Skincare creator" },
  "kai-wong": { id: "kai-wong", name: "Kai Wong", headline: "Partnerships Coordinator", org: "Fable Skin" },
  "ella-fox": { id: "ella-fox", name: "Ella Fox", headline: "Brand strategist" },
  "mei-lin": { id: "mei-lin", name: "Mei Lin", headline: "Social Lead", org: "Fable Skin" },
  "omar-haddad": { id: "omar-haddad", name: "Omar Haddad", headline: "Podcast host, The Formula" },
  "zoe-park": { id: "zoe-park", name: "Zoe Park", headline: "Skincare creator" },
  "ivy-chen": { id: "ivy-chen", name: "Ivy Chen", headline: "Esthetician and creator" },
  "mark-bell": { id: "mark-bell", name: "Mark Bell", headline: "Co-founder, Lumen Skin" },
  "ruth-ng": { id: "ruth-ng", name: "Ruth Ng", headline: "Creator Programs", org: "Lumen Skin" },
  "felix-grant": { id: "felix-grant", name: "Felix Grant", headline: "Founder, Patchwork Agency" },
  "teo-silva": { id: "teo-silva", name: "Teo Silva", headline: "Creator, Skin Lab" },
  "dana-wu": { id: "dana-wu", name: "Dana Wu", headline: "Partnerships, Brightline Agency" },
};

/** Name to show on screen. Accepts a person id ("maya-lee") or a full name; all are fictional. */
export function displayName(idOrName: string): string {
  return PEOPLE[idOrName]?.name ?? idOrName;
}
/** Kept for the v2/names.ts shim: the fixture names are fictional, so they always show in full. */
export const FULL_NAMES = true;
/** Initials for avatars. */
export function initials(idOrName: string): string {
  const p = displayName(idOrName).trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase();
}

// ─── Creator + goal ─────────────────────────────────────────────────────────────────────────
export const CREATOR = {
  id: "you", name: "Kay Brooks", handle: "@kaybeauty",
  about: "Beauty creator, 40k on YouTube",
  store: "stan.store/kaybeauty",
  booking: "stan.store/kaybeauty/call",
  offers: [
    { title: "Oily Skin Routine Course", kind: "course", price: "$49" },
    { title: "1:1 Routine Call", kind: "coaching", price: "$35" },
  ],
  audience: "people with oily, acne-prone skin who want a simple routine they can keep",
};
export const GOAL = { text: "Get a skincare brand deal", typed: "I want a skincare brand deal", orgType: "indie skincare brand" };

// demo-phase1 step labels (the research feed)
export const STEPS = [
  { id: "profile", label: "Reading about you", done: "Beauty creator, 40k on YouTube" },
  { id: "spec", label: "Working out who can say yes", done: "2 roles, 3 orgs, 4 searches" },
  { id: "targets", label: "Finding who can say yes", done: "3 targets" },
  { id: "orbit", label: "Mapping who's around them", done: "22 people around 3 targets (7 rejected)" },
];

// ─── Targets (target.found ×3), with the stale catch illustrated on one ─────────────────────
export interface Target {
  id: string; name: string; role: string; org: string; fit: number; fitReason: string;
  source: { domain: string; url: string };
  stale?: { kind: "left_org"; source: string; reason: string; highlight: string; domain: string; stamp: string };
}
export const TARGETS: Target[] = [
  { id: "maya-lee", name: "Maya Lee", role: "Creator Partnerships Manager", org: "Dewline", fit: 0.94,
    fitReason: "Runs mid-tier creator deals at a brand in your niche",
    source: { domain: "linkedin.example", url: "linkedin.example/in/example-maya" } },
  { id: "dev-rao", name: "Dev Rao", role: "Influencer Marketing Lead", org: "Fable Skin", fit: 0.88,
    fitReason: "Signs creator partnerships for a skincare brand your audience buys",
    source: { domain: "linkedin.example", url: "linkedin.example/in/example-dev" },
    // The stale catch is a real feature (Target.stale, kind left_org), illustrated generically here.
    stale: { kind: "left_org", source: "Their own post", reason: "Their own post says they moved on in March.",
      highlight: "moved on in March", domain: "linkedin.example", stamp: "Moved on" } },
  { id: "lena-ortiz", name: "Lena Ortiz", role: "Head of Creator Partnerships", org: "Lumen Skin", fit: 0.81,
    fitReason: "Leads a creator programme that takes mid-size creators",
    source: { domain: "lumenskin.example", url: "lumenskin.example/team" } },
];

// ─── The orbit around Maya (person.near), as OrbitChip labels them ───────────────────────────
export const ORBIT = [
  { id: "jordan-park", name: "Jordan Park", label: "collab · creatorweek.example", ring: "linked" as const, suggested: true },
  { id: "aisha-khan", name: "Aisha Khan", label: "hosted Maya", ring: "linked" as const },
  { id: "nina-cho", name: "Nina Cho", label: "collab", ring: "linked" as const },
  { id: "tom-reyes", name: "Tom Reyes", label: "was sponsored by Maya", ring: "linked" as const },
  { id: "chris-tan", name: "Chris Tan", label: "Social Media Lead", ring: "org" as const },
  { id: "priya-shah", name: "Priya Shah", label: "Brand Marketing Lead", ring: "org" as const },
  { id: "ben-alvarez", name: "Ben Alvarez", label: "Retail Partnerships", ring: "org" as const },
  { id: "hana-mori", name: "Hana Mori", label: "Community Manager", ring: "org" as const },
];

// ─── The honesty gate: the fixture's reject ──────────────────────────────────────────────────
export const REJECTED = {
  from: "maya-lee", to: "lena-ortiz", relation: "hosted",
  claimed: "Lena Ortiz co-hosted the trust panel with Maya Lee at Creator Week.",
  domain: "creatorweek.example", path: "/2025/panels", title: "Creator Week 2025 panels",
  page: [
    "Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park, moderated by the Creator Week team.",
    "The afternoon session covered affiliate links and disclosure rules.",
    "Maya Lee and Jordan Park both spoke at Creator Week 2025 in Toronto.",
  ],
  reason: "quote not on the page",
  rule: ["quote on the page", "both names", "the company"],
};

// ─── The path (path.ranked[0] = demo-card path p_jordan_maya) ────────────────────────────────
export const PATH = {
  id: "p_jordan_maya",
  nodes: ["you", "jordan-park", "maya-lee"],
  hops: [
    { from: "you", to: "jordan-park", label: "You know Jordan well", via: "you tapped Know well" },
    {
      from: "jordan-park", to: "maya-lee", relation: "collaborated",
      receipt: { quote: "Panel: Building brand-creator trust, with Maya Lee (Dewline) and Jordan Park",
        domain: "creatorweek.example", url: "creatorweek.example/2025/panels", chip: "creatorweek.example · collab", date: "2025-06-02" },
      second: { quote: "Maya Lee brought Jordan Park on as one of the first creators for the Daily Dew Serum launch campaign",
        domain: "dewline.example", url: "dewline.example/blog/daily-dew-serum-creators", chip: "dewline.example · sponsored", date: "2021-09-14" },
    },
  ],
  sharedPlace: "Creator Week 2025",
  fit: 0.94,
  why: "You know Jordan well, and Jordan has worked with Maya twice: a Creator Week panel and the Daily Dew Serum campaign.",
};

// ─── Messages + talking points (messages.ready, p_jordan_maya, style "mine") ────────────────
export const MESSAGES = {
  style: "mine" as const,
  learnedFrom: "your Stan bio",
  subjectLine: "A routine series for Dewline",
  toB: "Hey Jordan, your Creator Week panel with Maya Lee on brand-creator trust keeps coming up when I pitch brands. Could you introduce me to her? I want to pitch Dewline a routine-led skincare series for my channel, and I've written a short blurb you can forward. If now's a bad time, no worries.",
  /** the span of toB that came from a sourced talking point */
  sourced: "your Creator Week panel with Maya Lee on brand-creator trust",
  forwardable: "Wanted to introduce Kay Brooks: she makes honest, routine-led skincare videos for 40k YouTube subscribers. After the Daily Dew Serum creator launch, she'd like to pitch Dewline a routine series built the same way. Can I send you her email?",
  toD: "Hi Maya, the Daily Dew Serum creator launch you ran is the model I'd follow. I make routine-led skincare videos for 40k YouTube subscribers, and I'd like to pitch Dewline a routine series. Could I send you a one-page brief?",
  talkingPoints: {
    withB: ["Your Creator Week panel with Maya", "The Daily Dew Serum campaign you worked on", "Whether Maya prefers email or DMs"],
    withD: [
      { point: "Her Creator Week 2025 panel on brand-creator trust", domain: "creatorweek.example" },
      { point: "The Daily Dew Serum creator launch she ran", domain: "dewline.example" },
      { point: "What your audience asks about Dewline products", domain: null },
    ],
  },
};

// ─── The Path Card + vouch (demo-card: rung "vouched", level "intro") ───────────────────────
export const PATH_CARD = {
  ladder: ["Found", "Confirmed", "Vouched"] as const,
  vouchLevel: "Intro",
  bookCta: "Book a call with Kay",
  bookUrl: "stan.store/kaybeauty",
  /** scratch TTS voice, clearly labelled on screen */
  vouchLabel: "example voice",
};

// ─── Pages the research reads (glass cards in the graph space) ──────────────────────────────
export const PAGES = [
  { domain: "stan.store", path: "/kaybeauty", title: "Kay Brooks · Stan Store" },
  { domain: "linkedin.example", path: "/in/example-maya", title: "Maya Lee · Creator Partnerships Manager" },
  { domain: "creatorweek.example", path: "/2025/panels", title: "Creator Week 2025 panels" },
  { domain: "creatorweek.example", path: "/2025/speakers", title: "Creator Week 2025 speakers" },
  { domain: "dewline.example", path: "/about", title: "About Dewline" },
  { domain: "dewline.example", path: "/blog/daily-dew-serum-creators", title: "The Daily Dew Serum creators" },
  { domain: "dewline.example", path: "/careers", title: "Careers at Dewline" },
  { domain: "skindeep.example", path: "/ep/118", title: "Skin Deep · episode 118" },
  { domain: "lumenskin.example", path: "/team", title: "Lumen Skin · team" },
  { domain: "fableskin.example", path: "/team", title: "Fable Skin · team" },
  { domain: "shelflife.example", path: "/episodes/42", title: "Shelf Life · episode 42" },
];

// Fixture run stats at research.done (the example world, not the real numbers)
export const EXAMPLE_STATS = { pagesRead: 41, edgesVerified: 18, edgesRejected: 7, people: 22 };

// ─── REAL numbers: a separate source, only on their own card ────────────────────────────────
export const REAL_NUMBERS = {
  source: "live" as const,
  runs: 4, pages: 215, kept: 9, proposed: 38, thrownOut: 29,
  line: "Across 4 live runs: 215 pages read · 29 of 38 proposed links thrown out.",
  footnote: "4 cold live runs, Dec 6 2026",
};

// ─── Credits ────────────────────────────────────────────────────────────────────────────────
export const PRODUCT = {
  name: "StanLead",
  tagline: "Reach anyone through people you already know",
  builtFor: "Built for creators on Stan",
  team: "Kenny · Timothy",
  repo: "github.com/itsmarsss/hackaistan3.0",
  music: "Music: “Born Of The Sky” by Scott Buckley (CC BY 4.0)",
};
