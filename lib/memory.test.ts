// Network memory (D40): keys, matching, storage, and the run hooks (taps write, orbit events read).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_TAPS, GOAL, PROFILE, world } from "../eval/fixtures/research/world";
import { db, upsertKnown } from "./db";
import { resetEnvForTests } from "./env";
import type { RunEvent } from "./events";
import { findPaths, buildGraph } from "./graph";
import { MAX_KNOWN, collapseRows, forget, matchKnown, memoryQuote, ownerKeyFor, personKeyFor, recall, remember, type Known } from "./memory";
import { handleText, type BridgeDeps } from "./messaging/conversation";
import { resultTexts } from "./messaging/text";
import { registry, type RunHandle } from "./registry";
import { applyKnow, createReplay, createRun, phase2 } from "./runner";
import { RunEventSchema } from "./schemas";
import type { Step } from "./steps/types";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import type { Person } from "./types";

const person = (id: string, name: string, org?: string): Person => ({ id, name, aliases: [], handles: [], urls: [], ...(org ? { org } : {}) });
const JORDAN = person("jordan-park@x", "Jordan Park");
const MAYA = person("maya-lee@glow-recipe", "Maya Lee", "Glow Recipe");
const HOST = person("omar-haddad@the-formula", "Omar Haddad", "The Formula");
const suggestions = (evs: RunEvent[]) => evs.filter((e): e is Extract<RunEvent, { type: "person.suggested" }> => e.type === "person.suggested");

// A fake phase 1: one target and the people around them, written to the snapshot as steps do.
const orbitSteps = (target: Person, near: Person[]): Step[] => [{
  id: "orbit", label: "orbit", timeoutMs: 5_000,
  run: async ctx => {
    for (const p of [target, ...near]) ctx.snap.people[p.id] = p;
    ctx.snap.targets.push({ person: target, fit: 0.9, fitReason: "", sourceUrl: "", sourceQuote: "", named: false });
    ctx.run.emit({ type: "target.found", target: ctx.snap.targets[0] });
    for (const p of near) {
      (ctx.snap.near[target.id] ??= []).push({ personId: p.id, ring: "linked" });
      ctx.run.emit({ type: "person.near", dId: target.id, ring: "linked", person: p });
    }
  },
}];

const known = (name: string, org?: string, over: Partial<Known> = {}): Known => ({
  ownerKey: "o", personKey: personKeyFor({ name, org }), name, ...(org ? { org } : {}), closeness: 2, source: "tap", firstSeen: 1, lastSeen: 1, ...over,
});

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); });
afterEach(() => {
  registry.clear();
  vi.unstubAllEnvs();
  resetEnvForTests();
  db().exec("DELETE FROM known_people; DELETE FROM runs; DELETE FROM run_events; DELETE FROM conversations;");
});

describe("keys", () => {
  it("keys an owner by handle, first link, or full name", () => {
    expect(ownerKeyFor({ handle: "+1 (555) 123-4567" })).toBe("sms:+15551234567");
    expect(ownerKeyFor({ handle: "Kay@iCloud.com" })).toBe("sms:kay@icloud.com");
    expect(ownerKeyFor({ name: "Kay Brooks", links: ["https://www.Linktr.ee/KayBeauty/?utm=x"] })).toBe("web:linktr.ee/kaybeauty");
    expect(ownerKeyFor({ name: "Dr. Kay J. Brooks", links: [] })).toBe("name:kay brooks");
    expect(ownerKeyFor({ name: "You", links: [] })).toBeUndefined();
    expect(ownerKeyFor({ name: "Kay", links: [] })).toBeUndefined();
  });

  it("a run's owner is only the one it was started for: its profile's link keys no one's memory (D67)", () => {
    expect(ownerKeyFor({ name: "You", links: ["https://stan.store/KayBeauty"] })).toBe("web:stan.store/kaybeauty");
    expect(createRun({ links: ["https://stan.store/kaybeauty"] }, "a goal", []).snap.ownerKey).toBeUndefined();
    expect(createRun({ links: ["https://stan.store/kaybeauty"] }, "a goal", [], "sms:+15550100123").snap.ownerKey).toBe("sms:+15550100123");
    expect(createRun({ name: "You", links: [] }, "a goal", []).snap.ownerKey).toBeUndefined();
  });

  it("keys a person by name plus org, so namesakes at other orgs stay apart", () => {
    expect(personKeyFor({ name: "Jordan Park" })).toBe("jordan park");
    expect(personKeyFor({ name: "Jordan Park", org: "Glow Recipe Inc" })).toBe("jordan park@glow recipe");
    expect(personKeyFor({ name: "Jordan Park", org: "Topicals" })).not.toBe(personKeyFor({ name: "Jordan Park", org: "Glow Recipe" }));
  });
});

