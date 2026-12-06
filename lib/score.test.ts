import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadPhase } from "./mock/fixtures";
import { buildGraph, findPaths, makePath } from "./graph";
import {
  BIG_ORG_LINK, COMPANY_LINK, OTHER_UNIT_LINK, closenessStrength, companyLink, isBigOrg, unitsIn, edgeConfidence, finalCloseness, pickTop, publicStrength,
  ratePath, recency, scorePath, weakestLabel,
} from "./score";
import type { Edge, Know, ParsedNote, Path, Person } from "./types";

const know = (personId: string, closeness: 1 | 2 | 3): Know => ({ personId, closeness, at: 1 });
const note = (n: Partial<ParsedNote>): ParsedNote =>
  ({ closenessAdjust: 0, sharedContext: "", lastContact: "unknown", willingToAsk: true, hash: "h", ...n });

async function workedExample() {
  const ranked = (await loadPhase(2)).find(e => e.type === "path.ranked");
  if (ranked?.type !== "path.ranked") throw new Error("no path.ranked in the fixture");
  const people = ranked.people;
  const edges = ranked.paths.flatMap(p => p.edges);
  const knows = { "jordan-park@x": know("jordan-park@x", 3), "sam-okafor@x": know("sam-okafor@x", 2), "priya-shah@glow-recipe": know("priya-shah@glow-recipe", 3) };
  const fit: Record<string, number> = { "maya-lee@glow-recipe": .94, "dev-rao@topicals": .88 };
  const g = buildGraph(people, edges);
  const paths = findPaths(g, "a", Object.keys(fit), knows)
    .map(p => ratePath(p, { fit: fit[p.nodes.at(-1)!], people, knows }));
  return { ranked, people, knows, paths };
}

