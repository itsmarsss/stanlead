import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_CONNECTIONS_PER_TARGET, cleanTitle, connectionsRoute, currentRoles, declareKnown, garbledTitle, knowNameRoute, knownToOrgRing, matchKnown, mutualsRoute, orgMatches, ownProfile, proveAtOrg } from "./boosters";
import { countCached } from "./cache";
import { resetEnvForTests } from "./env";
import { buildGraph, findPaths } from "./graph";
import { MutualsBody } from "./schemas";
import { ratePath } from "./score";
import { RunHandle } from "./registry";
import type { SearchResult } from "./search";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys, type ExaResult } from "./testing/fakeNet";
import type { Connection, RunSnapshot, Target } from "./types";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const MAYA = { id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], urls: [], org: "Glow Recipe", headline: "Creator Partnerships Manager" };
const TARGET: Target = { person: MAYA, fit: 0.9, fitReason: "runs creator deals", sourceUrl: "https://glow.example/team", sourceQuote: "Maya Lee leads creator partnerships at Glow Recipe.", named: false };

function handle(over: Partial<RunSnapshot> = {}): RunHandle {
  const snap: RunSnapshot = { ...emptySnapshot({ name: "Kay Brooks", links: [] }, "a creator deal"), status: "ready", targets: [TARGET], ...over };
  snap.people[MAYA.id] = structuredClone(MAYA);
  return new RunHandle(snap);
}

const li = (title: string, url: string, snippet = ""): SearchResult => ({ url, title, snippet, provider: "exa", snippetOnly: true });
const web = (url: string, snippet: string): SearchResult => ({ url, title: "Team", snippet, provider: "exa", snippetOnly: false });

describe("knownToOrgRing (D49)", () => {
  it("puts a given name proven to work at the target's org into its org ring, with that evidence", () => {
    const h = handle();
    const url = "https://www.linkedin.com/in/samortiz";
    const proof = proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", url)])!;
    const evs = knownToOrgRing(h, MAYA.id, proof);
    const near = evs.find(e => e.type === "person.near");
    expect(near).toMatchObject({ dId: MAYA.id, ring: "org", person: { name: "Sam Ortiz", org: "Glow Recipe" }, orgEvidence: { url } });
    expect(h.snap.near[MAYA.id].map(n => n.personId)).toContain(near!.type === "person.near" ? near!.person.id : "");
    expect(h.snap.knows).toEqual({});                       // the runner taps; this only adds the person
  });

  it("adds nobody for a target with no org", () => {
    const noOrg = handle();
    delete noOrg.snap.people[MAYA.id].org;
    expect(knownToOrgRing(noOrg, MAYA.id, { name: "Sam Ortiz", url: "https://www.linkedin.com/in/samortiz", quote: "Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn" })).toEqual([]);
  });
});