describe("matchKnown", () => {
  it("matches an exact full name, and the org when both sides have one", () => {
    const k = [known("Jordan Park", "Glow Recipe")];
    expect(matchKnown(k, [person("j", "Jordan Park", "Glow Recipe Inc")])).toHaveLength(1);
    expect(matchKnown(k, [person("j", "Jordan Park")])).toHaveLength(1);
    expect(matchKnown(k, [person("j", "Jordan Park", "Topicals")])).toEqual([]);      // namesake elsewhere
    expect(matchKnown([known("Jordan Park")], [person("j", "Jordan Park", "Topicals")])).toHaveLength(1);
    expect(matchKnown(k, [person("j", "Jordan")])).toEqual([]);
    expect(matchKnown([known("Jordan")], [person("j", "Jordan")])).toEqual([]);         // one token never matches
    expect(matchKnown(k, [{ ...person("j", "J. Park"), aliases: ["Jordan Park"] }])).toHaveLength(1);
  });

  it("labels the suggestion as the user's own words, with the day and closeness", () => {
    const t = new Date(2026, 11, 6, 12).getTime();
    expect(memoryQuote(known("Jordan Park", undefined, { closeness: 3, lastSeen: t }))).toBe("You told StanLead you know Jordan Park (Sun Dec 6), know well");
    expect(memoryQuote(known("Sam Okafor", undefined, { lastSeen: t }))).toMatch(/know a bit$/);
  });
});

describe("storage", () => {
  it("round-trips, refreshes, keeps first_seen, and forgets", () => {
    remember("o", [{ name: "Jordan Park", closeness: 2, note: "collab" }], "tap", { now: 10 });
    remember("o", [{ name: "Jordan Park", closeness: 3 }], "tap", { now: 20 });
    expect(recall("o")).toEqual([{ ownerKey: "o", personKey: "jordan park", name: "Jordan Park", closeness: 3, note: "collab", source: "tap", firstSeen: 10, lastSeen: 20 }]);
    remember("o", [{ name: "Jordan Park", closeness: 1 }], "tap", { now: 30, refresh: false });
    expect(recall("o")[0]).toMatchObject({ closeness: 3, lastSeen: 20 });
    expect(forget("o")).toBe(1);
    expect(recall("o")).toEqual([]);
  });

  it("is scoped to one owner", () => {
    remember("sms:+1", [{ name: "Jordan Park", closeness: 3 }], "text");
    expect(recall("sms:+2")).toEqual([]);
    expect(recall("sms:+1")).toHaveLength(1);
    forget("sms:+2");
    expect(recall("sms:+1")).toHaveLength(1);
  });

  it("keeps the newest MAX_KNOWN people per owner", () => {
    remember("o", Array.from({ length: MAX_KNOWN + 5 }, (_, i) => ({ name: `Name${i} Surname${i}`, closeness: 2 as const })), "tap", { now: 1 });
    remember("o", [{ name: "Newest Person", closeness: 2 }], "tap", { now: 2 });
    const rows = recall("o");
    expect(rows).toHaveLength(MAX_KNOWN);
    expect(rows[0].name).toBe("Newest Person");
  });

  it("does nothing with MEMORY=0, except forget", () => {
    remember("o", [{ name: "Jordan Park", closeness: 3 }], "tap");
    vi.stubEnv("MEMORY", "0"); resetEnvForTests();
    remember("o", [{ name: "Sam Okafor", closeness: 3 }], "tap");
    expect(recall("o")).toEqual([]);
    expect(forget("o")).toBe(1);
  });
});

