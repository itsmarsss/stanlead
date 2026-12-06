import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, llmReply, world } from "../../eval/fixtures/research/world";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { acceptEdge, pageAuthorMatch } from "../verify";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";
import { buildGraph, exactCounts, findPaths, makePath } from "../graph";
import { RELATION_WEIGHT, ratePath } from "../score";
import { DOWNGRADE_FACTOR, directedEdge, displayQuoteFor, focalOf, groundRelation, hostOf, notAName, orient, ownVoice, rosterNotLink, teammateOnOwnPage, trimCut } from "./extract";
import type { Person } from "../types";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

async function research(w: FakeWorld) {
  const net = fakeNet(w);
  const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit" });
  for (const s of [profile, spec, targets]) await s.run(ctx);
  await orbit.run(ctx);
  return { net, ctx, events };
}

const linked = (name: string, quote: string, relation = "collaborated") => ({ name, handle: null, role: null, org: null, ring: "linked", relation, quote });
const MAYA = { name: "Maya Lee", aliases: [], handles: [] };

describe("rosterNotLink", () => {
  const blog = { url: "https://glowrecipe.example/blog/launch", title: "Our launch" };
  it("a 'Name, Role' line that never names the focal person is a listing, not a link", () => {
    expect(rosterNotLink("Vishu Mahajan, Head of Design", "Vishu Mahajan", MAYA, blog)).toBe(true);
    expect(rosterNotLink("Dr. Marinella Gebbia | Research Associate", "Marinella Gebbia", MAYA, blog)).toBe(true);
  });
  it("any quote on a team page that never names the focal person is a listing", () => {
    expect(rosterNotLink("Shanice Talan builds our client sites in Webflow and React.", "Shanice Talan", MAYA, { url: "https://tillerdigital.com/company", title: "Company" })).toBe(true);
  });
  it("leaves stated relationships, and anything that names the focal person, alone", () => {
    expect(rosterNotLink("Vishu Mahajan, Head of Design, worked with Maya Lee on the relaunch", "Vishu Mahajan", MAYA, { url: "https://x.example/team", title: "Team" })).toBe(false);
    expect(rosterNotLink("Along with patient partner Pauline McIntyre, Dr. Lee will chair a panel on cancer research.", "Pauline McIntyre", MAYA, blog)).toBe(false);
    expect(rosterNotLink("Jordan Park joined the Glow Talk podcast this week to talk about creator budgets.", "Jordan Park", MAYA, blog)).toBe(false);
  });
});

describe("team pages (live, Tiller's /company)", () => {
  const company = "https://glowrecipe.example/company";
  const w: FakeWorld = {
    ...world,
    search: (q, d) => (/"Glow Recipe" team OR about/i.test(q) ? [{ url: company, title: "Company | Glow Recipe" }] : world.search!(q, d)),
    pages: { ...PAGES, [company]: htmlPage("Company | Glow Recipe", [
      "Glow Recipe is a skincare brand founded in 2014. Meet the people behind Glow Recipe.",
      "Maya Lee, Creator Partnerships Manager",
      "Vishu Mahajan, Head of Design",
      "Shanice Talan, Developer",
    ]) },
    llm: p => {
      const k = orbitKey(p);
      if (k?.url === company) return { people: [linked("Vishu Mahajan", "Vishu Mahajan, Head of Design", "worked_with"), linked("Shanice Talan", "Shanice Talan, Developer", "worked_with")] };
      return llmReply(p);
    },
  };

  it("roster lines become org-ring entries, not edges to the target", async () => {
    const { ctx } = await research(w);
    const maya = ctx.snap.targets.find(t => t.person.name === "Maya Lee")!.person.id;
    const byName = (n: string) => Object.values(ctx.snap.people).find(p => p.name === n);
    for (const n of ["Vishu Mahajan", "Shanice Talan"]) {
      const p = byName(n)!;
      expect(p.orgEvidence).toEqual({ url: company, quote: `${n}, ${n === "Vishu Mahajan" ? "Head of Design" : "Developer"}` });
      expect(ctx.snap.near[maya]).toContainEqual({ personId: p.id, ring: "org" });
      expect(ctx.snap.edges.some(e => e.evidenceUrl === company && (e.to === p.id || e.from === p.id))).toBe(false);
    }
  });

  it("the same lines would have passed acceptEdge: the routing is a tightening, not a loosening", () => {
    const text = "Maya Lee, Creator Partnerships Manager\nVishu Mahajan, Head of Design";
    expect(acceptEdge("Vishu Mahajan, Head of Design", MAYA, { name: "Vishu Mahajan", aliases: [] }, text).ok).toBe(true);
  });
});

