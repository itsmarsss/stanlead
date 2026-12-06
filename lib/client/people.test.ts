import { describe, expect, it } from "vitest";
import { claimKey } from "../memory";
import {
  claimKeyOf, extensionElsewhere, extensionState, facets, filterNetwork, groupGoals, isLead, keyOf, leadGoal, NO_FILTER, ownerLabel, parseTags,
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
  it("reads the marks and flags its link only when it isn't hers", () => {
    expect(extensionState(root({}))).toEqual({ installed: false });
    const ext = extensionState(root({ "data-stanlead-extension": "0.3.0", "data-stanlead-linkedin": "on", "data-stanlead-owner": "set", "data-stanlead-owner-link": "https://www.linkedin.com/in/sample-person" }));
    expect(ext).toEqual({ installed: true, version: "0.3.0", linkedin: true, ownerSet: true, ownerLink: "https://www.linkedin.com/in/sample-person" });
    const phone = "sms:+15550100123";
    expect(extensionElsewhere(ext, phone, [])).toBe("https://www.linkedin.com/in/sample-person");
    // One of her profile's links, as the server's key or as a URL: hers.
    expect(extensionElsewhere(ext, phone, ["web:linkedin.com/in/sample-person"])).toBeUndefined();
    expect(extensionElsewhere(ext, phone, ["https://linkedin.com/in/sample-person/"])).toBeUndefined();
    // Signed in with her phone: hers.
    const extPhone = extensionState(root({ "data-stanlead-extension": "0.4.0", "data-stanlead-owner": "set", "data-stanlead-owner-link": "+1 555 010 0123" }));
    expect(extensionElsewhere(extPhone, phone, [])).toBeUndefined();
    expect(extensionElsewhere(ext, undefined, [])).toBeUndefined();
    // An older extension sets no link: nothing to say.
    expect(extensionElsewhere(extensionState(root({ "data-stanlead-extension": "0.2.0", "data-stanlead-owner": "set" })), phone, [])).toBeUndefined();
    expect(keyOf("WEB:github.com/you")).toBe("web:github.com/you");
    expect(keyOf("https://github.com/you")).toBe("web:github.com/you");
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
