import { describe, expect, it } from "vitest";
import { claimKey } from "../memory";
import {
  claimKeyOf, extensionState, facets, filterNetwork, groupGoals, isLead, leadGoal, NO_FILTER, ownerLabel, parseTags, unlinkedExtensionOwner,
  type CrmPerson, type GoalRun,
} from "./people";

const person = (name: string, over: Partial<CrmPerson> = {}): CrmPerson => ({
  personKey: name.toLowerCase(), name, wantToMeet: false, tags: [], source: "save", urls: [], handles: [], firstSeen: 1, lastSeen: 1, evidence: [], nudges: [], ...over,
});
const run = (runId: string, goal: string, createdAt: number, over: Partial<GoalRun> = {}): GoalRun => ({
  runId, goal, status: "completed", stage: "done", createdAt, replay: false, targets: [], tapped: 0, paths: 0, cards: [],
  stats: { pagesRead: 0, edgesVerified: 0, people: 0 }, ...over,
});
const root = (attrs: Record<string, string>) => ({ getAttribute: (n: string) => attrs[n] ?? null });

describe("owner keys", () => {
  it("match the server's claim keys exactly", () => {
    for (const c of ["https://github.com/itsmarsss", "github.com/ItsMarsss/", "https://www.linkedin.com/in/kennyxwu/", "+1 (555) 123-4567", "Kay@iCloud.com", "Kenny", "", "http://localhost"]) {
      expect(claimKeyOf(c)).toBe(claimKey(c));
    }
    expect(ownerLabel("web:github.com/itsmarsss")).toBe("github.com/itsmarsss");
    expect(ownerLabel("https://www.linkedin.com/in/kennyxwu/")).toBe("linkedin.com/in/kennyxwu");
  });
});

describe("extension", () => {
  it("reads the marks and offers its link only when it isn't hers yet", () => {
    expect(extensionState(root({}))).toEqual({ installed: false });
    const ext = extensionState(root({ "data-stanlead-extension": "0.3.0", "data-stanlead-linkedin": "on", "data-stanlead-owner": "set", "data-stanlead-owner-link": "https://www.linkedin.com/in/kennyxwu" }));
    expect(ext).toEqual({ installed: true, version: "0.3.0", linkedin: true, ownerSet: true, ownerLink: "https://www.linkedin.com/in/kennyxwu" });
    expect(unlinkedExtensionOwner(ext, "web:github.com/itsmarsss", [])).toBe("https://www.linkedin.com/in/kennyxwu");
    expect(unlinkedExtensionOwner(ext, "web:github.com/itsmarsss", ["web:linkedin.com/in/kennyxwu"])).toBeUndefined();
    expect(unlinkedExtensionOwner(ext, "web:linkedin.com/in/kennyxwu", [])).toBeUndefined();
    // An older extension sets no link: nothing to offer.
    expect(unlinkedExtensionOwner(extensionState(root({ "data-stanlead-extension": "0.2.0", "data-stanlead-owner": "set" })), "web:github.com/itsmarsss", [])).toBeUndefined();
  });
});

describe("goals", () => {
  it("groups runs of the same goal and files each group by its newest run", () => {
    const g = groupGoals([
      run("r1", "Get a chat with a PM at Shopify", 1),
      run("r2", "get a chat with a PM at Shopify!", 3, { status: "researching", stage: "active" }),
      run("r3", "Find casting producers at MrBeast", 2, { status: "failed", stage: "failed" }),
    ]);
    expect(g.active.map(x => [x.latest.runId, x.earlier.map(e => e.runId)])).toEqual([["r2", ["r1"]]]);
    expect(g.done).toEqual([]);
    expect(g.failed.map(x => x.goal)).toEqual(["Find casting producers at MrBeast"]);
  });
});

describe("leads and network", () => {
  const runs = [run("r1", "Find casting producers at MrBeast", 1, { targets: [{ name: "Tara Cole", fit: 0.8 }] })];

  it("a lead is wanted or an unconfirmed suggestion, and knows its goal", () => {
    expect(isLead(person("A", { wantToMeet: true }))).toBe(true);
    expect(isLead(person("B", { suggested: true }))).toBe(true);
    expect(isLead(person("C", { suggested: true, closeness: 1 }))).toBe(false);
    expect(leadGoal(person("Jo Park", { note: 'Smart Scout lead for "Find casting producers at MrBeast"' }), runs)).toEqual({ goal: "Find casting producers at MrBeast", runId: "r1" });
    expect(leadGoal(person("Tara Cole"), runs)).toEqual({ goal: "Find casting producers at MrBeast", runId: "r1" });
    expect(leadGoal(person("Nobody Here"), runs)).toBeUndefined();
  });

  it("filters by words, closeness, tag and source", () => {
    const ps = [person("Cole Ashworth", { org: "Shopify", closeness: 3, tags: ["pm"] }), person("Maya Lee", { headline: "PM at Glow Recipe", source: "linkedin", closeness: 1 }), person("Jo Park")];
    expect(filterNetwork(ps, { ...NO_FILTER, q: "shop" }).map(p => p.name)).toEqual(["Cole Ashworth"]);
    expect(filterNetwork(ps, { ...NO_FILTER, closeness: "none" }).map(p => p.name)).toEqual(["Jo Park"]);
    expect(filterNetwork(ps, { ...NO_FILTER, closeness: "1" }).map(p => p.name)).toEqual(["Maya Lee"]);
    expect(filterNetwork(ps, { ...NO_FILTER, tag: "PM" }).map(p => p.name)).toEqual(["Cole Ashworth"]);
    expect(filterNetwork(ps, { ...NO_FILTER, source: "linkedin" }).map(p => p.name)).toEqual(["Maya Lee"]);
    expect(facets(ps)).toEqual({ tags: ["pm"], sources: ["save", "linkedin"] });
    expect(parseTags(" pm, Waterloo ,PM,,")).toEqual(["pm", "Waterloo"]);
  });
});