// Live round 6 (run A): "Marketing Manager at Province Apothecary" came back as a name on Claire
// Davidson's LinkedIn result and became a second person; "Rudrakshi Sheoran (rudy)" kept the
// nickname in the name and the id.
describe("names, not titles (live round 6)", () => {
  it("notAName: titles, sentences and unshaped names are never people; handles still pass", () => {
    for (const n of ["Marketing Manager at Province Apothecary", "Head of Growth @ Tiller Digital", "Founder of Generation Nomad",
      "the team behind our new spring launch campaign", "123 Main"]) expect(notAName(n)).toBe(true);
    for (const n of ["Claire Davidson", "Rudrakshi Sheoran (rudy)", "Eliana Petralito, Chn, Rhnp", "marcello gortana", 'Ale "Gengis" Penno', "Deena DelZotto"]) expect(notAName(n)).toBe(false);
    expect(notAName("riya.makes", "@riya.makes")).toBe(false);
    expect(notAName("Marketing Manager at Province Apothecary", "@claire")).toBe(true);
  });

  const company = "https://glowrecipe.example/company";
  const lines = ["Glow Recipe is a skincare brand founded in 2014. Meet the people behind Glow Recipe.",
    "Maya Lee, Creator Partnerships Manager", "Marketing Manager at Glow Recipe", "Rudrakshi Sheoran (rudy), Developer"];
  const org = (name: string, quote: string) => ({ name, handle: null, role: null, org: null, ring: "org", relation: "other", quote });
  const w: FakeWorld = {
    ...world,
    search: (q, d) => (/"Glow Recipe" team OR about/i.test(q) ? [{ url: company, title: "Company | Glow Recipe" }] : world.search!(q, d)),
    pages: { ...PAGES, [company]: htmlPage("Company | Glow Recipe", lines) },
    llm: p => {
      const k = orbitKey(p);
      if (k?.url === company) return { people: [org("Marketing Manager at Glow Recipe", "Marketing Manager at Glow Recipe"), org("Rudrakshi Sheoran (rudy)", "Rudrakshi Sheoran (rudy), Developer")] };
      return llmReply(p);
    },
  };

  it("drops the title with a debug note, cleans the nickname, and counts only real people", async () => {
    const { ctx, events } = await research(w);
    const names = Object.values(ctx.snap.people).map(p => p.name);
    expect(names.some(n => /manager at/i.test(n))).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: "debug", detail: expect.objectContaining({ tag: "skip:not-a-name", note: "Marketing Manager at Glow Recipe" }) }));
    const rudy = Object.values(ctx.snap.people).find(p => p.name === "Rudrakshi Sheoran")!;
    expect(rudy).toMatchObject({ id: "rudrakshi-sheoran", aliases: ["Rudy"] });
    expect(ctx.snap.near["maya-lee"]).toContainEqual({ personId: "rudrakshi-sheoran", ring: "org" });
    // jordan-park, chris-tan, sam-okafor from the fixture world, plus Rudrakshi; never the title.
    expect(exactCounts(ctx.snap).people).toBe(4);
  });
});