describe("one row per person (live, Dec 6: 4 rows for Frank and Bill)", () => {
  const IGC = "In Good Company Podcast";

  it("an org found in a later run reuses the first run's row and records the org", () => {
    remember("name:kay brooks", [{ name: "Frank Spadafora", closeness: 3 }, { name: "Bill Weiss", closeness: 2 }], "tap", { now: 10 });     // c2: no org
    remember("name:kay brooks", [{ name: "Frank Spadafora", org: IGC, closeness: 3 }, { name: "Bill Weiss", org: IGC, closeness: 2 }], "tap", { now: 20 });   // c3
    const rows = recall("name:kay brooks");
    expect(rows.map(r => [r.personKey, r.org, r.firstSeen, r.lastSeen])).toEqual([
      ["bill weiss", IGC, 10, 20], ["frank spadafora", IGC, 10, 20],
    ]);
    expect(personKeyFor({ name: "Frank Spadafora", org: IGC }, rows)).toBe("frank spadafora");
    remember("name:kay brooks", [{ name: "Frank Spadafora", closeness: 2 }], "tap", { now: 30 });                                  // and back without one
    expect(recall("name:kay brooks")).toHaveLength(2);
    expect(recall("name:kay brooks")[0]).toMatchObject({ personKey: "frank spadafora", org: IGC, closeness: 2, firstSeen: 10, lastSeen: 30 });
  });

  it("collapses rows left by changing ids: earliest first_seen, latest last_seen, max closeness", () => {
    const row = (personKey: string, org: string | undefined, closeness: 1 | 2 | 3, at: number): Known =>
      ({ ownerKey: "o", personKey, name: "Frank Spadafora", ...(org ? { org } : {}), closeness, source: "tap", firstSeen: at, lastSeen: at });
    upsertKnown([row("frank spadafora", undefined, 3, 10), row("frank spadafora@in good company podcast", IGC, 2, 20)], { refresh: true, cap: MAX_KNOWN });
    expect(collapseRows([row("a", undefined, 3, 10), row("b", IGC, 2, 20)])).toMatchObject({ personKey: "a", org: IGC, closeness: 3, firstSeen: 10, lastSeen: 20 });
    remember("o", [{ name: "Frank Spadafora", org: IGC, closeness: 1 }], "tap", { now: 30, refresh: false });   // a replay: collapse, don't refresh
    expect(recall("o")).toEqual([{ ownerKey: "o", personKey: "frank spadafora", name: "Frank Spadafora", org: IGC, closeness: 3, source: "tap", firstSeen: 10, lastSeen: 20 }]);
  });

  it("keeps namesakes at different orgs apart, and forgetting one person removes all their rows", () => {
    remember("o", [{ name: "Jordan Park", org: "Glow Recipe", closeness: 3 }, { name: "Jordan Park", org: "Topicals", closeness: 1 }], "tap", { now: 1 });
    expect(recall("o")).toHaveLength(2);
    remember("o", [{ name: "Jordan Park", closeness: 2 }], "tap", { now: 2 });          // fits both: its own org-less row
    expect(recall("o").map(r => r.personKey).sort()).toEqual(["jordan park", "jordan park@glow recipe", "jordan park@topicals"]);
    remember("o", [{ name: "Frank Spadafora", closeness: 3 }], "tap", { now: 3 });
    remember("o", [{ name: "Frank Spadafora", org: IGC, closeness: 3 }], "tap", { now: 4, refresh: false });
    expect(forget("o", { name: "Frank Spadafora", org: "In Good Company" })).toBe(1);
    expect(recall("o").some(r => r.name === "Frank Spadafora")).toBe(false);
  });
});

const KAY = "name:kay brooks";   // the owner these runs are started for (D67: never read from the profile)

