// Live, Dec 6: a LinkedIn mutuals check took two people from a result card's insight line as
// Lorinda's mutuals. The repair (lib/fix-mutuals.ts), and the chat answering "who are the
// mutuals" and "what's X's LinkedIn" from what StanLead holds, never a guessed url.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyLinkedInMutuals } from "./boosters";
import { chatTurn, type ChatCtx, type ChatEvent, type ClientResult, type PersonCard } from "./chat";
import { personLinks, storedMutuals, TOOLS } from "./chat-tools";
import { savePerson } from "./crm";
import { db, saveSnapshot } from "./db";
import { resetEnvForTests } from "./env";
import type { RunEvent } from "./events";
import { applyFix, planFix } from "./fix-mutuals";
import { resetLimitsForTests } from "./http";
import { chatPrompt } from "./prompts/chat";
import { registry, RunHandle } from "./registry";
import { rankPaths } from "./steps/6-rank";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys } from "./testing/fakeNet";
import type { RunSnapshot } from "./types";

const OWNER = "web:github.com/itsmarsss";
const CLAIM = "https://github.com/itsmarsss";
const LORINDA = { id: "lorinda-chaney", name: "Lorinda Chaney", aliases: [], handles: [], urls: ["https://ca.linkedin.com/in/lorindachaney"], org: "Shopify", headline: "Product Manager, Talent" };
const OSHER = { name: "Oskar Ahn-Clifford", url: "https://www.linkedin.com/in/oskarac/" };
const DIETRICH = { name: "Dietrich van Loorn", headline: "CTO at Wealthsimple", url: "https://www.linkedin.com/in/dietrichvanloorn/" };

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  registry.clear();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges; DELETE FROM runs; DELETE FROM run_events;");
});

function world(): RunHandle {
  const snap: RunSnapshot = { ...emptySnapshot({ name: "Kenny", links: [CLAIM] }, "Get a 20-minute chat with a product manager at Shopify"),
    id: "r_li", status: "ready", ownerKey: OWNER, createdAt: Date.now() };
  snap.people[LORINDA.id] = structuredClone(LORINDA);
  snap.targets.push({ person: structuredClone(LORINDA), fit: 0.8, fitReason: "Shopify PM", sourceUrl: "https://ca.linkedin.com/in/lorindachaney", sourceQuote: "Lorinda Chaney - Product Manager, Talent - Shopify", named: false });
  const h = new RunHandle(snap);
  registry.set(snap.id, h);
  saveSnapshot(snap);
  return h;
}