// Live, Dec 6: "It is an honour and pleasure welcome my good friend Ruwan Fernando ... on the
// podcast this week" on linkedin.com/in/marnone was rejected as name_missing (D42).
describe("first-person quotes on the target's own page (D42)", () => {
  const own = "https://www.linkedin.com/in/mayalee-glow";
  const blog = "https://beautynews.example/glow-talk-recap";
  const QUOTE = "It was a pleasure to welcome my good friend Sam Ortiz on Glow Talk this week";
  const snippet = `Creator Partnerships at Glow Recipe. ${QUOTE} to talk about creator budgets and seeding.`;
  const ownWorld = (url: string, title: string): FakeWorld => ({
    ...world,
    search: (q, d) => (q === '"Maya Lee" "Glow Recipe"' ? [{ url, title, text: snippet }] : world.search!(q, d)),
    pages: { ...PAGES, [blog]: htmlPage("Glow Talk recap: Glow Recipe's creator budgets", [snippet]) },
    llm: p => (orbitKey(p)?.url === url ? { people: [linked("Sam Ortiz", QUOTE, "hosted")] } : llmReply(p)),
  });

  it("accepts the guest from the target's own LinkedIn result and records authorMatch", async () => {
    const { ctx, net } = await research(ownWorld(own, "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn"));
    expect(net.pages).not.toContain(own);   // rule 6: title and snippet only
    const edge = ctx.snap.edges.find(e => e.evidenceUrl === own);
    expect(edge).toMatchObject({ authorMatch: "byline", evidenceQuote: QUOTE, evidenceVia: "snippet" });
    expect(ctx.snap.people[edge!.to].name).toBe("Sam Ortiz");
  });

  it("rejects the same quote on a third-party page as name_missing", async () => {
    const { ctx } = await research(ownWorld(blog, "Glow Talk recap: Glow Recipe's creator budgets"));
    expect(ctx.snap.edges.some(e => e.evidenceUrl === blog)).toBe(false);
    expect(ctx.snap.rejected).toContainEqual(expect.objectContaining({ url: blog, to: "Sam Ortiz", reason: "name_missing" }));
  });

  it("rejects it on someone else's LinkedIn profile", async () => {
    const other = "https://www.linkedin.com/in/samortiz";
    const { ctx } = await research(ownWorld(other, "Sam Ortiz - Host - Glow Talk | LinkedIn"));
    expect(ctx.snap.edges.some(e => e.evidenceUrl === other)).toBe(false);
    expect(pageAuthorMatch({ url: other, title: "Sam Ortiz - Host - Glow Talk | LinkedIn", text: snippet }, { ...MAYA, urls: [] })).toBeNull();
  });
});

// Live, Dec 6 (live3): "I just sat down with Alessandro Penno on The Party is Full Podcast …" on
// Zachary Letter's own LinkedIn post was name_missing: the page's author was the *other* person,
// and D42 only stood in for the focal one. Now either end may be the author (D42 follow-up).
describe("first-person quotes on the other person's own page (D42 follow-up)", () => {
  const post = "https://www.linkedin.com/posts/sam-ortiz-4b2a1c9_creator-budgets-activity-7425295425865269250-zke5";
  const QUOTE = "I was so happy to be a guest of Maya Lee on Glow Talk this week, talking creator budgets";
  const snippet = `Glow Recipe creator budgets. ${QUOTE} and long-term seeding.`;
  const otherWorld = (url: string, title: string): FakeWorld => ({
    ...world,
    search: (q, d) => (q === '"Maya Lee" "Glow Recipe"' ? [{ url, title, text: snippet }] : world.search!(q, d)),
    pages: { ...PAGES, [url]: htmlPage(title, [snippet]) },
    llm: p => (orbitKey(p)?.url === url ? { people: [linked("Sam Ortiz", QUOTE, "guest_of")] } : llmReply(p)),
  });

  it("accepts it when the post's slug is spelled from the author's full name, stored from the author", async () => {
    const { ctx } = await research(otherWorld(post, "Creator budgets on Glow Talk | LinkedIn"));
    const edge = ctx.snap.edges.find(e => e.evidenceUrl === post);
    expect(edge).toMatchObject({ authorMatch: "handle", evidenceQuote: QUOTE });
    // Direction follows the relation (guest_of is stored as hosted), so the author may be either end.
    const names = [ctx.snap.people[edge!.from].name, ctx.snap.people[edge!.to].name].sort();
    expect(names).toEqual(["Maya Lee", "Sam Ortiz"]);
    // The eval's re-check (author re-derived from whichever end owns the page) reproduces it.
    const sam = Object.values(ctx.snap.people).find(p => p.name === "Sam Ortiz")!;
    const author = pageAuthorMatch({ url: post, title: "", text: snippet }, { ...sam });
    expect(author).toBe("handle");
    expect(acceptEdge(QUOTE, { name: sam.name, aliases: sam.aliases }, { name: "Maya Lee", aliases: [] }, snippet, author).ok).toBe(true);
  });

  for (const url of ["https://beautynews.example/glow-talk-recap", "https://www.linkedin.com/posts/jane-doe-77aa21_creator-budgets-activity-1"]) {
    it(`rejects the same quote on a page Sam didn't write (${new URL(url).hostname})`, async () => {
      const { ctx } = await research(otherWorld(url, "Creator budgets on Glow Talk"));
      expect(ctx.snap.edges.some(e => e.evidenceUrl === url)).toBe(false);
      expect(ctx.snap.rejected).toContainEqual(expect.objectContaining({ url, to: "Sam Ortiz", reason: "name_missing" }));
    });
  }
});

