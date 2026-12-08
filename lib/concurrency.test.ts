// Three runs at once in one process (stage two: judges texting StanLead while the web demo runs),
// on three renamed copies of the fake world. Each concurrent run must end exactly as it does
// alone: its own people, edges, events, stats and memory rows, on the shared pools and breaker,
// and a run stopped by the client (Find my path aborts research) leaves the others running.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEMO_TAPS, GOAL, PROFILE, URL, world } from "../eval/fixtures/research/world";
import { clearCacheForTests } from "./cache";
import { db } from "./db";
import { resetEnvForTests } from "./env";
import type { RunEvent } from "./events";
import { ownerKeyFor, recall } from "./memory";
import { registry, type RunHandle } from "./registry";
import { applyKnow, createRun, phase2 } from "./runner";
import { breakerState } from "./search";
import { sseFrom } from "./sse";
import { PHASE1, PHASE2 } from "./steps";
import { fakeNet, orbitKey, resetNet, stubKeys, type FakeWorld } from "./testing/fakeNet";
import { multiWorld, variant, type Variant } from "./testing/variantWorld";
import type { Profile } from "./types";

// Every surname, org and handle in the world, so no person, query or page is shared by two copies.
const TOKENS = ["Brooks", "Lee", "Park", "Ortiz", "Shah", "Tan", "Rao", "Okafor", "Volkova", "Recipe", "Topicals", "Bubble", "kaybeauty", "jordanpark", "Week", "CreatorWeek"];
const ID: Variant = { suffix: "", fwd: s => s, back: s => s, owns: () => false };
const VB = variant("vb", TOKENS);
const VC = variant("vc", TOKENS);

type Spec = { name: string; v: Variant; profile: Profile; goal: string };
const RUNS: Spec[] = [
  { name: "web demo", v: ID, profile: PROFILE, goal: GOAL },
  { name: "judge B", v: VB, profile: { name: VB.fwd(PROFILE.name), about: VB.fwd(PROFILE.about), links: PROFILE.links.map(VB.fwd) }, goal: "land a paid haircare partnership" },
  { name: "judge C", v: VC, profile: { name: VC.fwd(PROFILE.name), about: VC.fwd(PROFILE.about), links: PROFILE.links.map(VC.fwd) }, goal: "get booked on a beauty podcast" },
];
const ALL = [VB, VC];

// The base world plus a podcast producer whose handle the mention for Sam Okafor carries too:
// "the handle names one person and its name another", so each run emits one people.merged and
// the merge check below isn't vacuous.
const PRODUCER = "Dev Rao also thanked producer Nia Okafor (@glowtalk) for booking the episode.";
const merging: FakeWorld = {
  ...world,
  pages: { ...world.pages, [URL.podcast]: (world.pages![URL.podcast] as string).replace("</article>", `<p>${PRODUCER}</p></article>`) },
  llm: (prompt, model) => {
    const reply = world.llm!(prompt, model) as { people?: object[] } | undefined;
    const k = prompt.startsWith("You find people connected to") ? orbitKey(prompt) : undefined;
    if (!k || k.focal !== "Dev Rao" || k.url !== URL.podcast || !reply?.people) return reply;
    return { ...reply, people: [...reply.people,
      { name: "Nia Okafor", handle: "@glowtalk", role: "Producer", org: null, ring: "linked", relation: "worked_with", quote: PRODUCER },
      { name: "Sam Okafor", handle: "@glowtalk", role: "Podcast host", org: null, ring: "linked", relation: "guest_of",
        quote: "Dev Rao joined host Sam Okafor on episode 12 of Glow Talk to talk about influencer budgets." },
    ] };
  },
};

// Strong calls are the slowest; a few tens of ms each makes the three runs interleave on the pools.
const latency = (url: string, body?: string) =>
  url.startsWith("https://openrouter.ai/") ? (body?.includes("test/strong") ? 40 : 20) : url === "https://api.exa.ai/search" ? 15 : 10;

const of = <T extends RunEvent["type"]>(evs: RunEvent[], t: T) => evs.filter((e): e is Extract<RunEvent, { type: T }> => e.type === t);
const TIMEOUT = Object.fromEntries([...PHASE1, ...PHASE2].map(s => [s.id, s.timeoutMs]));

