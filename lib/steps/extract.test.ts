import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, llmReply, world } from "../../eval/fixtures/research/world";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { acceptEdge, pageAuthorMatch } from "../verify";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";
import { rosterNotLink } from "./extract";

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