// Live round six (goal c, --know "Arina Hemati:3"): Exa ran several pages' titles together into
// her profile's title. The org in it is not hers: her own profile says Founder of Barclay Media.
describe("names the user said they know, on search results (D49 follow-up)", () => {
  const ARINA = "https://ca.linkedin.com/in/arina-hemati";
  const GARBLED = "Arina Hemati - Creative Director & Conten…Province Apothecary | Organic Canadian …All Products — Province ApothecaryHome | Arina HematiAmazon.com: Province Apothecary: Sho…Amazon.com: Province ApothecaryArina Hemati - Creative Director & Conten…";
  const SNIPPET = "# Arina Hemati\n\nCreative Director & Content Strategist | Videographer & Photographer\n\nVancouver, British Columbia, Canada (CA)\n\n## Experience\n\n### Founder & Creative Director - [Barclay Media](https://www.linkedin.com/company/barclay-media) (Current)\n\nNov 2018 - Present\n\n### Videographer and Photographer - [Blanka](https://www.linkedin.com/company/blankabrand)\n\nJun 2024 - Feb 2025";
  const profile = li(GARBLED, ARINA, SNIPPET);
  const company = li("Province Apothecary - LinkedIn", "https://www.linkedin.com/company/province-apothecary", "Key Executives: Deena DelZotto: Creative Director and Partner");
  const theorg = web("https://theorg.com/org/province-apothecary/offices/hq", "People (4) Natalie Sischy Chief Executive Officer Dina Lipton Brand Manager");
  const post = li("It was truly a DREAM TEAM! | Arina Hemati", "https://www.linkedin.com/posts/arina-hemati_dream-team", "**Arina Hemati**: Founder & Creative Director at Barclay Media");
  const plain = li("arina hemati", "https://linkedin.com/in/arina-hemati", SNIPPET);
  const TARGETS = [{ id: "megan-houde", org: "Chinook Skincare" }, { id: "deena-delzotto", org: "Province Apothecary" }, { id: "dina-lipton", org: "Province Apothecary" }];
  // Each target's two name queries, as the cache held them.
  const SLOTS = [[[], [post]], [[profile, company, theorg], [post, plain]], [[profile, theorg, company], [post, plain]]];

  it("tells a garbled title from a normal one", () => {
    expect(garbledTitle(GARBLED, "Arina Hemati")).toBe(true);
    expect(garbledTitle("Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", "Sam Ortiz")).toBe(false);
    expect(garbledTitle("Sam Ortiz - Founder | Speaker | Coach | LinkedIn", "Sam Ortiz")).toBe(false);
    expect(garbledTitle("Manager at ...", "Sam Ortiz")).toBe(false);
    expect(garbledTitle("Sam Ortiz - Founder, Ortiz Studio | LinkedIn", "Sam Ortiz")).toBe(false);
    expect(garbledTitle("Glow Recipe | Shop | Sam Ortiz", "Sam Ortiz")).toBe(true);
    expect(cleanTitle(GARBLED)).toBe("Arina Hemati - Creative Director & Conten…");
  });

  it("reads current roles and the person's own profile from snippets", () => {
    expect(currentRoles(SNIPPET)).toEqual([{ role: "Founder & Creative Director", org: "Barclay Media", line: "Founder & Creative Director - Barclay Media (Current)" }]);
    const { profile: p, urls } = ownProfile("Arina Hemati", [company, profile, post, plain]);
    expect(p).toMatchObject({ name: "Arina Hemati", org: "Barclay Media", headline: "Founder & Creative Director", url: ARINA, orgs: ["Barclay Media"] });
    expect(urls).toEqual([ARINA, "https://linkedin.com/in/arina-hemati"]);
  });

  it("finds no link to a target from a garbled title or a profile at another org, in any arrival order", () => {
    expect(proveAtOrg("Arina Hemati", "Province Apothecary", [profile])).toBeNull();
    const want = matchKnown("Arina Hemati", TARGETS, SLOTS);
    expect(want).toMatchObject({ atOrg: [], profile: { org: "Barclay Media" }, checked: 3 });
    // Slots are filled by position, so arrival order never reorders them; even reordered results
    // give the same answer (the profile's url may be the other copy of it).
    const rev = <T,>(x: T[]) => [...x].reverse();
    for (const slots of [SLOTS.map(t => t.map(rev)), SLOTS.map(rev), rev(SLOTS)]) {
      const m = matchKnown("Arina Hemati", TARGETS, slots);
      expect(m.atOrg).toEqual([]);
      expect(m.profile).toMatchObject({ org: "Barclay Media", headline: "Founder & Creative Director" });
    }
  });

  it("matches every target at the org from a clean title, whatever the order, and never one at another org", () => {
    const clean = li("Arina Hemati - Creative Director, Province Apothecary | LinkedIn", ARINA, "# Arina Hemati\n\nCreative Director at Province Apothecary");
    const slots = [[[], [post]], [[company, theorg], [post]], [[clean, theorg], [post]]];
    for (const s of [slots, [...slots].reverse().map(t => [...t].reverse())]) {
      const targets = s === slots ? TARGETS : [...TARGETS].reverse();
      const m = matchKnown("Arina Hemati", targets, s);
      expect(m.atOrg.map(a => a.dId).sort()).toEqual(["deena-delzotto", "dina-lipton"]);
      expect(m.atOrg.every(a => a.proof.url === ARINA && a.proof.quote === clean.title)).toBe(true);
    }
    // Her own profile names another current org: a snippet sentence about the target's org doesn't count.
    const press = web("https://news.example/pa", "Arina Hemati joined Province Apothecary as creative director in 2024.");
    expect(proveAtOrg("Arina Hemati", "Province Apothecary", [press])).not.toBeNull();
    expect(proveAtOrg("Arina Hemati", "Province Apothecary", [press, plain])).toBeNull();
  });

  it("taps a declared name with no public link as A's own word: their own org, no ring, no edge", () => {
    const h = handle();
    const m = matchKnown("Arina Hemati", [{ id: MAYA.id, org: "Glow Recipe" }], [[[profile, plain]]]);
    const p = declareKnown(h, { name: "Arina Hemati", closeness: 3 }, m.profile)!;
    expect(p).toMatchObject({ name: "Arina Hemati", org: "Barclay Media", headline: "Founder & Creative Director",
      orgEvidence: { url: ARINA, quote: "Founder & Creative Director - Barclay Media (Current)" } });
    expect(h.snap.knows[p.id]).toMatchObject({ closeness: 3 });
    expect(h.snap.near).toEqual({});
    expect(h.snap.edges).toEqual([]);
    expect(findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows)).toEqual([]);
    const bare = declareKnown(h, { name: "Zed Quill" })!;
    expect(bare).toMatchObject({ name: "Zed Quill" });
    expect(bare.org).toBeUndefined();
    expect(h.snap.knows[bare.id]).toMatchObject({ closeness: 2 });
  });
});

