import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PeopleIndex, applyMerge, indexFor, normHandle, normName, normOrg, sameOrg, slug } from "./people";
import { addMention } from "./steps/shared";
import { makeTestCtx } from "./testing/ctx";
import { RunHandle } from "./registry";
import { emptySnapshot } from "./testing/ctx";
import type { Edge, Mention, RunSnapshot } from "./types";

let n = 0;
const m = (name: string, more: Partial<Mention> = {}): Mention => ({ mid: `m${n++}`, name, url: `https://p.example/${n}`, quote: "q", ...more });
const snap = (): RunSnapshot => emptySnapshot({ name: "Kay Brooks", links: [] }, "a skincare brand deal");
const edge = (id: string, from: string, to: string): Edge => ({
  id, from, to, relation: "collaborated", evidenceUrl: "https://e.example", evidenceQuote: "quote quote quote quote",
  evidenceVia: "page", pageDate: "unknown", confidence: 0.8, foundVia: [],
});

describe("normalisers", () => {
  it("normName drops titles, suffixes, middle names and initials", () => {
    expect(normName("Dr. Maya J. Lee, PhD")).toBe("maya lee");
    expect(normName("Mary Jane Watson")).toBe("mary watson");
    expect(normName("Zoë O'Brien Jr.")).toBe("zoe obrien");
    expect(normName("Maya L.")).toBe("maya");
  });
  it("normOrg and normHandle", () => {
    expect(normOrg("The Glow Recipe Group, Inc.")).toBe("glow recipe");
    expect(normOrg("Lumen Skin Labs")).toBe("lumen skin");
    expect(normHandle("@KayBeauty")).toBe("kaybeauty");
    expect(slug("Glow Recipe!")).toBe("glow-recipe");
  });
});

describe("PeopleIndex.add", () => {
  it("gives deterministic ids with -2, -3 on collisions", () => {
    const ids = () => {
      const ix = new PeopleIndex(snap());
      return [ix.add(m("Maya Lee", { org: "Glow Recipe" })).id, ix.add(m("Jordan Park")).id,
        ix.add(m("Maya Lee", { org: "Glow Recipe", handle: "@other" })).id];
    };
    expect(ids()).toEqual(ids());
    expect(ids()).toEqual(["maya-lee@glow-recipe", "jordan-park@x", "maya-lee@glow-recipe"]);
    const s = snap();
    s.people["maya-lee@glow-recipe"] = { id: "maya-lee@glow-recipe", name: "Someone Else", aliases: [], handles: [], urls: [] };
    s.people["maya-lee@glow-recipe-2"] = { id: "maya-lee@glow-recipe-2", name: "Another", aliases: [], handles: [], urls: [] };
    expect(new PeopleIndex(s).add(m("Maya Lee", { org: "Glow Recipe" })).id).toBe("maya-lee@glow-recipe-3");
  });

  it("matches name + org, and a name when one side has no org", () => {
    const ix = new PeopleIndex(snap());
    const a = ix.add(m("Maya Lee", { org: "Glow Recipe Inc.", role: "Creator Partnerships" }));
    expect(a.isNew).toBe(true);
    expect(ix.add(m("maya lee", { org: "Glow Recipe" }))).toEqual({ id: a.id, isNew: false });
    expect(ix.add(m("Maya Lee"))).toEqual({ id: a.id, isNew: false });
    expect(ix.get(a.id)).toMatchObject({ headline: "Creator Partnerships", org: "Glow Recipe Inc." });
    expect(ix.get(a.id)!.urls).toHaveLength(3);
  });

  it("keeps two John Smiths at different orgs apart", () => {
    const ix = new PeopleIndex(snap());
    const a = ix.add(m("John Smith", { org: "Acme" }));
    const b = ix.add(m("John Smith", { org: "Globex" }));
    expect(a.id).not.toBe(b.id);
    expect(ix.add(m("John Smith")).isNew).toBe(true);   // ambiguous: two people with that name
  });

  it("resolves @kaybeauty to A's seed", () => {
    const s = snap();
    const ix = new PeopleIndex(s);
    ix.seed({ id: "a", name: "Kay Brooks", aliases: ["Kay Beauty"], handles: ["kaybeauty"] });
    expect(ix.add(m("Kay", { handle: "@kaybeauty" }))).toEqual({ id: "a", isNew: false });
    expect(ix.add(m("@kaybeauty"))).toEqual({ id: "a", isNew: false });
    expect(ix.add(m("Kay Beauty", { org: "YouTube" }))).toEqual({ id: "a", isNew: false });
    expect(s.people.a.handles).toEqual(["@kaybeauty"]);
  });

  it("does not resolve to a seed with a different known org", () => {
    const ix = new PeopleIndex(snap());
    ix.seed({ id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], org: "Glow Recipe" });
    ix.add(m("Maya Lee", { org: "Topicals" }));
    expect(ix.add(m("Maya Lee", { org: "Topicals" })).id).toBe("maya-lee@topicals");
  });

  it("reports a merge when a handle links two existing people", () => {
    const ix = new PeopleIndex(snap());
    const jordan = ix.add(m("Jordan Park", { org: "Glow Recipe" }));
    const jp = ix.add(m("JP Beauty", { handle: "@jpbeauty" }));
    const r = ix.add(m("Jordan Park", { org: "Glow Recipe", handle: "@jpbeauty" }));
    expect(r.merged).toBeDefined();
    expect(new Set([r.merged!.into, ...r.merged!.from])).toEqual(new Set([jordan.id, jp.id]));
    expect(r.id).toBe(r.merged!.into);
    const kept = ix.get(r.id)!;
    expect(kept.handles).toContain("@jpbeauty");
    expect([kept.name, ...kept.aliases]).toEqual(expect.arrayContaining(["Jordan Park", "JP Beauty"]));
    expect(ix.get(r.merged!.from[0])).toBeUndefined();
  });
});