describe("score", () => {
  it("the worked example gives 0.86, 0.62 and 0.33", async () => {
    const { paths, ranked } = await workedExample();
    const top = pickTop(paths, 5);
    expect(top.map(p => p.nodes.slice(1).join(">"))).toEqual(ranked.paths.map(p => p.nodes.slice(1).join(">")));
    expect(top.map(p => Math.round(p.score * 100) / 100)).toEqual([0.86, 0.62, 0.33]);
    // and matches the mock fixture's exact numbers (0.857 / 0.616 / 0.329)
    top.forEach((p, i) => {
      expect(p.score).toBeCloseTo(ranked.paths[i].score, 3);
      expect(p.linkStrengths.map(s => +s.toFixed(3))).toEqual(ranked.paths[i].linkStrengths);
      expect(p.weakest.index).toBe(ranked.paths[i].weakest.index);
      expect(p.kind).toBe(ranked.paths[i].kind);
    });
  });

  it("link strengths: Jordan → Maya = 1 − (1 − 0.80)(1 − 0.56) = 0.912", () => {
    const mk = (confidence: number) => ({ confidence }) as Edge;
    expect(publicStrength([mk(.8), mk(.56)])).toBeCloseTo(.912, 6);
    expect(publicStrength([mk(.9), mk(.9), mk(.9)])).toBe(.95);
    expect(COMPANY_LINK).toBe(.35);
    expect([3, 2, 1].map(c => closenessStrength(c as 1 | 2 | 3))).toEqual([1, .7, .45]);
  });

  it("edge confidence = relation weight × recency", () => {
    const now = new Date("2026-12-05");
    expect(edgeConfidence("sponsored", "2021-09-14", now)).toBeCloseTo(.56, 6);
    expect(edgeConfidence("collaborated", "2025-06-02", now)).toBe(.8);
    expect(recency("unknown", now)).toBe(1);
    expect(recency("garbage", now)).toBe(1);
    expect(recency("2015-01-01", now)).toBe(.6);
  });

  it("final closeness applies the note's adjustment within 1..3", () => {
    expect(finalCloseness(know("x", 3), note({ closenessAdjust: 1 }))).toBe(3);
    expect(finalCloseness(know("x", 1), note({ closenessAdjust: -1 }))).toBe(1);
    expect(finalCloseness(know("x", 2), note({ closenessAdjust: 1 }))).toBe(3);
    expect(finalCloseness(know("x", 2))).toBe(2);
  });

  it("hesitation halves the score and flags unsure; dormant doesn't change it", async () => {
    const { paths, people, knows } = await workedExample();
    const p = paths.find(x => x.nodes[1] === "jordan-park@x")!;
    const ctx = { fit: .94, people, knows };
    const base = ratePath(p, ctx);
    const unsure = ratePath(p, { ...ctx, notes: { "jordan-park@x": note({ willingToAsk: false }) } });
    const dormant = ratePath(p, { ...ctx, notes: { "jordan-park@x": note({ lastContact: "years_ago" }) } });
    expect(unsure.score).toBeCloseTo(base.score / 2, 10);
    expect(unsure.flags).toEqual(["unsure"]);
    expect(dormant.score).toBe(base.score);
    expect(dormant.flags).toEqual(["dormant"]);
    expect(scorePath(.9, [.5, 1], true)).toBeCloseTo(.225, 10);
  });

  const fake = (id: string, D: string, B: string | null, score: number, linkStrengths: number[]): Path => ({
    id, kind: B ? "direct" : "known", nodes: B ? ["a", B, D] : ["a", D], edges: [], fit: 1,
    linkStrengths, score, weakest: { index: 0, label: "" }, flags: [], why: "",
  });

  it("pickTop: at most 2 per D and 2 per B", () => {
    const top = pickTop([
      fake("1", "d1", "b1", .9, [1]), fake("2", "d1", "b2", .8, [1]), fake("3", "d1", "b3", .7, [1]),
      fake("4", "d2", "b1", .6, [1]), fake("5", "d3", "b1", .5, [1]), fake("6", "d3", null, .4, [1]),
    ]);
    expect(top.map(p => p.id)).toEqual(["1", "2", "4", "6"]);
  });

  it("pickTop: ties broken by the sum of link strengths, then fewer nodes", () => {
    const top = pickTop([
      fake("weak", "d1", "b1", .5, [.5, .5]), fake("strong", "d2", "b2", .5, [.5, 1]),
      fake("long", "d3", "b3", .5, [1, .5]), fake("short", "d4", null, .5, [1.5]),
    ]);
    expect(top.map(p => p.id)).toEqual(["short", "strong", "long", "weak"]);
  });

  it("weakest-link labels (05 § Step 6)", async () => {
    const { paths, people, knows } = await workedExample();
    const label = (b: string) => paths.find(p => p.nodes[1] === b)!.weakest.label;
    expect(label("jordan-park@x")).toBe("Jordan → Maya: collaborated (creatorweek.example)");
    expect(label("sam-okafor@x")).toBe("You → Sam: you know them a bit");
    expect(label("priya-shah@glow-recipe")).toBe("Priya works at Glow Recipe");
    const g = buildGraph(people, []);
    const known = ratePath(makePath(g, "known", ["a", "maya-lee@glow-recipe"]),
      { fit: .94, people, knows: { "maya-lee@glow-recipe": know("maya-lee@glow-recipe", 3) } });
    expect(known.weakest).toEqual({ index: 0, label: "You → Maya: you know them well" });
    expect(weakestLabel(known, people, {})).toBe("You → Maya: you know them a bit");
  });

  it("is pure: imports only types and the pure people module (normOrg)", () => {
    const src = readFileSync(new URL("./score.ts", import.meta.url), "utf8");
    const imports = [...src.matchAll(/^import (type )?.* from "(.+)";$/gm)].map(m => [m[1], m[2]]);
    expect(imports).toEqual([[undefined, "./people"], ["type ", "./types"]]);
  });
});