describe("orgMatches", () => {
  it("ignores suffixes and accepts an org with extra words", () => {
    expect(orgMatches("Glow Recipe Inc.", "glow recipe")).toBe(true);
    expect(orgMatches("Glow Recipe Skincare", "Glow Recipe")).toBe(true);
    expect(orgMatches("Glowbox", "Glow Recipe")).toBe(false);
    expect(orgMatches("", "Glow Recipe")).toBe(false);
  });
});

describe("proveAtOrg (#29)", () => {
  const SAM = "https://www.linkedin.com/in/samortiz";
  it("accepts a LinkedIn title whose name and org match", () => {
    const p = proveAtOrg("sam ortiz", "Glow Recipe", [li("Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", SAM)]);
    expect(p).toEqual({ name: "Sam Ortiz", headline: "Brand Manager", url: SAM, quote: "Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn" });
  });
  it("rejects a title at another org, another person's title, and a company page", () => {
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Sam Ortiz - Brand Manager - Topicals | LinkedIn", SAM)])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Sam Ortega - Brand Manager - Glow Recipe | LinkedIn", SAM)])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [li("Glow Recipe | LinkedIn", "https://www.linkedin.com/company/glow-recipe")])).toBeNull();
  });
  it("accepts a snippet sentence that names them, the org and the job", () => {
    const p = proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://glow.example/press", "Sam Ortiz joined Glow Recipe as brand manager in 2024. Other news.")]);
    expect(p).toEqual({ name: "Sam Ortiz", url: "https://glow.example/press", quote: "Sam Ortiz joined Glow Recipe as brand manager in 2024." });
  });
  it("rejects a sentence that only puts them near the org", () => {
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://x.example", "Sam Ortiz spoke at a Glow Recipe launch party in May.")])).toBeNull();
    expect(proveAtOrg("Sam Ortiz", "Glow Recipe", [web("https://x.example", "Ortiz joined Glow Recipe as brand manager in 2024.")])).toBeNull();
  });
});