describe("finalPass", () => {
  it('merges "Maya L." into "Maya Lee" at the same org', () => {
    const ix = new PeopleIndex(snap());
    const full = ix.add(m("Maya Lee", { org: "Glow Recipe" }));
    const short = ix.add(m("Maya L.", { org: "Glow Recipe" }));
    expect(short.id).not.toBe(full.id);
    expect(ix.finalPass()).toEqual([{ into: full.id, from: [short.id] }]);
    expect(ix.get(full.id)!.aliases).toContain("Maya L.");
  });

  it("does nothing when the org differs or two people fit", () => {
    const ix = new PeopleIndex(snap());
    ix.add(m("Maya Lee", { org: "Glow Recipe" }));
    ix.add(m("Maya Lin", { org: "Glow Recipe" }));
    ix.add(m("Maya L.", { org: "Glow Recipe" }));
    ix.add(m("Dev R.", { org: "Topicals" }));
    ix.add(m("Dev Rao", { org: "Lumen" }));
    expect(ix.finalPass()).toEqual([]);
  });
});

describe("applyMerge", () => {
  it("moves a tap and upgrades an org-ring entry to linked", () => {
    const s = snap();
    const ix = new PeopleIndex(s);
    const d = "maya-lee@glow-recipe";
    ix.seed({ id: d, name: "Maya Lee", aliases: [], handles: [], org: "Glow Recipe" });
    s.targets = [{ person: s.people[d], fit: 0.9, fitReason: "r", sourceUrl: "u", sourceQuote: "q", named: false }];
    const keep = ix.add(m("Priya Shah", { org: "Glow Recipe" })).id;
    const dup = ix.add(m("P. Shah", { org: "Glow", handle: "@priya" })).id;
    s.near[d] = [{ personId: keep, ring: "org" }, { personId: dup, ring: "linked" }];
    s.edges = [edge("e1", d, dup), edge("e2", keep, dup)];
    s.knows[dup] = { personId: dup, closeness: 2, at: 5 };
    s.aLinked[dup] = "e9";
    s.suggested[dup] = [{ dId: d, edgeId: "e9" }];
    s.parsedNotes[dup] = { closenessAdjust: 0, sharedContext: "x", lastContact: "recent", willingToAsk: true, hash: "h" };
    s.dismissed = [dup];
    s.focusD = d;

    applyMerge(s, keep, [dup]);
    expect(s.knows).toEqual({ [keep]: { personId: keep, closeness: 2, at: 5 } });
    expect(s.near[d]).toEqual([{ personId: keep, ring: "linked" }]);
    expect(s.edges).toEqual([edge("e1", d, keep)]);           // the self edge is dropped
    expect(s.aLinked).toEqual({ [keep]: "e9" });
    expect(s.suggested).toEqual({ [keep]: [{ dId: d, edgeId: "e9" }] });
    expect(Object.keys(s.parsedNotes)).toEqual([keep]);
    expect(s.dismissed).toEqual([keep]);
    expect(s.people[dup]).toBeUndefined();
    expect(s.people[keep].handles).toContain("@priya");
    expect(s.focusD).toBe(d);
  });

  it("remaps a merged target, its near list and focusD", () => {
    const s = snap();
    const keep = "maya-lee@glow-recipe", dup = "maya-l@glow-recipe";
    for (const [id, name] of [[keep, "Maya Lee"], [dup, "Maya L."]]) s.people[id] = { id, name, aliases: [], handles: [], urls: [], org: "Glow Recipe" };
    s.people.p = { id: "p", name: "Priya Shah", aliases: [], handles: [], urls: [] };
    s.targets = [keep, dup].map(id => ({ person: s.people[id], fit: 0.9, fitReason: "r", sourceUrl: "u", sourceQuote: "q", named: false }));
    s.near = { [dup]: [{ personId: "p", ring: "org" }] };
    s.hooks = { [dup]: [{ hook: "h", url: "u", date: "unknown" }] };
    const place = { name: "Creator Week 2025", type: "event" as const, quote: "q", url: "u" };
    s.places = { found: { [dup]: [place] }, shared: [{ personId: dup, place: { name: place.name, type: "event" }, aQuote: "a", theirQuote: "q", urls: ["ua", "u"] }] };
    s.focusD = dup;
    applyMerge(s, keep, [dup]);
    expect(Object.keys(s.places.found)).toEqual([keep]);
    expect(s.places.shared.map(x => x.personId)).toEqual([keep]);
    expect(s.targets.map(t => t.person.id)).toEqual([keep]);
    expect(s.near).toEqual({ [keep]: [{ personId: "p", ring: "org" }] });
    expect(Object.keys(s.hooks)).toEqual([keep]);
    expect(s.focusD).toBe(keep);
  });
});

