import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, canonicalEdge, dedupe, dedupeEdges, edgeKey, edgeUrlKey, edgeUrls, edgesBetween, exactCounts, findPaths, makePath, mirrorKey } from "./graph";
import { canonicalUrl } from "./search";
import type { Edge, Know, Person, RejectedEdge, Target } from "./types";

const person = (id: string, name: string, extra: Partial<Person> = {}): Person =>
  ({ id, name, aliases: [], handles: [], urls: [], ...extra });
const edge = (id: string, from: string, to: string, extra: Partial<Edge> = {}): Edge => ({
  id, from, to, relation: "collaborated", evidenceUrl: `https://x.example/${id}`,
  evidenceQuote: "a quote long enough to pass the checks", evidenceVia: "page",
  pageDate: "unknown", confidence: .8, foundVia: [], ...extra,
});
const know = (personId: string, closeness: 1 | 2 | 3 = 3): Know => ({ personId, closeness, at: 1 });

const ev = { url: "https://glow.example/about", quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023" };
const people: Record<string, Person> = {
  a: person("a", "Kay Brooks"),
  maya: person("maya", "Maya Lee", { org: "Glow Recipe" }),
  dev: person("dev", "Dev Rao", { org: "Topicals" }),
  jordan: person("jordan", "Jordan Park"),
  sam: person("sam", "Sam Okafor"),
  priya: person("priya", "Priya Shah", { org: "Glow Recipe Inc", orgEvidence: ev }),
  noev: person("noev", "No Evidence", { org: "Glow Recipe" }),
  stranger: person("stranger", "Not Tapped"),
};
const edges = [
  edge("e1", "maya", "jordan"), edge("e2", "maya", "jordan", { relation: "sponsored" }),
  edge("e3", "dev", "sam"), edge("e4", "maya", "stranger"), edge("e5", "a", "jordan"),
  edge("e6", "dev", "maya"),
];
const g = buildGraph(people, edges);

describe("graph", () => {
  it("is undirected and keeps every edge between a pair", () => {
    expect(edgesBetween(g, "jordan", "maya").map(e => e.id)).toEqual(["e1", "e2"]);
    expect(edgesBetween(g, "maya", "jordan").map(e => e.id)).toEqual(["e1", "e2"]);
    expect(edgesBetween(g, "sam", "maya")).toEqual([]);
  });

  it("taps produce known, direct and company paths", () => {
    const paths = findPaths(g, "a", ["maya", "dev"], { maya: know("maya"), jordan: know("jordan"), sam: know("sam"), priya: know("priya") });
    const byId = Object.fromEntries(paths.map(p => [p.nodes.join(">"), p]));
    expect(byId["a>maya"].kind).toBe("known");
    expect(byId["a>jordan>maya"].kind).toBe("direct");
    expect(byId["a>sam>dev"].kind).toBe("direct");
    expect(byId["a>priya>maya"].kind).toBe("company");
    expect(byId["a>priya>maya"].orgEvidence).toEqual(ev);
    expect(byId["a>priya>maya"].edges).toEqual([]);
  });

  it("direct paths carry the B–D edges plus A–B receipts; known paths the A–D edges", () => {
    const paths = findPaths(g, "a", ["maya"], { jordan: know("jordan") });
    expect(paths[0].edges.map(e => e.id)).toEqual(["e1", "e2", "e5"]);
    const known = makePath(buildGraph(people, [edge("e9", "a", "maya")]), "known", ["a", "maya"]);
    expect(known.edges.map(e => e.id)).toEqual(["e9"]);
  });

  it("untapped people never appear in a path", () => {
    const paths = findPaths(g, "a", ["maya", "dev"], { jordan: know("jordan") });
    const ids = new Set(paths.flatMap(p => p.nodes));
    expect(ids.has("stranger")).toBe(false);
    expect(ids.has("sam")).toBe(false);
    expect(findPaths(g, "a", ["maya"], {})).toEqual([]);
  });

  it("no company path without orgEvidence", () => {
    expect(findPaths(g, "a", ["maya"], { noev: know("noev") })).toEqual([]);
  });

  it("B can be another target", () => {
    const paths = findPaths(g, "a", ["maya", "dev"], { dev: know("dev") });
    expect(paths.map(p => p.nodes.join(">")).sort()).toEqual(["a>dev", "a>dev>maya"]);
  });

  it("ignores taps on people missing from the graph and on A", () => {
    expect(findPaths(g, "a", ["maya"], { ghost: know("ghost"), a: know("a") })).toEqual([]);
  });

  it("dedupe keeps the better kind for the same nodes", () => {
    const direct = makePath(g, "direct", ["a", "jordan", "maya"]);
    const company = { ...direct, kind: "company" as const };
    expect(dedupe([company, direct])).toEqual([direct]);
    expect(dedupe([direct, company])).toEqual([direct]);
  });

  it("is pure: no network, database or node built-ins", () => {
    const src = readFileSync(new URL("./graph.ts", import.meta.url), "utf8");
    const imports = [...src.matchAll(/^import .* from "(.+)";$/gm)].map(m => m[1]);
    expect(imports.sort()).toEqual(["./people", "./types"]);
  });
});

describe("exactCounts (05 § Stats)", () => {
  const e = (id: string, from: string, to: string, url: string, quote: string, more: Partial<Edge> = {}): Edge => ({
    id, from, to, relation: "collaborated", evidenceUrl: url, evidenceQuote: quote,
    evidenceVia: "page", pageDate: "unknown", confidence: 0.8, foundVia: [], ...more,
  });
  const rej = (from: string, to: string, url: string, quote: string): RejectedEdge => ({ from, to, url, quote, reason: "quote_not_found" });
  const target = (id: string) => ({ person: { id, name: id, aliases: [], handles: [], urls: [] } }) as unknown as Target;

  it("counts distinct links, candidates and orbit people on a world with duplicate evidence", () => {
    const edges = [
      e("e1", "d1", "luka", "https://x.example/panel", "Luka and Maya on stage"),
      e("e2", "d1", "luka", "https://x.example/panel", "Maya thanked Luka for the panel"),   // same link, second quote
      e("e3", "luka", "d1", "https://x.example/panel", "Luka, with Maya"),                    // same link, reversed
      e("e4", "d1", "luka", "https://y.example/episode", "Luka hosted Maya"),                 // another source: counts
      e("e5", "d1", "luka", "https://x.example/panel", "co-founded", { relation: "cofounded" }),  // another relation: counts
      e("e6", "d1", "pauline", "https://x.example/panel", "Pauline and Maya"),
      e("e7", "a", "pauline", "https://linkedin.example", "import", { evidenceVia: "import" }),   // A's own data
    ];
    const rejected = [
      rej("d1", "Sam Ortiz", "https://x.example/panel", "one quote"),
      rej("d1", "sam ortiz", "https://x.example/panel", "another quote"),                     // same candidate
      rej("d1", "Sam Ortiz", "https://z.example", "one quote"),
      rej("d2", "Sam Ortiz", "https://x.example/panel", "one quote"),
    ];
    const near = {
      d1: [{ personId: "luka", ring: "linked" as const }, { personId: "pauline", ring: "linked" as const }, { personId: "d2", ring: "linked" as const }],
      d2: [{ personId: "pauline", ring: "org" as const }, { personId: "priya", ring: "org" as const }, { personId: "a", ring: "linked" as const }],
    };
    expect(exactCounts({ edges, rejected, near, targets: [target("d1"), target("d2")] }))
      .toEqual({ edgesVerified: 4, edgesRejected: 3, people: 3 });
  });
});

describe("edge dedupe key (05 § People index → Edge dedupe, live Dec 6)", () => {
  const QUOTE = "Still in a little bit of shock that this exists but as promised, my episode on In Good Company Podcast with my dear friends Frank Spadafora and Bill Weiss is finally here";
  const live = (id: string, to: string, relation: Edge["relation"], url: string, confidence = 0.8): Edge => ({
    id, from: "celine-gouvin@tula-skincare", to, relation, evidenceUrl: url, evidenceQuote: QUOTE,
    evidenceVia: "snippet", pageDate: "2026-11-20", confidence, foundVia: [],
  });
  // c2's four stored edges: two links.
  const C2 = [
    live("e1", "frank-spadafora@x", "guest_of", "https://linkedin.com/in/celine-gouvin"),
    live("e2", "bill-weiss@x", "guest_of", "https://linkedin.com/in/celine-gouvin"),
    live("e3", "frank-spadafora@x", "hosted", "https://www.linkedin.com/in/celine-gouvin", 0.9),
    live("e4", "bill-weiss@x", "hosted", "https://www.linkedin.com/in/celine-gouvin"),
  ];

  it("edgeUrlKey is canonicalUrl without www.", () => {
    for (const u of ["https://www.linkedin.com/in/celine-gouvin/", "http://Example.com/a?utm_source=x&id=2", "https://x.example/p?ref=y"]) {
      expect(edgeUrlKey(u)).toBe(canonicalUrl(u).replace(/^https:\/\/www\./i, "https://").replace(/^https:\/\/([^/]+)/, (_m, h: string) => `https://${h.toLowerCase()}`));
    }
    expect(edgeUrlKey("https://www.linkedin.com/in/celine-gouvin")).toBe(edgeUrlKey("https://linkedin.com/in/celine-gouvin/?utm_medium=s"));
  });

  it("guest_of(A→B) and hosted(B→A) are one edge; other relations keep their direction", () => {
    expect(canonicalEdge({ from: "c", to: "f", relation: "guest_of" as const })).toEqual({ from: "f", to: "c", relation: "hosted" });
    expect(canonicalEdge({ from: "c", to: "f", relation: "mentored" as const })).toEqual({ from: "c", to: "f", relation: "mentored" });
    const g = { ...C2[0], from: C2[0].to, to: C2[0].from, relation: "hosted" as const };
    expect(edgeKey(g)).toBe(edgeKey(C2[0]));
    expect(edgeKey(C2[0])).toBe(edgeKey(C2[2]));
    expect(edgeKey({ ...C2[0], evidenceQuote: QUOTE.toUpperCase() + " " })).toBe(edgeKey(C2[0]));
    expect(edgeKey({ ...C2[0], relation: "collaborated" })).not.toBe(edgeKey(C2[0]));
  });

  it("dedupeEdges keeps the higher-confidence record; exactCounts says 2 for c2's 4 edges", () => {
    expect(dedupeEdges(C2).map(e => e.id)).toEqual(["e3", "e2"]);
    expect(exactCounts({ edges: C2, rejected: [], near: {}, targets: [] }).edgesVerified).toBe(2);
    const g = buildGraph({}, C2);
    expect(edgesBetween(g, "celine-gouvin@tula-skincare", "frank-spadafora@x").map(e => e.id)).toEqual(["e3"]);
  });
});


// Live round 4, c2/c3: one episode syndicated to two hosts stored the same quote twice, so
// edgesVerified said 4 for 3 linked pairs (D43 follow-up 2).
describe("mirror hosts (live round 4)", () => {
  const QUOTE = "Hey there, welcome back to another episode of Mastering eCommerce Marketing with your host, Eitan Koter.";
  const mk = (id: string, to: string, url: string, quote = QUOTE, more: Partial<Edge> = {}): Edge => ({
    id, from: "oyeta-kokoroko", to, relation: "hosted", evidenceUrl: url, evidenceQuote: quote,
    evidenceVia: "page", pageDate: "2025-03-01", confidence: 0.7, foundVia: [], ...more,
  });
  const CAPTIVATE = "https://commerce-untold.captivate.fm/episode/126-brand-building-strategies-in-beauty-with-oyeta-kokoroko";
  const VIMMI = "https://vimmi.net/commerce-untold/126-brand-building-strategies-in-beauty-with-oyeta-kokoroko";
  const C2 = [
    mk("e1", "eitan-koter", CAPTIVATE),
    mk("e2", "eitan-koter", VIMMI, QUOTE.toUpperCase(), { from: "eitan-koter", to: "oyeta-kokoroko", confidence: 0.9 }),
    mk("e3", "rose-hamilton", "https://www.thestoryofabrand.com/okoko-cosmetiques-inc-a-formula-for-each-skin-type", "In this episode, Rose Hamilton, Founder of Compass Rose Ventures, dives deep into the inspiring journey of Oyéta Kokoroko"),
    mk("e4", "arina-hemati", "https://www.linkedin.com/posts/arina-hemati_x", "I absolutely loved working with Oyéta Kokoroko on this new campaign for OKOKO Cosmétiques Inc.", { relation: "worked_with", evidenceVia: "snippet" }),
  ];

  it("one record per (pair, relation, quote) across hosts: the first url stays, the mirror goes to alsoAt", () => {
    expect(mirrorKey(C2[0])).toBe(mirrorKey(C2[1]));
    expect(edgeKey(C2[0])).not.toBe(edgeKey(C2[1]));
    const out = dedupeEdges(C2);
    expect(out.map(e => e.id)).toEqual(["e1", "e3", "e4"]);
    expect(out[0]).toMatchObject({ evidenceUrl: CAPTIVATE, alsoAt: [VIMMI] });
    expect(edgeUrls(out[0])).toEqual([CAPTIVATE, VIMMI]);
    expect(dedupeEdges([...C2, mk("e5", "eitan-koter", VIMMI.replace("https://", "https://www."))])[0].alsoAt).toEqual([VIMMI]);
    expect(C2[0].alsoAt).toBeUndefined();   // pure: the input is untouched
  });

  it("exactCounts says 3 for c2's 4 edges, and the graph shows one receipt", () => {
    expect(exactCounts({ edges: C2, rejected: [], near: {}, targets: [] }).edgesVerified).toBe(3);
    expect(edgesBetween(buildGraph({}, C2), "eitan-koter", "oyeta-kokoroko").map(e => e.id)).toEqual(["e1"]);
  });

  it("a different quote or a different relation on the mirror is still its own record", () => {
    expect(dedupeEdges([C2[0], mk("e6", "eitan-koter", VIMMI, "Eitan Koter talks brand building in beauty with Oyéta Kokoroko this week.")])).toHaveLength(2);
    expect(dedupeEdges([C2[0], mk("e7", "eitan-koter", VIMMI, QUOTE, { relation: "collaborated" })])).toHaveLength(2);
  });
});