describe("POST /api/run/:id/connections (#31)", () => {
  const SAM: Connection = { name: "Sam Ortiz", company: "Glow Recipe Inc.", position: "Brand Manager", connectedOn: "15 Mar 2023", url: "https://www.linkedin.com/in/sam-ortiz-example" };
  const JO: Connection = { name: "Jo Park", company: "Glow Recipe", url: "https://www.linkedin.com/in/jo-park-example" };
  const ELSEWHERE: Connection = { name: "Ana Diaz", company: "Topicals", position: "PM" };
  const JORDAN = { id: "jordan-park@x", name: "Jordan Park", aliases: [], handles: [], urls: [] };

  it("adds connections at a target's org to its org ring (via import), glows them, and a tap makes a company path", () => {
    const h = handle();
    const r = connectionsRoute(h, { connections: [SAM, ELSEWHERE] });
    expect(r.status).toBe(200);
    const body = r.body as { ok: true; matched: number; added: number; events: { type: string }[] };
    expect(body).toMatchObject({ ok: true, matched: 0, added: 1 });
    expect(h.snap.connections).toHaveLength(2);
    const pid = h.snap.near[MAYA.id]![0].personId;
    const sam = h.snap.people[pid];
    expect(sam).toMatchObject({ name: "Sam Ortiz", org: "Glow Recipe", headline: "Brand Manager" });
    expect(sam.orgEvidence).toEqual({ url: SAM.url, quote: "Brand Manager at Glow Recipe Inc. (your LinkedIn connection)", via: "import" });
    expect(body.events.map(e => e.type)).toEqual(["person.near", "person.suggested"]);
    const edge = h.snap.edges.find(e => e.id === h.snap.suggested[pid][0].edgeId)!;
    expect(edge).toMatchObject({ from: "a", to: pid, evidenceVia: "import", relation: "other", pageDate: "2023-03-15" });
    expect(h.snap.aLinked[pid]).toBe(edge.id);
    // A suggestion alone makes no path; a tap does.
    expect(findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows)).toEqual([]);
    h.snap.knows[pid] = { personId: pid, closeness: 2, at: 1 };
    const [path] = findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows);
    expect(path).toMatchObject({ kind: "company", nodes: ["a", pid, MAYA.id], orgEvidence: sam.orgEvidence });
  });

  it("applying the same connections twice stores one edge and one suggestion, even with the url written differently (edgeKey)", () => {
    const h = handle();
    connectionsRoute(h, { connections: [SAM] });
    const pid = h.snap.near[MAYA.id]![0].personId;
    const [edge] = h.snap.edges;
    connectionsRoute(h, { connections: [SAM] });
    // A re-export: same connection, url without www. and with a tracking param, a later date.
    connectionsRoute(h, { connections: [{ ...SAM, url: "https://linkedin.com/in/sam-ortiz-example?utm_source=share", connectedOn: "16 Mar 2023" }] });
    expect(h.snap.edges).toHaveLength(1);
    expect(h.snap.edges[0].id).toBe(edge.id);
    expect(h.snap.edges[0].pageDate).toBe("2023-03-16");
    expect(h.snap.suggested[pid]).toEqual([{ dId: MAYA.id, edgeId: edge.id }]);
    expect(h.snap.aLinked[pid]).toBe(edge.id);
    expect(h.snap.near[MAYA.id]).toHaveLength(1);
  });

  it("glows orbit people whose name and org match, and no one else", () => {
    const h = handle();
    const jo = { id: "jo-park@glow-recipe", name: "Jo Park", aliases: [], handles: [], urls: [], org: "Glow Recipe" };
    h.snap.people[jo.id] = jo;
    h.snap.people[JORDAN.id] = JORDAN;
    h.snap.near[MAYA.id] = [{ personId: jo.id, ring: "linked" }, { personId: JORDAN.id, ring: "linked" }];
    const r = connectionsRoute(h, { connections: [JO, { name: "Jordan Park", company: "Elsewhere" }] });
    expect(r.body).toMatchObject({ matched: 1, added: 0 });
    expect(Object.keys(h.snap.suggested)).toEqual([jo.id]);
    expect(h.snap.near[MAYA.id]).toHaveLength(2);
  });

  // From Dec 20, 2026 the export has no Company / Position columns.
  it("a row with no company glows an orbit person by exact full name only, labelled, and never joins an org ring", () => {
    const h = handle();
    const jo = { id: "jo-park@glow-recipe", name: "Jo Park", aliases: [], handles: [], urls: [], org: "Glow Recipe" };
    const lee = { id: "lee-ortiz@x", name: "Lee Ortiz", aliases: [], handles: [], urls: [] };
    const kim = { id: "kim@x", name: "Kim", aliases: [], handles: [], urls: [] };
    for (const p of [jo, lee, kim]) h.snap.people[p.id] = p;
    h.snap.near[MAYA.id] = [jo, lee, kim].map(p => ({ personId: p.id, ring: "linked" as const }));
    const r = connectionsRoute(h, { connections: [
      { name: "Jo Park", url: JO.url },          // full name, no company: glows
      { name: "Kim" },                           // one token: never matched
      { name: "Ortiz" },                         // surname only: never matched
      { name: "Dana Ortiz" },                    // same surname, different person
      { name: "Riley Stone", connectedOn: "02 Jan 2021" },   // not in any orbit: not added
    ] });
    expect(r.body).toMatchObject({ matched: 1, added: 0 });
    expect(Object.keys(h.snap.suggested)).toEqual([jo.id]);
    expect(h.snap.near[MAYA.id]).toHaveLength(3);
    expect(Object.values(h.snap.people).some(p => p.name === "Riley Stone")).toBe(false);
    const edge = h.snap.edges.find(e => e.id === h.snap.suggested[jo.id][0].edgeId)!;
    expect(edge).toMatchObject({ from: "a", to: jo.id, evidenceVia: "import", evidenceQuote: "your LinkedIn connection (no company in export)" });
    expect(h.snap.people[jo.id].orgEvidence).toBeUndefined();
    // Still only a suggestion: no path until a tap.
    expect(findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows)).toEqual([]);
  });

  it("a mixed export: rows with a company still fill the org ring, rows without one only glow", () => {
    const h = handle();
    h.snap.people[JORDAN.id] = JORDAN;
    h.snap.near[MAYA.id] = [{ personId: JORDAN.id, ring: "linked" }];
    const r = connectionsRoute(h, { connections: [SAM, { name: "Jordan Park" }, { name: "Priya Shah" }] });
    expect(r.body).toMatchObject({ matched: 1, added: 1 });
    const ids = h.snap.near[MAYA.id]!.map(n => n.personId);
    expect(ids).toHaveLength(2);
    const sam = h.snap.people[ids[1]];
    expect(sam.orgEvidence).toMatchObject({ quote: "Brand Manager at Glow Recipe Inc. (your LinkedIn connection)", via: "import" });
    expect(Object.keys(h.snap.suggested).sort()).toEqual([JORDAN.id, sam.id].sort());
    expect(h.snap.edges.find(e => e.to === JORDAN.id)!.evidenceQuote).toBe("your LinkedIn connection (no company in export)");
  });

  it("caps the org ring additions per target and 409s while ranking", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ name: `Person Number${String.fromCharCode(97 + (i % 26))}${i}`, company: "Glow Recipe" }));
    const h = handle();
    connectionsRoute(h, { connections: many });
    expect(h.snap.near[MAYA.id]).toHaveLength(MAX_CONNECTIONS_PER_TARGET);
    expect(connectionsRoute(handle({ status: "ranking" }), { connections: many }).status).toBe(409);
  });
});