// What a run found, in a form that doesn't depend on timing: ids, seqs and debug events aside.
function found(h: RunHandle) {
  const name = (id: string) => h.snap.people[id]?.name ?? id;
  const count = (t: RunEvent["type"]) => h.events.filter(e => e.type === t).length;
  const { ms: _ms, ...stats } = h.snap.stats;
  return {
    people: Object.values(h.snap.people).map(p => p.name).sort(),
    edges: h.snap.edges.map(e => `${name(e.from)}>${name(e.to)} ${e.relation} ${e.evidenceUrl} ${e.evidenceQuote}`).sort(),
    targets: h.snap.targets.map(t => t.person.name).sort(),
    stats,
    events: { near: count("person.near"), targets: count("target.found"), merged: count("people.merged"), shared: count("place.shared") },
  };
}

const fwdFound = (v: Variant, f: ReturnType<typeof found>) => JSON.parse(v.fwd(JSON.stringify(f))) as ReturnType<typeof found>;

function resetStores() {
  clearCacheForTests();
  db().exec("DELETE FROM runs; DELETE FROM run_events; DELETE FROM known_people;");
  registry.clear();
}

const solo: ReturnType<typeof found>[] = [];
let hs: RunHandle[] = [];
let streams: string[] = [];
let cStoppedAfter = "";
const tapped: string[][] = [[], [], []];

beforeAll(async () => {
  stubKeys();
  vi.stubEnv("MEMORY", "1");
  resetEnvForTests();
  fakeNet(multiWorld(merging, ALL), latency);

  // Each run alone, on a cold cache: what it should find.
  for (const r of RUNS) {
    resetStores();
    const h = createRun(r.profile, r.goal, undefined, ownerKeyFor(r.profile));
    await h.phase1Done;
    solo.push(found(h));
  }

  // The three at once, each with a browser streaming it.
  resetStores();
  hs = RUNS.map(r => createRun(r.profile, r.goal, undefined, ownerKeyFor(r.profile)));   // D67: the owner is passed, never read from the profile
  const reads = hs.map(h => sseFrom(h, -1, new AbortController().signal, "research.done").text());
  // Judge C presses Find my path as soon as its first target shows: research stops, phase 2 runs.
  const c = hs[2];
  const cRanked = new Promise<void>(resolve => {
    const un = c.subscribe(c.lastSeq, e => {
      if (e.type !== "target.found") return;
      un();
      cStoppedAfter = e.target.person.name;
      resolve(phase2(c));
    });
  });
  await Promise.all([hs[0].phase1Done, hs[1].phase1Done]);
  for (const [i, h] of hs.slice(0, 2).entries()) {
    for (const [n, t] of Object.entries(DEMO_TAPS)) {
      const p = Object.values(h.snap.people).find(x => [x.name, ...x.aliases].includes(RUNS[i].v.fwd(n)))!;
      expect(applyKnow(h, { personId: p.id, ...t })).toEqual({ ok: true });
      tapped[i].push(p.name);
    }
  }
  await Promise.all([phase2(hs[0]), phase2(hs[1]), cRanked]);
  streams = await Promise.all(reads);
}, 60_000);

afterAll(() => { resetNet(); resetStores(); });