function ctxFor(over: Partial<ChatCtx> = {}): { ctx: ChatCtx; events: ChatEvent[] } {
  const events: ChatEvent[] = [];
  const ctx: ChatCtx = {
    ownerKey: OWNER, links: [CLAIM], name: "Kenny", linkedin: true, signal: new AbortController().signal, emit: e => events.push(e),
    client: async () => ({ ok: false, error: "no browser" }), deps: { startRun: async () => null, now: () => Date.UTC(2026, 11, 6) }, ...over,
  };
  return { ctx, events };
}
const cardsOf = (evs: ChatEvent[]) => evs.flatMap(e => (e.type === "card" ? [e.card] : []));
const stepsIn = (prompt: string) => (prompt.match(/^#\d+ /gm) ?? []).length;

describe("fix-mutuals: cleaning a run after a misread mutuals list", () => {
  it("removes, for people not on the re-read list, the linkedin edges, the tap, the path, its messages and their events; keeps the rest", () => {
    const h = world();
    applyLinkedInMutuals(h, LORINDA.id, [OSHER, DIETRICH]);
    h.snap.paths = rankPaths(h.snap);
    const osher = Object.values(h.snap.people).find(p => p.name === OSHER.name)!.id;
    const path = h.snap.paths.find(p => p.nodes.includes(osher))!;
    h.snap.messages[path.id] = { toB: "hi", toD: "hi", talkingPoints: { withB: [], withD: [] }, style: "mine" };
    const edge = h.snap.edges.find(e => e.to === osher && e.from === LORINDA.id)!;
    const events = [
      { seq: 1, t: 1, type: "person.near", dId: LORINDA.id, ring: "linked", person: h.snap.people[osher], edge },
      { seq: 2, t: 2, type: "path.ranked", paths: h.snap.paths, people: {} },
      { seq: 3, t: 3, type: "messages.ready", pathId: path.id, messages: h.snap.messages[path.id] },
    ] as RunEvent[];

    const plan = planFix(h.snap, events, ["Dietrich van Loorn"]);
    expect(plan.remove.map(r => r.name)).toEqual([OSHER.name]);
    expect(plan.kept).toEqual([DIETRICH.name]);
    expect(plan.edges).toHaveLength(2);
    expect(plan.taps).toEqual([osher]);
    expect(plan.paths).toEqual([path.id]);
    expect(plan.events).toEqual([{ seq: 1, type: "person.near", change: "drop" }, { seq: 2, type: "path.ranked", change: "rewrite" }, { seq: 3, type: "messages.ready", change: "drop" }]);

    const fix = applyFix(h.snap, events, plan);
    expect(h.snap.knows[osher]).toBeUndefined();
    expect(h.snap.people[osher]).toBeUndefined();
    expect(h.snap.edges.some(e => e.from === osher || e.to === osher)).toBe(false);
    expect(h.snap.paths!.some(p => p.nodes.includes(osher))).toBe(false);
    expect(h.snap.messages[path.id]).toBeUndefined();
    expect(h.snap.near[LORINDA.id].map(n => h.snap.people[n.personId]?.name)).toEqual([DIETRICH.name]);
    expect(fix.drop).toEqual([1, 3]);
    expect((fix.rewrite[0] as Extract<RunEvent, { type: "path.ranked" }>).paths.some(p => p.nodes.includes(osher))).toBe(false);
    // Dietrich is untouched, and a second pass has nothing left to do.
    expect(storedMutuals(h.snap)[0].mutuals.map(m => m.name)).toEqual([DIETRICH.name]);
    expect(planFix(h.snap, [], ["Dietrich van Loorn"]).remove).toEqual([]);
  });

  it("matches the keep list by LinkedIn url too", () => {
    const h = world();
    applyLinkedInMutuals(h, LORINDA.id, [OSHER, DIETRICH]);
    expect(planFix(h.snap, [], [DIETRICH.url, "https://www.linkedin.com/in/oskarac"]).remove).toEqual([]);
  });
});

describe("the chat names the mutuals, with their LinkedIn", () => {
  it("linkedin_mutuals: person cards with each mutual's LinkedIn, and the names and urls in the model's context", async () => {
    const h = world();
    const client = async (_tool: string, args: Record<string, unknown>): Promise<ClientResult> => {
      const t = (args.targets as { dId: string; name: string }[])[0];
      const r = applyLinkedInMutuals(h, t.dId, [DIETRICH]);
      return { ok: true, result: { targets: [{ dId: t.dId, name: t.name, found: r.people.length, paths: 1, mutuals: [{ ...DIETRICH, location: "Toronto, Ontario, Canada" }] }], status: "Done" } };
    };
    let seen = "";
    fakeNet({ llm: (p, m) => (m === "test/strong" ? (stepsIn(p) === 0 ? { action: "tool", tool: "linkedin_mutuals", args: { runId: "r_li" } } : (seen = p, { action: "reply", text: "Dietrich van Loorn is your mutual with Lorinda." })) : undefined) });
    const { ctx, events } = ctxFor({ client });
    await chatTurn(ctx, { message: "Check mutuals for my targets", history: [] }, TOOLS);
    const people = cardsOf(events).filter((c): c is PersonCard => c.kind === "person");
    expect(people).toEqual([expect.objectContaining({ name: DIETRICH.name, role: DIETRICH.headline, sourceUrl: DIETRICH.url, why: expect.stringMatching(/mutual connection with Lorinda Chaney/) })]);
    expect(seen).toContain(`"people":[{"name":"Dietrich van Loorn","linkedin":"${DIETRICH.url}","role":"CTO at Wealthsimple"}]`);
  });

  it("run_mutuals: later, 'who are the mutuals' lists them by name with links, without browsing", async () => {
    const h = world();
    applyLinkedInMutuals(h, LORINDA.id, [DIETRICH]);
    saveSnapshot(h.snap);
    const client = vi.fn(async () => ({ ok: false as const, error: "should not browse" }));
    let seen = "";
    fakeNet({ llm: (p, m) => (m === "test/strong" ? (stepsIn(p) === 0 ? { action: "tool", tool: "run_mutuals", args: {} } : (seen = p, { action: "reply", text: "Your mutual with Lorinda is Dietrich van Loorn." })) : undefined) });
    const { ctx, events } = ctxFor({ client, linkedin: false });
    await chatTurn(ctx, { message: "who are the mutuals?", history: [] }, TOOLS);
    expect(client).not.toHaveBeenCalled();
    expect(cardsOf(events)).toEqual([expect.objectContaining({ kind: "person", name: DIETRICH.name, sourceUrl: DIETRICH.url })]);
    expect(seen).toContain(`"mutuals":[{"name":"Dietrich van Loorn","linkedin":"${DIETRICH.url}"`);
    expect(seen).toContain(`"linkedin":"https://ca.linkedin.com/in/lorindachaney"`);   // the target's own, as the mutuals check used it
  });
});

describe("person_links: links only from StanLead's data", () => {
  it("a target's LinkedIn, a mutual's card link, her CRM's urls; LinkedIn first; nothing guessed", () => {
    const h = world();
    applyLinkedInMutuals(h, LORINDA.id, [OSHER]);
    const osher = Object.values(h.snap.people).find(p => p.name === OSHER.name)!;
    osher.urls.push("https://www.linkedin.com/in/byronwolcott/");   // the live merge: someone else's profile on Oskar
    const lorinda = personLinks(h.snap, [], "Lorinda Chaney");
    expect(lorinda[0]).toMatchObject({ name: "Lorinda Chaney", where: expect.stringMatching(/target/), linkedin: ["https://ca.linkedin.com/in/lorindachaney"] });
    const o = personLinks(h.snap, [], "Oskar");
    expect(o[0].linkedin).toEqual([OSHER.url]);                        // never Byron's profile
    expect(JSON.stringify(o)).not.toContain("byronwolcott");
    const crm = [{ name: "Ryushen Tan", urls: ["https://ryushen.example/", "https://www.linkedin.com/in/ryushen/"], evidence: [] }];
    expect(personLinks(undefined, crm, "Ryushen Tan")).toEqual([{ name: "Ryushen Tan", where: "your network", linkedin: ["https://www.linkedin.com/in/ryushen/"], links: [{ url: "https://ryushen.example/", what: "saved with them" }] }]);
    expect(personLinks(h.snap, crm, "Byron Wolcott")).toEqual([]);
  });

  it("the tool answers from the run and the CRM, and says so when it has nothing", async () => {
    world();
    savePerson(OWNER, { owner: CLAIM, person: { name: "Ryushen Tan", url: "https://www.linkedin.com/in/ryushen/" } });
    const results: string[] = [];
    const moves = [
      { action: "tool", tool: "person_links", args: { name: "Lorinda Chaney" } },
      { action: "tool", tool: "person_links", args: { name: "Ryushen Tan" } },
      { action: "tool", tool: "person_links", args: { name: "Nobody Known" } },
      { action: "reply", text: "Here they are." },
    ];
    fakeNet({ llm: (p, m) => { if (m !== "test/strong") return undefined; const n = stepsIn(p); if (n) results.push(p.split(`#${n} `)[1]); return moves[n]; } });
    const { ctx } = ctxFor({ linkedin: false });
    await chatTurn(ctx, { message: "what's Lorinda's LinkedIn?", history: [] }, TOOLS);
    expect(results[0]).toContain("https://ca.linkedin.com/in/lorindachaney");
    expect(results[1]).toContain("https://www.linkedin.com/in/ryushen/");
    expect(results[2]).toMatch(/StanLead has no link for Nobody Known\. Say so; never guess/);
  });
});

describe("the chat prompt", () => {
  it("says to list the mutuals by name and to give links only from tools", () => {
    const p = chatPrompt.build({ today: "2026-12-06", linkedin: true, tools: [], runs: [], network: { people: 0, nudges: 0 }, history: [], message: "who are the mutuals", steps: [], callsLeft: 8 });
    expect(p).toMatch(/run_mutuals .*name every mutual/);
    expect(p).toMatch(/Never say you only know the names in the paths/);
    expect(p).toMatch(/person_links with that name, then give the exact url it returned/);
    expect(p).toMatch(/never write a url that no tool returned/);
    expect(p).toMatch(/Links \(LinkedIn or any url\) only from tool results, never built/);
  });
});