describe("POST /api/run/:id/mutuals (#30)", () => {
  // A tiny synthetic "screenshot": the vision reply is faked, so the pixels don't matter.
  const IMAGE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const JORDAN = { id: "jordan-park@x", name: "Jordan Park", aliases: [], handles: ["@jordanpark"], urls: [], headline: "Beauty creator" };
  const REPLY = { platform: "instagram", people: [
    { name: "Jordan Park", handle: "jordanpark" },     // already in Maya's org ring
    { name: "Lena Ortiz", handle: null },              // new
    { name: "Kay Brooks", handle: null },              // A
    { name: "Maya Lee", handle: null },                // D
    { name: "Sam", handle: null },                     // first name only, no handle: too vague
    { name: "riya.makes", handle: "riya.makes" },      // handle only
  ] };
  const vision = () => { vi.stubEnv("MODEL_VISION", "test/vision"); resetEnvForTests(); };
  const withJordan = () => {
    const h = handle();
    h.snap.people[JORDAN.id] = structuredClone(JORDAN);
    h.snap.near[MAYA.id] = [{ personId: JORDAN.id, ring: "org" }];
    return h;
  };

  it("reads names with one uncached vision call, glows matches, adds the rest to the linked ring, and a tap reads 'mutual connection (your screenshot)'", async () => {
    vision();
    const net = fakeNet({ llm: p => (p.includes("mutual") ? REPLY : undefined) });
    const h = withJordan();
    const cachedBefore = countCached("llm");
    const r = await mutualsRoute(h, { dId: MAYA.id, image: IMAGE });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, platform: "instagram", names: 6, matched: 1, added: 2 });
    expect(net.llm).toHaveLength(1);
    expect(net.llm[0].model).toBe("test/vision");
    expect(net.llm[0].images).toEqual([IMAGE]);
    // Never cached, and nothing keyed on the image is kept in the run.
    expect(countCached("llm")).toBe(cachedBefore);
    expect(JSON.stringify(h.snap)).not.toContain("base64");

    const near = h.snap.near[MAYA.id];
    const ids = near.map(n => n.personId);
    expect(near.find(n => n.personId === JORDAN.id)!.ring).toBe("linked");   // upgraded from org
    const names = ids.map(id => h.snap.people[id].name).sort();
    expect(names).toEqual(["Jordan Park", "Lena Ortiz", "riya.makes"]);
    expect(Object.keys(h.snap.suggested).sort()).toEqual([...ids].sort());
    const bd = h.snap.edges.find(e => e.from === MAYA.id && e.to === JORDAN.id)!;
    expect(bd).toMatchObject({ relation: "other", evidenceVia: "screenshot", confidence: 0.5, evidenceUrl: "",
      evidenceQuote: "Shown as a mutual connection of Maya Lee on Instagram (your screenshot)" });

    // A glow alone makes no path; tapping Jordan does.
    expect(findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows)).toEqual([]);
    h.snap.knows[JORDAN.id] = { personId: JORDAN.id, closeness: 3, at: 1 };
    const [path] = findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows);
    expect(path.kind).toBe("direct");
    const rated = ratePath(path, { fit: 0.9, people: h.snap.people, knows: h.snap.knows });
    expect(rated.weakest.label).toBe("Jordan → Maya: mutual connection (your screenshot)");
  });

  it("the same screenshot twice stores each edge and suggestion once", async () => {
    vision();
    fakeNet({ llm: p => (p.includes("mutual") ? REPLY : undefined) });
    const h = withJordan();
    await mutualsRoute(h, { dId: MAYA.id, image: IMAGE });
    const edges = h.snap.edges.map(e => e.id), suggested = structuredClone(h.snap.suggested);
    await mutualsRoute(h, { dId: MAYA.id, image: IMAGE });
    expect(h.snap.edges.map(e => e.id)).toEqual(edges);
    expect(h.snap.suggested).toEqual(suggested);
  });

  it("503s without a vision model, 502s an unreadable reply, and the body schema bounds the image", async () => {
    fakeNet({ llm: () => REPLY });
    expect((await mutualsRoute(withJordan(), { dId: MAYA.id, image: IMAGE })).status).toBe(503);
    vision();
    fakeNet({ llm: () => ({ nope: true }) });
    const h = withJordan();
    expect((await mutualsRoute(h, { dId: MAYA.id, image: IMAGE })).status).toBe(502);
    expect(h.snap.near[MAYA.id]).toHaveLength(1);
    expect((await mutualsRoute(h, { dId: "nobody", image: IMAGE })).status).toBe(404);
    expect(MutualsBody.safeParse({ dId: "d", image: IMAGE }).success).toBe(true);
    expect(MutualsBody.safeParse({ dId: "d", image: "data:text/html;base64,PGI+" }).success).toBe(false);
    expect(MutualsBody.safeParse({ dId: "d", image: "data:image/png;base64," + "A".repeat(5_600_000) }).success).toBe(false);
  });
});