describe("runs", () => {
  beforeEach(() => { stubKeys(); vi.stubEnv("MEMORY", "1"); vi.stubEnv("REPLAY_SPEED", "0.01"); resetEnvForTests(); });
  afterEach(() => resetNet());

  it("a tap in one run glows that person in a later run with another goal, never as a path", async () => {
    fakeNet(world);
    const r1 = createRun(PROFILE, GOAL, undefined, ownerKeyFor(PROFILE));
    await r1.phase1Done;
    const jordan = Object.values(r1.snap.people).find(p => p.name === "Jordan Park")!;
    expect(applyKnow(r1, { personId: jordan.id, ...DEMO_TAPS["Jordan Park"] })).toEqual({ ok: true });
    expect(recall("web:linktr.ee/kaybeauty")).toMatchObject([{ name: "Jordan Park", closeness: 3, note: DEMO_TAPS["Jordan Park"].voiceNote, source: "tap" }]);

    const r2 = createRun(PROFILE, "get booked on a skincare podcast", orbitSteps(HOST, [JORDAN, MAYA]), ownerKeyFor(PROFILE));
    await r2.phase1Done;
    const s = suggestions(r2.events);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ personId: JORDAN.id, dId: HOST.id, edge: { from: "a", to: JORDAN.id, evidenceVia: "memory", evidenceUrl: "" } });
    expect(s[0].edge!.evidenceQuote).toMatch(/^You told StanLead you know Jordan Park \(.+\), know well$/);
    for (const e of r2.events) expect(RunEventSchema.safeParse(e).success).toBe(true);
    // Right after the person.near that introduced Jordan, before research ends.
    const near = r2.events.findIndex(e => e.type === "person.near" && e.person.id === JORDAN.id);
    expect(r2.events.indexOf(s[0])).toBeGreaterThan(near);
    expect(r2.events.indexOf(s[0])).toBeLessThan(r2.events.findIndex(e => e.type === "research.done"));
    // Rule 2: no tap, no path; the memory edge is not a stored edge.
    expect(r2.snap.knows).toEqual({});
    expect(r2.snap.edges).toEqual([]);
    expect(r2.snap.suggested[JORDAN.id]).toEqual([{ dId: HOST.id, edgeId: s[0].edgeId }]);
    expect(findPaths(buildGraph(r2.snap.people, r2.snap.edges), "a", [HOST.id], r2.snap.knows)).toEqual([]);
    expect(r2.snap.stats.edgesVerified).toBe(0);
  });

  it("a fresh tap overrides the memory; untap or dismiss forgets", async () => {
    remember("name:kay brooks", [{ name: "Jordan Park", closeness: 2 }], "tap", { now: 1 });
    const h = createRun({ name: "Kay Brooks", links: [] }, "a goal", orbitSteps(HOST, [JORDAN]), KAY);
    await h.phase1Done;
    expect(suggestions(h.events)).toHaveLength(1);
    applyKnow(h, { personId: JORDAN.id, closeness: 3, voiceNote: "we filmed together" });
    expect(recall("name:kay brooks")[0]).toMatchObject({ closeness: 3, note: "we filmed together" });
    applyKnow(h, { personId: JORDAN.id, remove: true });
    expect(recall("name:kay brooks")).toEqual([]);
    applyKnow(h, { personId: JORDAN.id, closeness: 2 });
    applyKnow(h, { personId: JORDAN.id, dismiss: true });
    expect(recall("name:kay brooks")).toEqual([]);
  });

  it("never matches a namesake at another org, or another owner's people", async () => {
    remember("name:kay brooks", [{ name: "Jordan Park", org: "Glow Recipe", closeness: 3 }], "tap");
    remember("name:sam okafor", [{ name: "Maya Lee", closeness: 3 }], "tap");
    const h = createRun({ name: "Kay Brooks", links: [] }, "a goal", orbitSteps(HOST, [person("jp@topicals", "Jordan Park", "Topicals"), MAYA]), KAY);
    await h.phase1Done;
    expect(suggestions(h.events)).toEqual([]);
  });

  it("MEMORY=0 neither remembers nor glows", async () => {
    remember("name:kay brooks", [{ name: "Jordan Park", closeness: 3 }], "tap");
    vi.stubEnv("MEMORY", "0"); resetEnvForTests();
    const h = createRun({ name: "Kay Brooks", links: [] }, "a goal", orbitSteps(HOST, [JORDAN, MAYA]), KAY);
    await h.phase1Done;
    expect(suggestions(h.events)).toEqual([]);
    applyKnow(h, { personId: MAYA.id, closeness: 3 });
    vi.stubEnv("MEMORY", "1"); resetEnvForTests();
    expect(recall("name:kay brooks").map(k => k.name)).toEqual(["Jordan Park"]);
  });

  it("a replay doesn't re-remember, and only glows its own owner's people", async () => {
    // Source run by one Text StanLead sender, who taps Jordan.
    const src = createRun({ name: "Kay Brooks", links: [] }, "a goal", orbitSteps(HOST, [JORDAN, MAYA]), "sms:+1");
    await src.phase1Done;
    applyKnow(src, { personId: JORDAN.id, closeness: 3, voiceNote: "collab" });
    await phase2(src, {}, []);
    const before = recall("sms:+1");
    // Same sender replays it and taps Jordan again: the row is not refreshed.
    const r1 = createReplay(src.snap.profile, src.snap.goal, src.snap.id, "sms:+1");
    await r1.phase1Done;
    expect(suggestions(r1.events).map(s => s.personId)).toEqual([JORDAN.id]);
    applyKnow(r1, { personId: JORDAN.id, closeness: 1 });
    expect(recall("sms:+1")).toEqual(before);
    // Another sender with the same profile line replays it: none of the first sender's memory shows.
    const r2 = createReplay(src.snap.profile, src.snap.goal, src.snap.id, "sms:+2");
    await r2.phase1Done;
    expect(suggestions(r2.events)).toEqual([]);
    expect(r2.snap.suggested).toEqual({});
  });
});