// Live, Dec 6 (run r_dbbaeb5f713f): Nicolas Grasset was in Paul Nuschke's org ring from Paul's own
// LinkedIn post ("Work with Nicolas Grasset on our analytics product and how we enable
// developers …"), so You → Nicolas → Paul scored as a same-company path at a very large org
// (0.12). The target's own voice naming a colleague is a direct link (D42 follow-up 2).
const org = (name: string, quote: string) => ({ name, handle: null, role: null, org: "Glow Recipe", ring: "org", relation: "other", quote });

describe("the target's own post naming a teammate (D42 follow-up 2)", () => {
  const post = "https://www.linkedin.com/posts/maya-lee-4b2a1c9_hiring-activity-7387914975073431552-kFMd";
  const team = "https://glowrecipe.example/our-team";
  const blog = "https://beautynews.example/glow-recipe-hiring";
  const OWN = "Work with Nicolas Grasset on our analytics product and how we enable creators to leverage it for great launches.";
  const ROSTER = "Nicolas Grasset, Analytics Lead";
  const ownWorld = (url: string, title: string, lines: string[], quote: string): FakeWorld => ({
    ...world,
    search: (q, d) => (q === '"Maya Lee" "Glow Recipe"' ? [{ url, title, text: lines.join("\n") }] : world.search!(q, d)),
    pages: { ...PAGES, [url]: htmlPage(title, lines) },
    llm: p => (orbitKey(p)?.url === url ? { people: [org("Nicolas Grasset", quote)] } : llmReply(p)),
  });
  const hiring = ["We're hiring PMs across the Glow Recipe creator team, so I'm turning to my network first.", OWN];
  const ids = (ctx: Awaited<ReturnType<typeof research>>["ctx"]) => ({
    maya: ctx.snap.targets.find(t => t.person.name === "Maya Lee")!.person.id,
    nico: Object.values(ctx.snap.people).find(p => p.name === "Nicolas Grasset")?.id,
  });

  it("stores worked_with with authorMatch, keeps the org evidence, and puts them in the linked ring", async () => {
    const { ctx } = await research(ownWorld(post, "We're hiring | Maya Lee", hiring, OWN));
    const { maya, nico } = ids(ctx);
    const edge = ctx.snap.edges.find(e => e.evidenceUrl === post)!;
    expect(edge).toMatchObject({ from: maya, to: nico, relation: "worked_with", authorMatch: "byline", evidenceQuote: OWN });
    expect(ctx.snap.people[nico!].orgEvidence).toEqual({ url: post, quote: OWN });
    expect(ctx.snap.near[maya].filter(n => n.personId === nico)).toEqual([{ personId: nico, ring: "linked" }]);
  });

  it("the direct path outranks the same-org path for the same pair", async () => {
    const { ctx } = await research(ownWorld(post, "We're hiring | Maya Lee", hiring, OWN));
    const { maya, nico } = ids(ctx);
    const knows = { [nico!]: { personId: nico!, closeness: 2 as const, at: 0 } };
    const g = buildGraph(ctx.snap.people, ctx.snap.edges);
    const rate = (p: ReturnType<typeof makePath>) => ratePath(p, { fit: .6, people: ctx.snap.people, knows });
    const [path] = findPaths(g, "a", [maya], knows).filter(p => p.nodes[1] === nico).map(rate);
    const company = rate(makePath(g, "company", ["a", nico!, maya]));
    expect(path.kind).toBe("direct");
    expect(path.score).toBeGreaterThan(company.score);
    expect(path.linkStrengths[1]).toBe(.8);
  });

  const stays: [string, string, string, string[], string][] = [
    ["a team page roster line", team, "Our team | Glow Recipe", ["Meet the Glow Recipe team.", "Maya Lee, Creator Partnerships Manager", ROSTER], ROSTER],
    ["the same first-person line on a page Maya didn't write", blog, "Glow Recipe is hiring", hiring, OWN],
    ["a reshare of someone else's post", post, "We're hiring | Maya Lee", [...hiring, "Reshared from Jane Roe:"], OWN],
  ];
  for (const [label, url, title, lines, quote] of stays) {
    it(`${label} stays org-ring only`, async () => {
      const { ctx } = await research(ownWorld(url, title, lines, quote));
      const { maya, nico } = ids(ctx);
      expect(ctx.snap.edges.some(e => e.evidenceUrl === url && [e.from, e.to].includes(nico!))).toBe(false);
      expect(ctx.snap.near[maya]).toContainEqual({ personId: nico, ring: "org" });
    });
  }
});