describe("POST /api/run/:id/know-name (#29)", () => {
  const SAM_LI: ExaResult = { url: "https://www.linkedin.com/in/samortiz", title: "Sam Ortiz - Brand Manager - Glow Recipe | LinkedIn", text: "Brand Manager at Glow Recipe. New York." };

  it("runs the 2 searches, adds a verified colleague to the org ring, taps them, and they make a company path", async () => {
    const net = fakeNet({ search: (q, dom) => (/Sam Ortiz/.test(q) && dom.includes("linkedin.com") ? [SAM_LI] : []) });
    const h = handle();
    const r = await knowNameRoute(h, { dId: MAYA.id, name: "Sam Ortiz" });
    expect(r.status).toBe(200);
    const body = r.body as { ok: true; person: { id: string; org: string; orgEvidence: unknown }; near: unknown; know: { closeness: number }; events: { type: string }[] };
    expect(body.ok).toBe(true);
    expect(net.queries).toEqual(['"Sam Ortiz" "Glow Recipe"', '"Sam Ortiz" "Glow Recipe"']);   // the 2nd had site: stripped for Exa
    expect(net.all.some(u => /linkedin\.com/.test(u))).toBe(false);
    const pid = body.person.id;
    expect(body.person.org).toBe("Glow Recipe");
    expect(body.person.orgEvidence).toEqual({ url: SAM_LI.url, quote: SAM_LI.title });
    expect(body.near).toEqual({ personId: pid, ring: "org" });
    expect(body.know.closeness).toBe(2);
    expect(body.events.map(e => e.type)).toEqual(["person.near"]);
    expect(h.snap.near[MAYA.id]).toContainEqual({ personId: pid, ring: "org" });
    expect(h.snap.knows[pid].closeness).toBe(2);
    const paths = findPaths(buildGraph(h.snap.people, h.snap.edges), "a", [MAYA.id], h.snap.knows);
    expect(paths.map(p => [p.kind, p.nodes])).toEqual([["company", ["a", pid, MAYA.id]]]);
  });

  it("returns the failure and adds nobody when nothing proves the name", async () => {
    fakeNet({ search: () => [{ url: "https://x.example/p", title: "Party", text: "Sam Ortiz spoke at a Glow Recipe launch party." }] });
    const h = handle();
    const before = Object.keys(h.snap.people).sort();
    const r = await knowNameRoute(h, { dId: MAYA.id, name: "Sam Ortiz" });
    expect(r).toEqual({ status: 200, body: { ok: false, reason: "couldn't confirm they work at Glow Recipe" } });
    expect(Object.keys(h.snap.people).sort()).toEqual(before);
    expect(h.snap.near[MAYA.id] ?? []).toEqual([]);
    expect(h.snap.knows).toEqual({});
  });

  it("404s an unknown target and 409s while ranking", async () => {
    fakeNet({});
    expect((await knowNameRoute(handle(), { dId: "nobody", name: "Sam Ortiz" })).status).toBe(404);
    expect((await knowNameRoute(handle({ status: "ranking" }), { dId: MAYA.id, name: "Sam Ortiz" })).status).toBe(409);
  });
});