// D46: a shared university, hospital, government or very large company is weak evidence that two
// people know each other. The d2 world from live measurement 3: Marinella is John Morris's lab
// manager (his own team page), and Hannes Röst is another PI at the same university.
describe("same-organisation links (D46)", () => {
  const UofT = "University of Toronto";
  const person = (id: string, name: string, org: string, headline: string, evidenceUrl?: string): Person => ({
    id, name, aliases: [], handles: [], org, headline, urls: [],
    ...(evidenceUrl ? { orgEvidence: { url: evidenceUrl, quote: `${name}, ${headline}` } } : {}),
  });
  const MARINELLA = "marinella-gebbia@university-of-toronto", MORRIS = "john-a-morris@university-of-toronto";
  const ROST = "hannes-rost@university-of-toronto", IVY = "ivy-lao@university-of-toronto";
  const world = (marinellaEvidence = "https://morris-lab.org/team"): Record<string, Person> => ({
    a: person("a", "Sam", "", "Biochemistry student"),
    [MARINELLA]: person(MARINELLA, "Marinella Gebbia", UofT, "Lab Manager", marinellaEvidence),
    [IVY]: person(IVY, "Ivy Lao", UofT, "Undergraduate Student", "https://morris-lab.org/team"),
    [MORRIS]: person(MORRIS, "John A. Morris", UofT, "Assistant Professor, Principal Investigator"),
    [ROST]: person(ROST, "Hannes Röst", UofT, "Principal Investigator"),
  });
  const fit: Record<string, number> = { [ROST]: .8, [MORRIS]: .6 };
  const source: Record<string, string> = { [ROST]: "https://roestlab.org/members.html", [MORRIS]: "https://morris-lab.org/team" };
  const rate = (people: Record<string, Person>, edges: Edge[], knows: Record<string, Know>) =>
    findPaths(buildGraph(people, edges), "a", [ROST, MORRIS], knows)
      .map(p => ratePath(p, { fit: fit[p.nodes.at(-1)!], people, knows, dSourceUrl: source[p.nodes.at(-1)!] }));
  const labEdge: Edge = {
    id: "e1", from: MORRIS, to: MARINELLA, relation: "same_team", evidenceUrl: "https://morris-lab.org/team",
    evidenceQuote: "Marinella Gebbia, Lab Manager", evidenceVia: "page", pageDate: "unknown", confidence: .75, foundVia: [],
  };
  const route = (p: Path) => p.nodes.slice(1).join(">");

  it("d2: Marinella → Morris (lab edge) outranks Marinella → Röst (same university)", () => {
    const top = pickTop(rate(world(), [labEdge], { [MARINELLA]: know(MARINELLA, 3) }));
    expect(top.map(route)).toEqual([`${MARINELLA}>${MORRIS}`, `${MARINELLA}>${ROST}`]);
    const [morris, rost] = top;
    expect(morris.kind).toBe("direct");
    expect(morris.score).toBeCloseTo(.6 * .75, 6);
    expect(rost.kind).toBe("company");
    expect(rost.linkStrengths[1]).toBe(BIG_ORG_LINK);
    expect(rost.score).toBeCloseTo(.8 * BIG_ORG_LINK, 6);
    expect(rost.weakest.label).toBe("Marinella and Hannes are both at University of Toronto, a large organisation");
  });

  it("d2 as it ran (no edge, org ring from Morris's team page): the team page keeps the full weight", () => {
    const top = pickTop(rate(world(), [], { [MARINELLA]: know(MARINELLA, 3), [IVY]: know(IVY, 2) }));
    expect(top.map(route).slice(0, 2)).toEqual([`${MARINELLA}>${MORRIS}`, `${IVY}>${MORRIS}`]);
    expect(top[0].linkStrengths[1]).toBe(COMPANY_LINK);
    expect(top[0].weakest.label).toBe("Marinella works at University of Toronto");
    expect(top.filter(p => p.nodes[2] === ROST).every(p => p.linkStrengths[1] === BIG_ORG_LINK)).toBe(true);
  });

  it("a normal company keeps 0.35", () => {
    const people = { b: person("b", "Priya Shah", "Glow Recipe", "Brand Manager", "https://glowrecipe.com/team"), d: person("d", "Maya Lee", "Glow Recipe", "Head of Partnerships") };
    expect(companyLink(people.b, people.d, people)).toEqual({ strength: COMPANY_LINK, weakOrg: false });
    expect(isBigOrg("Glow Recipe")).toBe(false);
    for (const org of ["University of Toronto", "Mount Sinai Hospital", "Government of Ontario", "City of Toronto", "RBC Holdings", "New York City Metropolitan Area", "Ministry of Health"])
      expect(isBigOrg(org), org).toBe(true);
  });

  it("an org seen with many people in one run counts as very large", () => {
    const people: Record<string, Person> = {};
    for (let i = 0; i < 13; i++) people[`p${i}`] = person(`p${i}`, `P ${i}`, "Shopify Inc.", "Engineer");
    expect(isBigOrg("Shopify", people)).toBe(true);
    delete people.p0;
    expect(isBigOrg("Shopify", people)).toBe(false);
  });

  it("different departments or labs at a very large org drop to 0.06; the same one stays 0.12", () => {
    const people = {
      b: person("b", "Leon Xu", UofT, "PhD student, Department of Molecular Genetics", "https://utoronto.ca/x"),
      d: person("d", "Jo Ray", UofT, "Professor, Department of Computer Science at University of Toronto"),
      e: person("e", "Al Kim", UofT, "Postdoc, Department of Molecular Genetics"),
      f: person("f", "Bo Li", UofT, "Röst Lab, research associate"),
      g: person("g", "Cy Wu", UofT, "Morris Lab member"),
    };
    expect(unitsIn(people.b.headline)).toEqual(["molecular genetics"]);
    expect(unitsIn("Lab Manager")).toEqual([]);
    expect(unitsIn(people.f.headline)).toEqual(["rost lab"]);
    expect(companyLink(people.b, people.d, people)).toEqual({ strength: OTHER_UNIT_LINK, weakOrg: true });
    expect(companyLink(people.b, people.e, people)).toEqual({ strength: BIG_ORG_LINK, weakOrg: true });
    expect(companyLink(people.f, people.g, people)).toEqual({ strength: OTHER_UNIT_LINK, weakOrg: true });
  });

  it("no double counting: a direct edge at the same org is the edge, with the org link only as a floor", () => {
    const people = { a: person("a", "Sam", "", ""), b: person("b", "Priya Shah", "Glow Recipe", "PM", "https://glowrecipe.com/team"), d: person("d", "Maya Lee", "Glow Recipe", "Head") };
    const edge = (confidence: number): Edge => ({ ...labEdge, id: `e${confidence}`, from: "b", to: "d", confidence });
    const knows = { b: know("b", 3) };
    const only = (edges: Edge[]) => findPaths(buildGraph(people, edges), "a", ["d"], knows).map(p => ratePath(p, { fit: 1, people, knows }));
    const strong = only([edge(.8)]);
    expect(strong.map(p => p.kind)).toEqual(["direct"]);                 // one path, not direct + company
    expect(strong[0].linkStrengths[1]).toBe(.8);                         // not 1 − (1 − .8)(1 − .35)
    const weak = only([edge(.3)]);
    expect(weak[0].linkStrengths[1]).toBe(COMPANY_LINK);                 // never below the company path it replaced
    expect(only([])[0].linkStrengths[1]).toBe(COMPANY_LINK);
  });

  it("a very large org: the target's own post naming B (D42 follow-up 2) beats the 0.12 company path", () => {
    const people: Record<string, Person> = { a: person("a", "Sam", "", "") };
    for (let i = 0; i < 13; i++) people[`s${i}`] = person(`s${i}`, `S ${i}`, "Shopify", "PM");
    people.b = person("b", "Nikolai Garnett", "Shopify", "", "https://www.linkedin.com/posts/paul-neuhart-11a6a34_x");
    people.d = person("d", "Paul Neuhart", "Shopify", "Senior Product Lead");
    const knows = { b: know("b", 2) };
    const own: Edge = { ...labEdge, id: "e_own", from: "d", to: "b", relation: "worked_with", confidence: .8, authorMatch: "byline" };
    const rated = (edges: Edge[]) => findPaths(buildGraph(people, edges), "a", ["d"], knows).map(p => ratePath(p, { fit: .6, people, knows }))[0];
    const company = rated([]), direct = rated([own]);
    expect([company.kind, company.linkStrengths[1], +company.score.toFixed(3)]).toEqual(["company", BIG_ORG_LINK, .072]);
    expect([direct.kind, direct.linkStrengths[1], +direct.score.toFixed(3)]).toEqual(["direct", .8, .42]);
  });
});