describe("indexFor", () => {
  it("is one index per run, rebuilt from the snapshot with A and the targets as seeds", () => {
    const s = snap();
    s.people.a.handles = ["@kaybeauty"];
    const d = { id: "dev-rao@topicals", name: "Dev Rao", aliases: [], handles: [], urls: [], org: "Topicals" };
    s.people[d.id] = d;
    s.targets = [{ person: d, fit: 0.8, fitReason: "r", sourceUrl: "u", sourceQuote: "q", named: false }];
    const h = new RunHandle(s);
    expect(indexFor(h)).toBe(indexFor(h));
    expect(indexFor(h).add(m("Kay", { handle: "@KayBeauty" })).id).toBe("a");
    expect(indexFor(h).add(m("Dev Rao")).id).toBe(d.id);
  });
});

it("the module is pure (no network, database or Next imports)", () => {
  const src = readFileSync(new URL("./people.ts", import.meta.url), "utf8");
  const imports = [...src.matchAll(/^import (type )?.* from "(.+)";$/gm)];
  expect(imports.every(i => i[1] === "type " && (i[2] === "./registry" || i[2] === "./types"))).toBe(true);
});

describe("same person under two ids (rule 2b, live run Dec 5)", () => {
  it("sameOrg: equal, space-insensitive, or one org's words starting the other's", () => {
    expect(sameOrg("Tiller", "Tiller Digital")).toBe(true);
    expect(sameOrg("TillerDigital", "Tiller Digital Inc.")).toBe(true);
    expect(sameOrg("Digital", "Tiller Digital")).toBe(false);
    expect(sameOrg("Meta", "Metabase")).toBe(false);
    expect(sameOrg("Tiller", "Acme")).toBe(false);
  });

  it("resolves Tiller and Tiller Digital to one person, but not a namesake at an unrelated org", () => {
    const ix = new PeopleIndex(snap());
    const a = ix.add(m("Brandon Nickerson", { org: "Tiller" }));
    const b = ix.add(m("Brandon Nickerson", { org: "Tiller Digital" }));
    expect(b).toMatchObject({ id: a.id, isNew: false });
    expect(b.merged).toBeUndefined();
    const other = ix.add(m("Brandon Nickerson", { org: "Acme Foods" }));
    expect(other.isNew).toBe(true);
    expect(other.id).not.toBe(a.id);
  });

  it("matches a namesake at another org by a shared url or a headline naming the org", () => {
    const ix = new PeopleIndex(snap());
    const a = ix.add(m("Brandon Nickerson", { org: "Tiller", url: "https://tiller.example/team" }));
    expect(ix.add(m("Brandon Nickerson", { org: "Northwind", url: "https://tiller.example/team" })).id).toBe(a.id);
    expect(ix.add(m("Brandon Nickerson", { org: "Northwind", role: "Strategist at Tiller" })).id).toBe(a.id);
  });

  it("merges two existing ids once a later mention ties them, and emits people.merged", () => {
    const { ctx, events } = makeTestCtx({ goal: "agency intro" }, { step: "orbit" });
    const tiller = addMention(ctx, { name: "Brandon Nickerson", org: "Tiller", url: "https://a.example", quote: "q" }).id;
    const north = addMention(ctx, { name: "Brandon Nickerson", org: "Northwind", url: "https://b.example", quote: "q" }).id;
    expect(north).not.toBe(tiller);                                     // namesakes so far
    ctx.snap.near["d1"] = [{ personId: north, ring: "linked" }];
    ctx.snap.edges.push(edge("e1", "d1", north));
    const r = addMention(ctx, { name: "Brandon Nickerson", org: "Northwind", role: "Partner, Tiller Digital", url: "https://c.example", quote: "q" });
    const merged = events.filter(e => e.type === "people.merged");
    expect(merged).toHaveLength(1);
    expect(new Set([merged[0].type === "people.merged" && merged[0].into, ...(merged[0].type === "people.merged" ? merged[0].from : [])])).toEqual(new Set([tiller, north]));
    expect(Object.keys(ctx.snap.people).filter(id => id.startsWith("brandon"))).toEqual([r.id]);
    expect(ctx.snap.edges[0].to).toBe(r.id);
    expect(ctx.snap.near["d1"]).toEqual([{ personId: r.id, ring: "linked" }]);
  });

  it("never merges two seeds, and a seed's org prefix still matches", () => {
    const s = snap();
    const ix = new PeopleIndex(s);
    ix.seed({ id: "d1", name: "Brandon Nickerson", aliases: [], handles: [], org: "Tiller Digital" });
    expect(ix.add(m("Brandon Nickerson", { org: "Tiller" })).id).toBe("d1");
    expect(ix.add(m("Brandon Nickerson", { org: "Acme Foods" })).id).not.toBe("d1");
  });
});