describe("teammateOnOwnPage on the real post (run r_dbbaeb5f713f)", () => {
  const POST = {"url": "https://www.linkedin.com/posts/paul-nuschke-11a6a34_product-careers-internships-and-jobs-activity-7387914975073431552-kFMd", "title": "Come join the wider team that I’m part of …I am excited to share that I'm now leading the Shopify Foundations team, building the next generation of our developer platform, Shopify App … | Paul Nuschke", "text": "# Come join the wider team that I’m part of …I am excited to share that I'm now leading the Shopify Foundations team, building the next generation of our developer platform, Shopify App … | Paul Nuschke · LinkedIn · 2025-10-25\n\n...\n\n---\n\nCome join the wider team that I’m part of …I am excited to share that I'm now leading the Shopify Foundations team, building the next generation of our developer platform, Shopify App Store, admin experiences across web + mobile, and merchant essentials like Flow and Analytics! If you're a product manager who wants to do your best work and really hone your product craft in a place that's laser-focused on the singular mission of making commerce better for everyone —we should talk!\n\nWe're hiring several PMs across the team, so naturally I'm turning to my network first. Know someone who'd crush it here? Send them my way!\n\n𝗗𝗲𝘃𝗲𝗹𝗼𝗽𝗲𝗿 𝗣𝗹𝗮𝘁𝗳𝗼𝗿𝗺 & 𝗜𝗻𝗳𝗿𝗮𝘀𝘁𝗿𝘂𝗰𝘁𝘂𝗿𝗲\nPartner with Darius Gai on APIs, data, and eventing system -- the building blocks that power Shopify's developer platform\n\n𝗔𝗻𝗮𝗹𝘆𝘁𝗶𝗰𝘀\nWork with Nicolas Grasset on our analytics product and how we enable developers to leverage it for great merchant experiences.\n\n𝗔𝗱𝗺𝗶𝗻 & 𝗔𝗽𝗽 𝗦𝘁𝗼𝗿𝗲\n- Join Jonathan Zazove's team working on merchant-facing features in the Shopify admin\n- Build the future of the Shopify App Store experience to help merchants find apps and solutions for commerce challenges (also with Jonathan's team)\n\nIf you are looking for a product role or know someone great drop me a note or apply online at: https://lnkd.in/eDci4jxp\n\n**Reshared from Eytan Seidman:**"};
  const paul: Person = { id: "paul-nuschke", name: "Paul Nuschke", aliases: [], handles: [], urls: ["https://unofficialshopifypodcast.com/episodes/shopify-flow-pmflpn67"], headline: "Senior Product Lead", org: "Shopify" };
  const NICO = { name: "Nicolas Grasset", aliases: [] };
  const QUOTE = "Work with Nicolas Grasset on our analytics product and how we enable developers to leverage it for great merchant experiences.";

  it("the quote itself passes D42 on Paul's byline (\"we\", Nicolas named in it)", () => {
    const own = { ...POST, text: POST.text.replace(/\*\*Reshared from[^\n]*/, "") };
    expect(pageAuthorMatch(own, { ...paul })).toBe("byline");
    expect(teammateOnOwnPage(QUOTE, focalOf(paul), NICO, own)).toBe("byline");
  });

  it("but the page is a reshare of Eytan Seidman's post, so its voice isn't Paul's: no edge", () => {
    expect(ownVoice(POST)).toBe(false);
    expect(teammateOnOwnPage(QUOTE, focalOf(paul), NICO, POST)).toBeNull();
  });

  it("the other names on the post stay org-only: no first person, or no name in the quote", () => {
    const own = { ...POST, text: POST.text.replace(/\*\*Reshared from[^\n]*/, "") };
    expect(teammateOnOwnPage("Partner with Darius Gai on APIs, data, and eventing system -- the building blocks that power Shopify's developer platform", focalOf(paul), { name: "Darius Gai", aliases: [] }, own)).toBeNull();
    expect(teammateOnOwnPage("Join Jonathan Zazove's team working on merchant-facing features in the Shopify admin", focalOf(paul), { name: "Jonathan Zazove", aliases: [] }, own)).toBeNull();
  });
});

