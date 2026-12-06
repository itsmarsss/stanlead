import { describe, expect, it } from "vitest";
import type { Path, Edge, Person, Target } from "../types";
import { pathGraph, peopleRows, shownPaths } from "./people-list";

const person = (id: string): Person => ({ id, name: id, aliases: [], handles: [], urls: [] });
const target = (id: string): Target => ({ person: person(id), fit: 0.9, fitReason: "", sourceUrl: "https://x.example", sourceQuote: "q", named: true });
const targets = [target("maya"), target("dev")];
const near = {
  maya: [{ personId: "nina", ring: "org" as const }, { personId: "jordan", ring: "linked" as const }, { personId: "sam", ring: "org" as const }],
  dev: [{ personId: "sam", ring: "linked" as const }, { personId: "dev", ring: "linked" as const }],
};
const know = (id: string) => ({ personId: id, closeness: 2 as const, at: 1 });

describe("peopleRows", () => {
  it("lists everyone once across targets: suggested, then linked, then org", () => {
    const rows = peopleRows(targets, near, { jordan: [{ dId: "maya", edgeId: "e" }] }, {}, {});
    expect(rows.map(r => r.id)).toEqual(["jordan", "sam", "nina"]);
    expect(rows.find(r => r.id === "sam")).toMatchObject({ ring: "linked", dIds: ["maya", "dev"] });
    expect(rows[0].suggested).toBe(true);
  });
  it("never lists a target as a person, honours dismissals and filters by target", () => {
    const rows = peopleRows(targets, near, { jordan: [{ dId: "maya", edgeId: "e" }] }, { jordan: true }, { nina: know("nina") });
    expect(rows.map(r => r.id)).not.toContain("dev");
    expect(rows.find(r => r.id === "jordan")?.suggested).toBe(false);
    expect(rows.find(r => r.id === "nina")?.known).toBe(true);
    expect(peopleRows(targets, near, {}, {}, {}, "dev").map(r => r.id)).toEqual(["sam"]);
  });
  it("lists everyone else the research found last, never you or a target", () => {
    const people = { a: 1, maya: 1, nina: 1, lena: 1 };
    const rows = peopleRows(targets, near, {}, {}, {}, undefined, people);
    expect(rows.map(r => r.id)).toEqual(["sam", "jordan", "nina", "lena"]);
    expect(rows.at(-1)).toMatchObject({ ring: "found", dIds: [] });
    expect(peopleRows(targets, near, {}, {}, {}, "maya", people).map(r => r.id)).not.toContain("lena");
  });
});

describe("pathGraph", () => {
  it("draws only tapped people, each to the targets they reach", () => {
    const edges: Record<string, Edge> = { e: { id: "e", from: "nina", to: "dev", relation: "collaborated", evidenceUrl: "u", evidenceQuote: "q", evidenceVia: "page", pageDate: "2025-01-01", confidence: 0.8, foundVia: [] } };
    const g = pathGraph(targets, near, edges, { nina: know("nina"), sam: know("sam"), zed: know("zed") });
    expect(g.known).toEqual([{ id: "nina", dIds: ["maya", "dev"], sure: ["dev"] }, { id: "sam", dIds: ["maya", "dev"], sure: ["dev"] }, { id: "zed", dIds: [], sure: [] }]);
    expect(g.reached).toEqual(["maya", "dev"]);
  });
  it("solid only for a verified link; a same-company link or a company path alone is dashed", () => {
    const company = { id: "p1", kind: "company", nodes: ["a", "ricky", "john"] } as unknown as Path;
    const ts = [target("john"), target("alyssa")];
    const g = pathGraph(ts, { alyssa: [{ personId: "ricky", ring: "org" }] }, {}, { ricky: know("ricky") }, [company]);
    // John is reached through the ranked company path even with no orbit entry; neither line is verified.
    expect(g.known).toEqual([{ id: "ricky", dIds: ["john", "alyssa"], sure: [] }]);
    expect(g.reached).toEqual(["john", "alyssa"]);
  });
  it("a tapped colleague of a target is a dashed link before ranking, from the full person records", () => {
    const ts = [target("john")];   // the target's own copy has no org
    const people = { john: { ...person("john"), org: "Stan" }, ricky: { ...person("ricky"), org: "Stan" } };
    const g = pathGraph(ts, {}, {}, { ricky: know("ricky") }, [], people);
    expect(g.known).toEqual([{ id: "ricky", dIds: ["john"], sure: [] }]);
  });
  it("a target you know yourself is a direct line", () => {
    const g = pathGraph(targets, near, {}, { dev: know("dev") });
    expect(g).toEqual({ known: [], direct: ["dev"], reached: ["dev"] });
  });
});

describe("shownPaths", () => {
  const path = (id: string, nodes: string[], kind: "known" | "intro" = "intro") => ({ id, nodes, kind }) as unknown as import("../types").Path;
  it("shows the best 3, plus the best path through anyone tapped who isn't in them", () => {
    const ps = [path("p1", ["a", "jordan", "maya"]), path("p2", ["a", "sam", "dev"]), path("p3", ["a", "jordan", "dev"]),
      path("p4", ["a", "sam", "lena"]), path("p5", ["a", "nina", "maya"]), path("p6", ["a", "nina", "dev"]), path("p7", ["a", "lena"], "known")];
    expect(shownPaths(ps).map(p => p.id)).toEqual(["p1", "p2", "p3", "p5", "p7"]);
    expect(shownPaths(ps.slice(0, 2)).map(p => p.id)).toEqual(["p1", "p2"]);
  });
});