describe("Text StanLead", () => {
  it("keys the run by the sender's handle and says it will remember", async () => {
    const runs: RunHandle[] = [];
    const sent: string[] = [];
    const keys: (string | undefined)[] = [];
    const d: BridgeDeps = {
      send: async (_to, text) => { sent.push(text); },
      start: async (req, ownerKey) => {
        keys.push(ownerKey);
        const h = createRun(req.profile, req.goal, orbitSteps(HOST, [JORDAN, MAYA]), ownerKey);
        runs.push(h);
        return h;
      },
      getRun: id => runs.find(r => r.snap.id === id),
      know: applyKnow,
      rank: h => phase2(h, {}, []),
      cardUrl: () => undefined,
      base: "http://bridge.test", listAfterMs: 60_000, minPeople: 99,
    };
    await handleText(d, "+1 555 0100", "get booked on a skincare podcast");
    await handleText(d, "+1 555 0100", "Kay Brooks, beauty creator");
    await handleText(d, "+1 555 0100", "skip");                      // the knows question (D49)
    expect(keys).toEqual(["sms:+15550100"]);
    await runs[0].phase1Done;
    const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 5)); };
    await until(() => sent.some(t => t.startsWith("Best person")));
    await handleText(d, "+1 555 0100", "1 know well");
    await until(() => sent.some(t => t.includes("I'll remember")));
    expect(recall("sms:+15550100")).toMatchObject([{ name: "Jordan Park", closeness: 3, source: "text" }]);
    expect(sent.join("\n")).toContain("I'll remember you know Jordan next time.");

    // The second goal from the same phone already carries Jordan: he's listed first, as a suggestion.
    await handleText(d, "+1 555 0100", "new");
    await handleText(d, "+1 555 0100", "find a skincare brand to partner with");
    await handleText(d, "+1 555 0100", "Kay Brooks, beauty creator");
    await runs[1].phase1Done;
    expect(suggestions(runs[1].events).map(s => s.personId)).toEqual([JORDAN.id]);
    expect(runs[1].snap.knows).toEqual({});
  });

  it("adds the remember line only when names are given", () => {
    const snap = createRun({ name: "Kay Brooks", links: [] }, "g", []).snap;
    expect(resultTexts(snap).join("\n")).not.toContain("remember");
    expect(resultTexts(snap, undefined, ["Jordan Park", "Sam Okafor"]).join("\n")).toContain("I'll remember you know Jordan and Sam next time.");
  });
});