// Live round 4 (Dec 6): 6 of 8 distinct hosted edges were stored backwards (D43 follow-up 2).
// [quote, stored from, stored to, who really hosts]
const R = (name: string, aliases: string[] = []) => ({ name, aliases });
const HOSTED: [string, string, string, "a" | "b"][] = [
  ["Ale with Glen Schofield, creator of Dead Space.", "Glen Schofield", "Ale Gengis Penno", "b"],
  ["In this episode, I spent some time with fellow Sicilian (FINALLY!) and solo dev Davide Pinto.", "Davide Pinto", "Anthony L. Wolf", "b"],
  ["Tune in to this episode of Seven Figure Builder where Juli Baranik sits down with web design wizard Rhami Aboud.", "Rhami Aboud", "Juli Baranik", "b"],
  ["Hey there, welcome back to another episode of Mastering eCommerce Marketing with your host, Eitan Koter.", "Oyéta Kokoroko", "Eitan Koter", "b"],
  ["In this episode, Rose Hamilton, Founder of Compass Rose Ventures, dives deep into the inspiring journey of Oyéta Kokoroko, the founder of OKOKO Cosmétiques, who transformed her personal struggles with acne into a flourishing natural skincare brand.", "Oyéta Kokoroko", "Rose Hamilton", "b"],
  ["I'm your host Christian Cote joining us on the podcast today.", "Dr. Michael Hoffman", "Christian Cote", "b"],
  // The two the run stored the right way round.
  ["For a rather iconic episode, I invited over Evan Greenwood, founder and creative director of Devolver Digital-published studio Free Lives, to discuss the role of playfulness in dismantling masculinity tropes.", "Anthony L. Wolf", "Evan Greenwood", "a"],
  ["For this very special occasion, we meet Nina Freeman, creator of Cibele, Last Call and how do you Do It?, to learn more about her as a game developer and what drives her forward.", "Anthony L. Wolf", "Nina Freeman", "a"],
];

describe("hostOf (live round 4 hosted quotes)", () => {
  for (const [quote, from, to, host] of HOSTED) {
    it(`${host === "a" ? from : to} hosts: "${quote.slice(0, 48)}…"`, () => {
      expect(hostOf(quote, R(from), R(to))).toBe(host);
      expect(hostOf(quote, R(to), R(from))).toBe(host === "a" ? "b" : "a");
      const e = directedEdge(quote, { from: "x", to: "y", relation: "guest_of" }, R(from), R(to));
      expect(e).toEqual(host === "a" ? { from: "x", to: "y", relation: "hosted" } : { from: "y", to: "x", relation: "hosted" });
    });
  }

  it("reads the other label forms: hosted by, on X's show, X's guest, X welcomes Y, having me on", () => {
    const [maya, omar] = [R("Maya Lee"), R("Omar Haddad")];
    expect(hostOf("Maya Lee was a guest on the Glow Recipe Talks show hosted by Omar Haddad this spring", maya, omar)).toBe("b");
    expect(hostOf("Maya Lee talked creator budgets on Omar Haddad's podcast last week.", maya, omar)).toBe("b");
    expect(hostOf("This week Omar Haddad's guest is Maya Lee, talking creator budgets.", maya, omar)).toBe("b");
    expect(hostOf("Omar Haddad welcomes Maya Lee to talk about creator budgets.", maya, omar)).toBe("b");
    expect(hostOf("Thank you to Omar Haddad for having me on Glow Talk this week!", maya, omar)).toBe("b");
    expect(hostOf("It was a pleasure to welcome my good friend Sam Ortiz on Glow Talk this week", maya, R("Sam Ortiz"))).toBe("a");
  });

  it("says unknown when the quote doesn't say who hosts", () => {
    expect(hostOf("Maya Lee and Omar Haddad spoke on the same panel at Glow Summit 2025.", R("Maya Lee"), R("Omar Haddad"))).toBe("unknown");
    expect(directedEdge("Maya Lee and Omar Haddad at Glow Summit 2025.", { from: "m", to: "o", relation: "guest_of" }, R("Maya Lee"), R("Omar Haddad")))
      .toEqual({ from: "o", to: "m", relation: "hosted" });   // canonicalEdge (D43) as before
    expect(directedEdge("Omar Haddad welcomes Maya Lee.", { from: "m", to: "o", relation: "collaborated" }, R("Maya Lee"), R("Omar Haddad")))
      .toEqual({ from: "m", to: "o", relation: "collaborated" });   // only hosted / guest_of
  });
});

