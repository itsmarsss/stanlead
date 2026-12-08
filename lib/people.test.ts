import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PeopleIndex, applyMerge, indexFor, isPersonName, normHandle, normName, normOrg, profileKey, sameOrg, sameProfile, slug, splitName } from "./people";
import { addMention } from "./steps/shared";
import { exactCounts } from "./graph";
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
  it("gives deterministic ids: the name, then name@org and -2, -3 for namesakes", () => {
    const ids = () => {
      const ix = new PeopleIndex(snap());
      return [ix.add(m("Maya Lee", { org: "Glow Recipe" })).id, ix.add(m("Jordan Park")).id,
        ix.add(m("Maya Lee", { org: "Glow Recipe", handle: "@other" })).id];
    };
    expect(ids()).toEqual(ids());
    expect(ids()).toEqual(["maya-lee", "jordan-park", "maya-lee"]);
    const s = snap();
    for (const id of ["maya-lee", "maya-lee@glow-recipe", "maya-lee@glow-recipe-2"]) s.people[id] = { id, name: "Someone Else", aliases: [], handles: [], urls: [] };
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
    expect(ix.add(m("Maya Lee", { org: "Topicals" })).id).toBe("maya-lee");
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
  // Types, plus the in-memory profile-photo lookup (itself pure: search-result metadata, no fetch).
  expect(imports.every(i => (i[1] === "type " && (i[2] === "./registry" || i[2] === "./types")) || (!i[1] && i[2] === "./profile-photos"))).toBe(true);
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

describe("stable ids and org-less merges (rule 2c, live runs Dec 5-6)", () => {
  const perms = <T,>(a: T[]): T[][] => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
  const person = (id: string, name: string, org?: string, url = `https://${id}.example`) => ({ id, name, aliases: [], handles: [], urls: [url], ...(org ? { org } : {}) });

  // The live mentions: Frank with and without an org (c2 vs c3), Brandon at Tiller and Tiller Digital.
  const LIVE: Omit<Mention, "mid">[] = [
    { name: "Frank Spadafora", url: "https://linkedin.com/in/celine-gouvin", quote: "q" },
    { name: "Frank Spadafora", org: "In Good Company Podcast", url: "https://www.linkedin.com/in/celine-gouvin", quote: "q" },
    { name: "Frank Spadafora", role: "Host at In Good Company", url: "https://x.example/1", quote: "q" },
    { name: "Brandon Nickerson", org: "Tiller", url: "https://a.example", quote: "q" },
    { name: "Brandon Nickerson", org: "Tiller Digital", url: "https://b.example", quote: "q" },
    { name: "Brandon Nickerson", url: "https://c.example", quote: "q" },
  ];

  it("gives the same people, ids and orgs whatever order the mentions arrive in", () => {
    const outcomes = new Set<string>();
    for (const order of perms(LIVE)) {
      const s = snap();
      const ix = new PeopleIndex(s);
      order.forEach((x, i) => ix.add({ mid: `s${i}`, ...x }));
      outcomes.add(Object.values(s.people).filter(p => p.id !== "a").map(p => `${p.id}:${p.org ?? "-"}`).sort().join(" "));
    }
    expect([...outcomes]).toEqual(["brandon-nickerson:Tiller Digital frank-spadafora:In Good Company Podcast"]);
  });

  it("keeps the original id when an org-less person later gets an org", () => {
    const s = snap();
    s.people["frank-spadafora@x"] = person("frank-spadafora@x", "Frank Spadafora");   // a snapshot from before
    const ix = new PeopleIndex(s);
    const r = ix.add(m("Frank Spadafora", { org: "In Good Company Podcast" }));
    expect(r).toEqual({ id: "frank-spadafora@x", isNew: false });
    expect(s.people["frank-spadafora@x"].org).toBe("In Good Company Podcast");
    expect(Object.keys(s.people)).toEqual(["a", "frank-spadafora@x"]);
  });

  it("merges an @x id into the same name with an org, and emits people.merged", () => {
    const { ctx, events } = makeTestCtx({ goal: "skincare deal" }, { step: "orbit" });
    ctx.snap.people["frank-spadafora@x"] = person("frank-spadafora@x", "Frank Spadafora");
    ctx.snap.people["frank-spadafora@in-good-company-podcast"] = person("frank-spadafora@in-good-company-podcast", "Frank Spadafora", "In Good Company Podcast");
    ctx.snap.edges.push(edge("e1", "d1", "frank-spadafora@x"), edge("e2", "d1", "frank-spadafora@in-good-company-podcast"));
    const r = addMention(ctx, { name: "Frank Spadafora", url: "https://p.example/frank", quote: "q" });
    const merged = events.filter((e): e is Extract<typeof e, { type: "people.merged" }> => e.type === "people.merged");
    expect(merged).toHaveLength(1);
    expect(new Set([merged[0].into, ...merged[0].from])).toEqual(new Set(["frank-spadafora@x", "frank-spadafora@in-good-company-podcast"]));
    expect(Object.keys(ctx.snap.people).filter(id => id.startsWith("frank"))).toEqual([r.id]);
    expect(ctx.snap.people[r.id].org).toBe("In Good Company Podcast");
    expect(ctx.snap.edges.every(e => e.to === r.id)).toBe(true);
  });

  it("merges Brandon at Tiller and Tiller Digital from a snapshot when he's mentioned again", () => {
    const { ctx, events } = makeTestCtx({ goal: "agency intro" }, { step: "orbit" });
    ctx.snap.people["brandon-nickerson@tiller"] = person("brandon-nickerson@tiller", "Brandon Nickerson", "Tiller");
    ctx.snap.people["brandon-nickerson@tiller-digital"] = person("brandon-nickerson@tiller-digital", "Brandon Nickerson", "Tiller Digital");
    addMention(ctx, { name: "Brandon Nickerson", org: "Tiller", url: "https://a.example/2", quote: "q" });
    expect(events.filter(e => e.type === "people.merged")).toHaveLength(1);
    expect(Object.keys(ctx.snap.people).filter(id => id.startsWith("brandon"))).toHaveLength(1);
  });

  it("finalPass merges two ids for one person that no later mention tied", () => {
    const s = snap();
    s.people["frank-spadafora@x"] = person("frank-spadafora@x", "Frank Spadafora");
    s.people["frank-spadafora@in-good-company-podcast"] = person("frank-spadafora@in-good-company-podcast", "Frank Spadafora", "In Good Company Podcast");
    s.people["brandon-nickerson@tiller"] = person("brandon-nickerson@tiller", "Brandon Nickerson", "Tiller");
    s.people["brandon-nickerson@tiller-digital"] = person("brandon-nickerson@tiller-digital", "Brandon Nickerson", "Tiller Digital");
    const merges = new PeopleIndex(s).finalPass();
    expect(merges).toHaveLength(2);
    expect(Object.keys(s.people).sort()).toEqual(["a", "brandon-nickerson@tiller", "frank-spadafora@in-good-company-podcast"]);
    expect(s.people["brandon-nickerson@tiller"].org).toBe("Tiller Digital");
  });

  it("leaves an org-less name alone when it fits namesakes at two orgs, or its headline names another org", () => {
    const s = snap();
    s.people["frank-spadafora@x"] = person("frank-spadafora@x", "Frank Spadafora");
    s.people["frank-spadafora@igc"] = person("frank-spadafora@igc", "Frank Spadafora", "In Good Company Podcast");
    s.people["frank-spadafora@acme"] = person("frank-spadafora@acme", "Frank Spadafora", "Acme Foods");
    expect(new PeopleIndex(s).finalPass()).toEqual([]);
    const ix = new PeopleIndex(snap());
    const igc = ix.add(m("Frank Spadafora", { org: "In Good Company Podcast" }));
    const other = ix.add(m("Frank Spadafora", { role: "Sales lead at Acme Foods" }));
    expect(other.isNew).toBe(true);
    expect(other.id).toBe("frank-spadafora@x");
    expect(ix.finalPass()).toEqual([]);
    expect(ix.add(m("Frank Spadafora", { role: "Host at In Good Company" })).id).toBe(igc.id);
  });
});

// Live round 4 (Dec 6): ids dr-michael-hoffman and selin-jessa-phd (D43 follow-up 2).
describe("honorifics and credentials (live round 4)", () => {
  it("splitName strips a leading honorific (kept apart) and trailing credentials", () => {
    expect(splitName("Dr. Michael Hoffman")).toEqual({ name: "Michael Hoffman", honorific: "Dr." });
    expect(splitName("Selin Jessa, PhD")).toEqual({ name: "Selin Jessa" });
    expect(splitName("prof Jane Roe MBA")).toEqual({ name: "Jane Roe", honorific: "Prof." });
    expect(splitName("Douglas Lui, CPA, CA")).toEqual({ name: "Douglas Lui" });
    expect(splitName("Elia Afanasiev, MSc")).toEqual({ name: "Elia Afanasiev" });
    expect(splitName("Martin Luther King, Jr.")).toEqual({ name: "Martin Luther King, Jr." });   // generational suffix stays
    expect(splitName("Dr.")).toEqual({ name: "Dr." });                                           // never strips to nothing
    expect(normName("Selin Jessa, PhD")).toBe("selin jessa");
    expect(normName("Marcello Gortana, MBA")).toBe("marcello gortana");
  });

  it("mints the id and display name without them, keeps the honorific, and merges the bare spelling", () => {
    const s = snap();
    const ix = new PeopleIndex(s);
    const h = ix.add(m("Dr. Michael Hoffman", { org: "Princess Margaret Cancer Centre" }));
    expect(h.id).toBe("michael-hoffman");
    expect(s.people[h.id]).toMatchObject({ name: "Michael Hoffman", honorific: "Dr.", aliases: [] });
    expect(ix.add(m("Michael Hoffman", { org: "Princess Margaret Cancer Centre" })).id).toBe(h.id);
    const j = ix.add(m("Selin Jessa, PhD"));
    expect(j.id).toBe("selin-jessa");
    expect(s.people[j.id].name).toBe("Selin Jessa");
    expect(s.people[j.id].honorific).toBeUndefined();
    ix.add(m("Dr. Selin Jessa"));
    expect(s.people[j.id]).toMatchObject({ honorific: "Dr.", aliases: [] });
  });
});

describe("one id per person, targets included (live round 5)", () => {
  const target = (ctx: ReturnType<typeof makeTestCtx>["ctx"], id: string, name: string, org: string, urls: string[] = []) => {
    const person = { id, name, aliases: [], handles: [], urls, headline: "Podcast Host", org };
    ctx.snap.people[id] = person;
    ctx.snap.targets.push({ person, fit: 0.7, fitReason: "r", sourceUrl: urls[0] ?? "https://themindspa.ca", sourceQuote: "q", named: false });
    indexFor(ctx.run).seed({ id, name, aliases: [], handles: [], org });
  };
  const link = (ctx: ReturnType<typeof makeTestCtx>["ctx"], d: string, pid: string) => {
    (ctx.snap.near[d] ??= []).push({ personId: pid, ring: "linked" });
    ctx.snap.edges.push(edge(`e_${d}_${pid}`, d, pid));
  };

  it("a co-host target named in the other target's orbit is that target, not tina-wilston@org", () => {
    const { ctx } = makeTestCtx({ goal: "nervous system podcast" }, { step: "orbit" });
    target(ctx, "michelle-massunken", "Michelle Massunken", "The MindSpa Podcast");
    target(ctx, "tina-wilston", "Tina Wilston", "The MindSpa Podcast");
    const tina = addMention(ctx, { name: "Tina Wilston", org: "MindSpa Mental Health Centre", url: "https://themindspa.ca/about", quote: "q" });
    const michelle = addMention(ctx, { name: "Michelle Massunken", org: "MindSpa Mental Health Centre", url: "https://themindspa.ca/about", quote: "q" });
    expect(tina).toEqual({ id: "tina-wilston", isNew: false });
    expect(michelle).toEqual({ id: "michelle-massunken", isNew: false });
    expect(ctx.snap.people["michelle-massunken"].org).toBe("The MindSpa Podcast");     // a seed's org stays
    link(ctx, "michelle-massunken", tina.id);
    link(ctx, "tina-wilston", michelle.id);
    expect(Object.keys(ctx.snap.people).sort()).toEqual(["a", "michelle-massunken", "tina-wilston"]);
    expect(exactCounts(ctx.snap).people).toBe(0);
    // A namesake at an unrelated org is still someone else.
    expect(addMention(ctx, { name: "Tina Wilston", org: "Acme Foods", url: "https://acme.example", quote: "q" }).id).not.toBe("tina-wilston");
  });

  it("merges a copy of a target already in the snapshot (people.merged), and counts one person", () => {
    const { ctx, events } = makeTestCtx({ goal: "nervous system podcast" }, { step: "orbit" });
    target(ctx, "michelle-massunken", "Michelle Massunken", "The MindSpa Podcast");
    target(ctx, "tina-wilston", "Tina Wilston", "The MindSpa Podcast");
    const copy = "tina-wilston@mindspa-mental-health-centre";
    ctx.snap.people[copy] = { id: copy, name: "Tina Wilston", aliases: [], handles: [], urls: ["https://themindspa.ca/about"], org: "MindSpa Mental Health Centre" };
    link(ctx, "michelle-massunken", copy);
    link(ctx, "michelle-massunken", "farid-yaghini");
    expect(exactCounts(ctx.snap).people).toBe(2);
    const merges = indexFor(ctx.run).finalPass();
    for (const mg of merges) { applyMerge(ctx.snap, mg.into, mg.from); ctx.run.emit({ type: "people.merged", ...mg }); }
    expect(merges).toEqual([{ into: "tina-wilston", from: [copy] }]);
    expect(events.filter(e => e.type === "people.merged")).toHaveLength(1);
    expect(ctx.snap.near["michelle-massunken"]).toContainEqual({ personId: "tina-wilston", ring: "linked" });
    expect(exactCounts(ctx.snap).people).toBe(1);
  });

  it("'my co-host Tina Wilston and I' on Michelle's own post is Michelle, not a new Michelle Antwi", () => {
    const { ctx } = makeTestCtx({ goal: "nervous system podcast" }, { step: "orbit" });
    target(ctx, "michelle-massunken", "Michelle Massunken", "The MindSpa Podcast");
    target(ctx, "tina-wilston", "Tina Wilston", "The MindSpa Podcast");
    const url = "https://linkedin.com/in/michelle-massunken-msw-rsw";
    const quote = "On the latest episode of The MindSpa Podcast, my co-host Tina Wilston and I talked about burnout.";
    expect(addMention(ctx, { name: "Michelle Antwi", url, quote })).toEqual({ id: "michelle-massunken", isNew: false });
    expect(ctx.snap.people["michelle-antwi"]).toBeUndefined();
    // Not first person, or the surname is in the quote, or not her page: a real other person.
    expect(addMention(ctx, { name: "Michelle Obama", url, quote: "I loved Michelle Obama's memoir." }).isNew).toBe(true);
    expect(addMention(ctx, { name: "Michelle Lee", url, quote: "Tina Wilston and Michelle talked." }).isNew).toBe(true);
    expect(addMention(ctx, { name: "Michelle Kwan", url: "https://linkedin.com/in/someone-else", quote })).toMatchObject({ isNew: true });
  });

  it("Romeo Martin Rosales at Solvera Studio and at Higher Ground Studio is one person", () => {
    const { ctx } = makeTestCtx({ goal: "agency" }, { step: "orbit" });
    target(ctx, "armando-ascione", "Armando Ascione", "Solvera Studio");
    const a = addMention(ctx, { name: "Romeo Martin Rosales", role: "Webflow intern", org: "Solvera Studio", url: "https://linkedin.com/in/mariamanila", quote: "q" });
    const b = addMention(ctx, { name: "Romeo Martin Rosales", role: "Webflow Designer Intern", org: "Higher Ground Studio",
      url: "https://www.linkedin.com/posts/armandoascione_excited-to-officially-welcome-romeo-martin-activity-7330531179886022657-ch1Y", quote: "q" });
    expect(a.id).toBe("romeo-martin-rosales");
    expect(b).toEqual({ id: a.id, isNew: false });
    link(ctx, "armando-ascione", a.id);
    link(ctx, "armando-ascione", b.id);
    expect(exactCounts(ctx.snap).people).toBe(1);
    // Two words in common is not enough: John Smith at two orgs stays two people.
    expect(addMention(ctx, { name: "John Smith", org: "Acme", url: "https://1.example", quote: "q" }).id)
      .not.toBe(addMention(ctx, { name: "John Smith", org: "Globex", url: "https://2.example", quote: "q" }).id);
    expect(addMention(ctx, { name: "Romeo Rosales", org: "Globex", url: "https://3.example", quote: "q" }).id).not.toBe(a.id);
  });

  it("Jüri Reimand at OICR and at the Ontario Institute for Cancer Research is one candidate", () => {
    expect(sameOrg("OICR and University of Toronto", "Ontario Institute for Cancer Research")).toBe(true);
    expect(sameOrg("OICR", "Ontario Institute for Cancer Research")).toBe(true);
    expect(sameOrg("University of Toronto", "Ontario Institute for Cancer Research")).toBe(false);
    expect(normName("Jüri Reimand")).toBe(normName("Juri Reimand"));
    const { ctx } = makeTestCtx({ goal: "mentor" }, { step: "targets" });
    const a = addMention(ctx, { name: "Jüri Reimand", role: "Principal Investigator", org: "OICR and University of Toronto", url: "https://reimandlab.org", quote: "q" });
    const b = addMention(ctx, { name: "Dr. Juri Reimand", role: "Principal Investigator II, Computational Biology", org: "Ontario Institute for Cancer Research", url: "https://oicr.on.ca/researchers/dr-juri-reimand", quote: "q" });
    expect(a.id).toBe("juri-reimand");
    expect(b).toEqual({ id: "juri-reimand", isNew: false });
    expect(Object.keys(ctx.snap.people).filter(id => id.startsWith("juri"))).toEqual(["juri-reimand"]);
  });
});

// Live round 6 (run A): one LinkedIn profile, claire-davidson-3289b7297, was two people: "Marketing
// Manager at Province Apothecary" (the headline used as a name) and "Claire Davidson". Names also
// kept a nickname ("Rudrakshi Sheoran (rudy)") and credentials ("Eliana Petralito, Chn, Rhnp").
describe("names, not titles; one profile, one person (live round 6)", () => {
  const CLAIRE = "https://ca.linkedin.com/in/claire-davidson-3289b7297";
  const TITLE = "Marketing Manager at Province Apothecary";
  const P = (id: string, name: string, urls: string[], org?: string) => ({ id, name, aliases: [], handles: [], urls, ...(org ? { org } : {}) });

  it("a job title or sentence is not a name", () => {
    for (const n of [TITLE, "Head of Growth @ Tiller Digital", "Founder of Generation Nomad", "Creative Director at Province Apothecary",
      "Professor of Medicine at University of Toronto", "the team behind our new spring launch campaign"]) {
      expect(isPersonName(n)).toBe(false);
      expect(normName(n)).toBe("");
    }
    for (const n of ["Claire Davidson", "Deena DelZotto", 'Ale "Gengis" Penno', "Martin Luther King, Jr.", "marcello gortana", "Rudrakshi Sheoran (rudy)"]) expect(isPersonName(n)).toBe(true);
    expect(isPersonName("@riya.makes")).toBe(false);
  });

  it("splitName: nickname to alias, pronouns and credentials out, lowercase title-cased", () => {
    expect(splitName("Rudrakshi Sheoran (rudy)")).toEqual({ name: "Rudrakshi Sheoran", alias: "Rudy" });
    expect(splitName("Eliana Petralito, Chn, Rhnp")).toEqual({ name: "Eliana Petralito" });
    expect(splitName("Jane Roe (she/her)")).toEqual({ name: "Jane Roe" });
    expect(splitName("Sam Ortiz they/them")).toEqual({ name: "Sam Ortiz" });
    expect(splitName("Michelle Massunken MSW RSW")).toEqual({ name: "Michelle Massunken" });
    expect(splitName("Jane Roe (Jane)")).toEqual({ name: "Jane Roe" });
    expect(splitName("marcello gortana")).toEqual({ name: "Marcello Gortana" });
    expect(splitName('Ale "Gengis" Penno')).toEqual({ name: 'Ale "Gengis" Penno' });
    expect(splitName("riya.makes")).toEqual({ name: "riya.makes" });
    expect(splitName("Lee, Kim")).toEqual({ name: "Lee, Kim" });
    expect(normName("Eliana Petralito, Chn, Rhnp")).toBe("eliana petralito");
  });

  it("profileKey: a LinkedIn /in/ slug on any host, or a one-segment social profile", () => {
    expect(profileKey(CLAIRE)).toBe("linkedin.com/in/claire-davidson-3289b7297");
    expect(profileKey("https://www.linkedin.com/in/claire-davidson-3289b7297/")).toBe("linkedin.com/in/claire-davidson-3289b7297");
    expect(profileKey("https://www.linkedin.com/company/province-apothecary")).toBeUndefined();
    expect(profileKey("https://twitter.com/KayBeauty")).toBe("x.com/kaybeauty");
    expect(profileKey("https://www.instagram.com/p/abc123")).toBeUndefined();
    expect(profileKey("https://theorg.com/org/province-apothecary/offices/hq")).toBeUndefined();
  });

  it("sameProfile: the slug's owner and a title, or a nickname of the owner; never a third party quoted there", () => {
    expect(sameProfile(P("c", "Claire Davidson", [CLAIRE]), P("t", TITLE, ["https://www.linkedin.com/in/claire-davidson-3289b7297"]))).toBe(true);
    const rudy = "https://linkedin.com/in/rudrakshisheoran";
    expect(sameProfile(P("r", "Rudrakshi Sheoran", [rudy]), P("s", "Rudy Sheoran", [rudy]))).toBe(true);
    const deena = "https://ca.linkedin.com/in/deena-delzotto-77898072";
    expect(sameProfile(P("d", "Deena DelZotto", [deena]), P("k", "Rachel Kimel", [deena]))).toBe(false);
    expect(sameProfile(P("x", "Jordan Park", ["https://linkedin.com/in/abc123"]), P("y", TITLE, ["https://linkedin.com/in/abc123"]))).toBe(false);
  });

  it("a title arriving on Claire's profile resolves to Claire; no second person", () => {
    const ix = new PeopleIndex(snap());
    const c = ix.add(m("Claire Davidson", { org: "Province Apothecary", role: "Marketing Manager", url: CLAIRE }));
    expect(ix.add(m(TITLE, { org: "Province Apothecary", url: "https://www.linkedin.com/in/claire-davidson-3289b7297" }))).toEqual({ id: c.id, isNew: false });
    expect(ix.get(c.id)).toMatchObject({ id: "claire-davidson", name: "Claire Davidson", aliases: [] });
  });

  it("both already exist: the next mention merges them, the real name wins, people.merged goes out, people counts 1", () => {
    const { ctx, events } = makeTestCtx({ goal: "skincare deal" }, { step: "orbit" });
    ctx.snap.people["marketing-manager-at-province-apothecary"] = P("marketing-manager-at-province-apothecary", TITLE, [CLAIRE], "Province Apothecary");
    ctx.snap.people["claire-davidson"] = P("claire-davidson", "Claire Davidson", [CLAIRE], "Province Apothecary");
    ctx.snap.near["d1"] = [{ personId: "marketing-manager-at-province-apothecary", ring: "org" }, { personId: "claire-davidson", ring: "org" }];
    expect(exactCounts(ctx.snap).people).toBe(2);
    const r = addMention(ctx, { name: "Claire Davidson", org: "Province Apothecary", url: CLAIRE, quote: "Claire Davidson - Marketing Manager at Province Apothecary" });
    expect(r.id).toBe("claire-davidson");
    expect(events.filter(e => e.type === "people.merged")).toEqual([expect.objectContaining({ into: "claire-davidson", from: ["marketing-manager-at-province-apothecary"] })]);
    expect(Object.keys(ctx.snap.people).sort()).toEqual(["a", "claire-davidson"].filter(id => ctx.snap.people[id]).sort());
    expect(ctx.snap.people["claire-davidson"]).toMatchObject({ name: "Claire Davidson", aliases: [] });
    expect(exactCounts(ctx.snap).people).toBe(1);
  });

  it("finalPass merges them too, keeping the real name when the title's id has more evidence", () => {
    const s = snap();
    s.people["marketing-manager-at-province-apothecary"] = { ...P("marketing-manager-at-province-apothecary", TITLE, [CLAIRE, "https://e.example/1", "https://e.example/2"], "Province Apothecary") };
    s.people["claire-davidson"] = P("claire-davidson", "Claire Davidson", [CLAIRE], "Province Apothecary");
    s.near["d1"] = [{ personId: "marketing-manager-at-province-apothecary", ring: "org" }, { personId: "claire-davidson", ring: "org" }];
    const merges = new PeopleIndex(s).finalPass();
    expect(merges).toEqual([{ into: "claire-davidson", from: ["marketing-manager-at-province-apothecary"] }]);
    for (const mg of merges) applyMerge(s, mg.into, mg.from);
    expect(s.people["claire-davidson"].urls).toContain("https://e.example/1");
    expect(exactCounts(s).people).toBe(1);
  });

  it("Rudrakshi Sheoran (rudy) is rudrakshi-sheoran with alias Rudy; Rudy Sheoran on her profile is her", () => {
    const { ctx } = makeTestCtx({ goal: "skincare deal" }, { step: "orbit" });
    const url = "https://linkedin.com/in/rudrakshisheoran";
    const a = addMention(ctx, { name: "Rudrakshi Sheoran (rudy)", url, quote: "q" });
    expect(a).toEqual({ id: "rudrakshi-sheoran", isNew: true });
    expect(ctx.snap.people[a.id]).toMatchObject({ name: "Rudrakshi Sheoran", aliases: ["Rudy"] });
    expect(addMention(ctx, { name: "Rudy Sheoran", url: "https://www.linkedin.com/in/rudrakshisheoran/", quote: "q" })).toEqual({ id: a.id, isNew: false });
    expect(addMention(ctx, { name: "Eliana Petralito, Chn, Rhnp", url: "https://linkedin.com/in/eliana-petralito-chn-rhnp-26b770268", quote: "q" }).id).toBe("eliana-petralito");
    ctx.snap.near["d1"] = Object.keys(ctx.snap.people).filter(id => id !== "a").map(personId => ({ personId, ring: "org" as const }));
    expect(exactCounts(ctx.snap).people).toBe(2);
  });

  it("Rachel Kimel quoted on Deena DelZotto's profile stays Rachel", () => {
    const ix = new PeopleIndex(snap());
    const deena = "https://ca.linkedin.com/in/deena-delzotto-77898072";
    const d = ix.add(m("Deena DelZotto", { org: "Province Apothecary", url: deena }));
    const r = ix.add(m("Rachel Kimel", { org: "Bowery Project", url: deena }));
    expect(r.isNew).toBe(true);
    expect(r.id).not.toBe(d.id);
  });
});
