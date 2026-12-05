import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildGraph, dedupe, edgesBetween, findPaths, makePath } from "./graph";
import type { Edge, Know, Person } from "./types";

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