describe("orient (orbit direction field)", () => {
  it("follows direction for directional relations only, else the author, else the focal person first", () => {
    expect(orient("d", "p", "hosted", "other_to_focal", false)).toEqual(["p", "d"]);
    expect(orient("d", "p", "invested_in", "focal_to_other", true)).toEqual(["d", "p"]);
    expect(orient("d", "p", "collaborated", "other_to_focal", false)).toEqual(["d", "p"]);
    expect(orient("d", "p", "hosted", "sideways", true)).toEqual(["p", "d"]);
    expect(orient("d", "p", "hosted", null, false)).toEqual(["d", "p"]);
  });
});

// Live round 4, d2: the receipt for Hoffman – Bratman (oicr.on.ca, via snippet) was cut mid-word
// and never named Scott Bratman.
const OICR = "OICR-supported research has uncovered new details about how that hijacking happens and could provide a roadmap for how to stop it.\n“HPV has the incredible ability to integrate itself into a human’s chromosomes,” says Dr. Michael Hoffman, a Senior Scientist at Princess Margaret Cancer Centre who led the study with colleagues Dr. Mathieu Lupien (an OICR Investigator) and Dr. Scott Bratman. “Our study focuses on how that integration, and where it takes place, can contribute to cancer.”\nThe study, published in Genome Biology, describes how HPV DNA inserts itself into its host’s genome.";
const CUT = "“HPV has the incredible ability to integrate itself into a human’s ch";

describe("displayQuoteFor (live round 4 truncated receipt)", () => {
  it("extends to the sentence that names both, never splitting at Dr.", () => {
    const d = displayQuoteFor(CUT, OICR, R("Scott Bratman"), R("Michael Hoffman"))!;
    expect(d).toBe("“HPV has the incredible ability to integrate itself into a human’s chromosomes,” says Dr. Michael Hoffman, a Senior Scientist at Princess Margaret Cancer Centre who led the study with colleagues Dr. Mathieu Lupien (an OICR Investigator) and Dr. Scott Bratman.");
    expect(d.length).toBeLessThanOrEqual(320);
  });

  it("falls back to the quote cut at a word boundary, and leaves a whole quote naming the other person alone", () => {
    expect(trimCut(CUT, OICR)).toBe("“HPV has the incredible ability to integrate itself into a human’s…");
    expect(displayQuoteFor(CUT, OICR, R("Jane Nobody"), R("Michael Hoffman"))).toBe("“HPV has the incredible ability to integrate itself into a human’s…");
    const whole = "“HPV has the incredible ability to integrate itself into a human’s chromosomes,” says Dr. Michael Hoffman, a Senior Scientist at Princess Margaret Cancer Centre who led the study with colleagues Dr. Mathieu Lupien (an OICR Investigator) and Dr. Scott Bratman.";
    expect(displayQuoteFor(whole, OICR, R("Scott Bratman"), R("Michael Hoffman"))).toBeNull();
    expect(trimCut("The study, published in Genome Biology", OICR)).toBeNull();
  });
});

