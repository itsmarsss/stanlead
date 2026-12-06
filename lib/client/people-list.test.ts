import { describe, expect, it } from "vitest";
import type { Edge, Person, Target } from "../types";
import { pathGraph, peopleRows } from "./people-list";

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
});

describe("pathGraph", () => {
  it("draws only tapped people, each to the targets they reach", () => {
    const edges: Record<string, Edge> = { e: { id: "e", from: "nina", to: "dev", relation: "collaborated", evidenceUrl: "u", evidenceQuote: "q", evidenceVia: "page", pageDate: "2025-01-01", confidence: 0.8, foundVia: [] } };
    const g = pathGraph(targets, near, edges, { nina: know("nina"), sam: know("sam"), zed: know("zed") });
    expect(g.known).toEqual([{ id: "nina", dIds: ["maya", "dev"] }, { id: "sam", dIds: ["maya", "dev"] }, { id: "zed", dIds: [] }]);
    expect(g.reached).toEqual(["maya", "dev"]);
  });
  it("a target you know yourself is a direct line", () => {
    const g = pathGraph(targets, near, {}, { dev: know("dev") });
    expect(g).toEqual({ known: [], direct: ["dev"], reached: ["dev"] });
  });
});