describe("three runs at once", () => {
  it("the solo runs found something worth checking, in each world's own names", () => {
    expect(solo[0].targets).toEqual(["Dev Rao", "Maya Lee"]);
    expect(solo[0].edges.length).toBeGreaterThan(3);
    expect(solo[1]).toEqual(fwdFound(VB, solo[0]));
    expect(solo[2]).toEqual(fwdFound(VC, solo[0]));
  });

  it("each run's snapshot has only its own people, edges and events", () => {
    hs.forEach((h, i) => {
      const own = RUNS[i].v;
      const others = ALL.filter(v => v !== own);
      for (const p of Object.values(h.snap.people)) {
        if (p.id === "a") continue;
        expect(own === ID ? !ALL.some(v => v.owns(p.name)) : own.owns(p.name), `${RUNS[i].name}: ${p.name}`).toBe(true);
      }
      for (const e of h.snap.edges) expect(own === ID || own.owns(e.evidenceUrl + e.evidenceQuote), e.evidenceUrl).toBe(true);
      for (const v of others) expect(v.owns(JSON.stringify(h.events)), `${RUNS[i].name} has ${v.suffix}`).toBe(false);
      // Every page a copy read is its own (a query with none of its names would reach the base world).
      for (const e of of(h.events, "debug")) {
        const url = (e.detail as { url?: string }).url;
        if (url && own !== ID) expect(own.owns(url), url).toBe(true);
      }
      for (const e of h.events) if (e.type === "run.started") expect(e.runId).toBe(h.snap.id);
    });
  });

  it("the two runs nobody stopped find exactly what they find alone, stats included", () => {
    for (const i of [0, 1]) {
      expect(found(hs[i])).toEqual(solo[i]);
      const done = of(hs[i].events, "research.done")[0];
      expect({ ...done.stats, ms: 0 }).toEqual({ ...solo[i].stats, ms: 0 });
    }
  });

  it("no run starves: every step of the unstopped runs finishes inside its timeout, none partial", () => {
    for (const h of hs.slice(0, 2)) {
      const done = of(h.events, "step.completed");
      expect(done.map(e => e.step)).toEqual(["profile", "spec", "targets", "orbit", "notes", "rank", "messages", "fallback"]);
      for (const e of done) {
        expect(e.partial, e.step).toBeUndefined();
        expect(e.ms).toBeLessThan(TIMEOUT[e.step]);
      }
      expect(h.snap.status).toBe("completed");
      expect(of(h.events, "error")).toEqual([]);
    }
    expect(breakerState()).toBe("closed");
  });

  it("the run the client stopped ranks what it had; the others never saw its abort", () => {
    const c = hs[2];
    expect(cStoppedAfter).toBeTruthy();
    expect(c.research.signal.aborted).toBe(true);
    expect(c.snap.status).toBe("completed");
    expect(of(c.events, "research.done")).toHaveLength(1);
    expect(found(c).people.length).toBeLessThan(solo[2].people.length);     // it really stopped early
    expect(of(c.events, "error")).toEqual([]);
    for (const h of hs.slice(0, 2)) expect(h.research.signal.aborted).toBe(false);
  });

  it("memory rows go to each run's own owner", () => {
    expect(tapped[1]).toEqual(tapped[0].map(VB.fwd));
    expect(recall(hs[0].snap.ownerKey).map(k => k.name).sort()).toEqual([...tapped[0]].sort());
    expect(recall(hs[1].snap.ownerKey).map(k => k.name).sort()).toEqual([...tapped[1]].sort());
    expect(recall(hs[2].snap.ownerKey)).toEqual([]);
    expect(new Set(hs.map(h => h.snap.ownerKey)).size).toBe(3);
  });

  it("people.merged only names the run's own people", () => {
    expect(hs.slice(0, 2).map(h => of(h.events, "people.merged").length)).toEqual([1, 1]);
    hs.forEach((h, i) => {
      const seen = new Set(["a"]);
      for (const e of h.events) {
        if (e.type === "person.near") seen.add(e.person.id);
        if (e.type === "target.found") seen.add(e.target.person.id);
        if (e.type !== "people.merged") continue;
        for (const id of [e.into, ...e.from]) {
          expect(seen.has(id) || !!h.snap.people[id], `${RUNS[i].name}: ${id}`).toBe(true);
          if (RUNS[i].v !== ID) expect(RUNS[i].v.owns(id) || id === "a", id).toBe(true);
        }
      }
    });
  });

  it("each SSE stream carries only its run's events, in order, up to research.done", () => {
    hs.forEach((h, i) => {
      const sent = [...streams[i].matchAll(/^data: (.+)$/gm)].map(m => JSON.parse(m[1]) as RunEvent);
      const end = h.events.findIndex(e => e.type === "research.done");
      expect(sent).toEqual(h.events.slice(0, end + 1));
      for (const v of ALL.filter(v => v !== RUNS[i].v)) expect(v.owns(streams[i])).toBe(false);
    });
  });
});