describe("direction, mirrors and receipts at store time (live round 4)", () => {
  const ep = (host: string) => `https://${host}/episode/126-brand-building-strategies-in-beauty-with-maya-lee`;
  const [captivate, vimmi] = [ep("commerce-untold.captivate.fm"), ep("vimmi.net")];
  const QUOTE = "Hey there, welcome back to another episode of Mastering eCommerce Marketing with your host, Eitan Koter.";
  const page = htmlPage("Brand building in beauty with Maya Lee of Glow Recipe", [QUOTE, "Today Maya Lee of Glow Recipe joins to talk about creator partnerships and launch seeding."]);
  const w = (relation: string, direction?: string): FakeWorld => ({
    ...world,
    search: (q, d) => (/"Maya Lee" "Glow Recipe" interview/.test(q) ? [{ url: captivate, title: "Episode 126" }, { url: vimmi, title: "Episode 126" }] : world.search!(q, d)),
    pages: { ...PAGES, [captivate]: page, [vimmi]: page },
    llm: p => (orbitKey(p)?.url?.includes("/episode/126-")
      ? { people: [{ ...linked("Eitan Koter", QUOTE, relation), ...(direction ? { direction } : {}) }] }
      : llmReply(p)),
  });

  it("stores the host first whatever the model's relation said, and the mirror once with alsoAt", async () => {
    for (const rel of ["hosted", "guest_of"]) {
      const { ctx } = await research(w(rel));
      const maya = ctx.snap.targets[0].person.id;
      const eitan = Object.values(ctx.snap.people).find(p => p.name === "Eitan Koter")!.id;
      const edges = ctx.snap.edges.filter(e => [e.from, e.to].includes(eitan));
      expect(edges).toHaveLength(1);
      expect(edges[0]).toMatchObject({ from: eitan, to: maya, relation: "hosted", evidenceQuote: QUOTE });
      expect([edges[0].evidenceUrl, ...(edges[0].alsoAt ?? [])].sort()).toEqual([captivate, vimmi].sort());
      expect(edges[0].displayQuote).toBeUndefined();
    }
  });

  it("uses the direction field when the quote doesn't say who hosts", async () => {
    const quiet = "Maya Lee and Eitan Koter talk creator partnerships and launch seeding in episode 126.";
    const qw = w("hosted", "other_to_focal");
    const qpage = htmlPage("Episode 126", [quiet, "Maya Lee of Glow Recipe on brand building in beauty."]);
    const { ctx } = await research({ ...qw, pages: { ...PAGES, [captivate]: qpage, [vimmi]: qpage }, llm: p => (orbitKey(p)?.url?.includes("/episode/126-") ? { people: [{ ...linked("Eitan Koter", quiet, "hosted"), direction: "other_to_focal" }] } : llmReply(p)) });
    const eitan = Object.values(ctx.snap.people).find(p => p.name === "Eitan Koter")!.id;
    expect(ctx.snap.edges.find(e => [e.from, e.to].includes(eitan))).toMatchObject({ from: eitan, to: ctx.snap.targets[0].person.id, relation: "hosted" });
  });
});

// D50 live: a weekly news line became Gavin hosting Nathan; a Japanese town-hall recap became
// "collaborated". The quote must carry the verb for the relation.
describe("groundRelation (D50 follow-up)", () => {
  it("downgrades a hosted with no hosting word and a collaborated with no making-together word", () => {
    expect(groundRelation("hosted", "Every week, Nathan Bush from E Suite and Gavin Ballard will share the news shaping ecommerce."))
      .toEqual({ relation: "other", downgraded: true });
    expect(groundRelation("guest_of", "Nathan Bush from E Suite will share the news with Gavin Ballard every week.")).toEqual({ relation: "other", downgraded: true });
    expect(groundRelation("collaborated", "Shopifyのタウンホールでは、Vanessa Lee、Fatima Yusuf、Glen Coatesが今後の製品計画について話しました。"))
      .toEqual({ relation: "other", downgraded: true });
    expect(groundRelation("worked_with", "Vanessa Lee and Glen Coates both attended the Shopify town hall in Tokyo.")).toEqual({ relation: "other", downgraded: true });
  });

  it("keeps true positives and relations it doesn't check", () => {
    expect(groundRelation("hosted", "Jane Roe sat down with Sam Lee to talk about building a creator business.")).toEqual({ relation: "hosted", downgraded: false });
    expect(groundRelation("hosted", "In this episode, Carlos Gonzalez de Villaumbrosia interviews Glen Coates, Vice President of Product at Shopify.").downgraded).toBe(false);
    expect(groundRelation("collaborated", "Victoria Beal co-founded Disco Labs with Gavin Ballard in 2019.")).toEqual({ relation: "collaborated", downgraded: false });
    expect(groundRelation("collaborated", "Kay Brooks and Jordan Park filmed a nighttime skincare routine together for both channels.").downgraded).toBe(false);
    expect(groundRelation("worked_with", "Maya Lee worked with Jordan Park on the Glow Recipe launch campaign.").downgraded).toBe(false);
    expect(groundRelation("cofounded", "Victoria Beal and Gavin Ballard started Disco Labs.")).toEqual({ relation: "cofounded", downgraded: false });
  });

  it("a downgraded link weighs at most 0.3", () => {
    expect(RELATION_WEIGHT.other * DOWNGRADE_FACTOR).toBeLessThanOrEqual(0.3);
  });
});
