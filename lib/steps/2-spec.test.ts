import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEC_REPLY } from "../../eval/fixtures/research/world";
import { isFatal } from "../llm";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import { setFetchForTests, timeoutSignal } from "../http";
import { audienceTerms, cleanOrg, cleanSpec, cleanTies, spec, STRONG_MS, templateSpec } from "./2-spec";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const base = { ...SPEC_REPLY, namedTargets: [] as { name: string; org?: string | null; why: string }[] };

describe("cleanSpec", () => {
  it("dedupes, keeps at most 2 site:linkedin.com queries, and at most 10", () => {
    const s = cleanSpec({ ...base, queries: [
      ...SPEC_REPLY.queries, "Glow  Recipe creator partnerships TEAM", ...Array.from({ length: 12 }, (_, i) => `generic query ${i}`),
    ] });
    expect(s.queries.filter(q => q.includes("site:linkedin.com"))).toHaveLength(2);
    expect(s.queries.length).toBeLessThanOrEqual(10);
    expect(new Set(s.queries.map(q => q.toLowerCase().replace(/\s+/g, " "))).size).toBe(s.queries.length);
  });

  it("makes sure at least 3 queries name an example org, dropping org-less queries first", () => {
    const s = cleanSpec({ ...base, queries: Array.from({ length: 10 }, (_, i) => `beauty brand partnerships ${i}`) });
    const named = s.queries.filter(q => base.exampleOrgs.some(o => q.includes(o)));
    expect(named.length).toBeGreaterThanOrEqual(3);
    expect(s.queries).toHaveLength(10);
    expect(named).toContain('"Glow Recipe" Creator Partnerships Manager');
  });

  it("keeps named targets, without empty orgs", () => {
    const s = cleanSpec({ ...base, namedTargets: [{ name: " Ali Abdaal ", org: null, why: "named in the goal" }, { name: "", why: "x" }] });
    expect(s.namedTargets).toEqual([{ name: "Ali Abdaal", why: "named in the goal" }]);
  });

  it("strips notes from org names and drops orgs the note rules out (live: they went into quoted queries)", () => {
    expect(cleanOrg("Fuze (Toronto)")).toBe("Fuze");
    expect(cleanOrg(" Rangle.io  (Toronto) ")).toBe("Rangle.io");
    expect(cleanOrg("Cleveroad (not Canadian, skip)")).toBeNull();
    expect(cleanOrg("Acme (Skip)")).toBeNull();
    expect(cleanOrg("Glow Recipe")).toBe("Glow Recipe");
    const s = cleanSpec({
      ...base,
      exampleOrgs: ["Cleveroad (not Canadian, skip)", "Fuze (Toronto)", "Rangle.io (Toronto)", "Fuze"],
      namedTargets: [{ name: "Sam Lee", org: "Northwind (Vancouver)", why: "x" }],
      queries: ['"Fuze (Toronto)" team', '"Cleveroad (not Canadian, skip)" CTO', 'site:linkedin.com/in "CTO" "Rangle.io (Toronto)"'],
    });
    expect(s.exampleOrgs).toEqual(["Fuze", "Rangle.io"]);
    expect(s.namedTargets[0].org).toBe("Northwind");
    expect(s.queries).toContain('"Fuze" team');
    expect(s.queries).toContain('site:linkedin.com/in "CTO" "Rangle.io"');
    expect(s.queries.join(" ")).not.toMatch(/Cleveroad|\(/);
  });

  it("keeps at most 2 ties: the wave runs one query per tie", () => {
    expect(cleanTies(["a OR b", "c OR d", "e OR f"])).toEqual(["a OR b", "c OR d"]);
  });
});

// Erin's store and spec from live round 5 (c'): her own clients became a must-have.
const ERIN = {
  audience: "Founders ready to step into more visibility, seeking clarity and confidence",
  offers: [
    { title: "1:1 Coaching Call (90 mins)", kind: "coaching" as const, price: "$450" },
    { title: "21-Day Nervous System Reset (Self-led)", kind: "digital product" as const },
    { title: "EXPANSIVE MASTERMIND", kind: "community" as const },
  ],
  goal: { intent: "Get my first paid brand deal with an indie skincare brand", domain: "creator brand deals", constraints: [] },
  locations: ["Toronto"],
};

describe("A's audience is a preference, never a must-have (D44 follow-up 2)", () => {
  it("moves Erin's audience must-have to prefer and keeps the goal's own", () => {
    const s = cleanSpec({ ...base, mustHave: ["customers include women founders and entrepreneurs", "indie skincare brand"] }, ERIN);
    expect(s.mustHave).toEqual(["indie skincare brand"]);
    expect(s.prefer).toEqual(["customers include women founders and entrepreneurs"]);
  });

  it("keeps a true must-have, and the model's own prefer after a moved one (at most 3)", () => {
    const s = cleanSpec({ ...base, mustHave: ["agency experienced with B2B SaaS websites", "based in Toronto", "serves founders seeking visibility"],
      prefer: ["podcast audience over 10k", "wellness focus", "Canadian brand"] }, ERIN);
    expect(s.mustHave).toEqual(["agency experienced with B2B SaaS websites", "based in Toronto"]);
    expect(s.prefer).toEqual(["serves founders seeking visibility", "podcast audience over 10k", "wellness focus"]);
  });

  it("never treats a goal word as the audience's, even when the audience shares it", () => {
    const own = { audience: "women over 40 who love skincare", offers: [{ title: "Oily Skin Routine Course" }], goal: ERIN.goal };
    expect([...audienceTerms(own)].sort()).toEqual(["course", "oily", "routine", "skin", "women"]);
    const s = cleanSpec({ ...base, mustHave: ["indie skincare brand", "customers include women over 40"] }, own);
    expect(s.mustHave).toEqual(["indie skincare brand"]);
    expect(s.prefer).toEqual(["customers include women over 40"]);
  });

  it("changes nothing without a store, and leaves prefer out when empty", () => {
    const s = cleanSpec({ ...base, mustHave: ["customers include women founders"] });
    expect(s.mustHave).toEqual(["customers include women founders"]);
    expect(s).not.toHaveProperty("prefer");
  });

  it("uses the store from the snapshot in the step", async () => {
    fakeNet({ llm: p => (p.startsWith("About the user:") ? { ...SPEC_REPLY, mustHave: ["customers include women founders and entrepreneurs", "indie skincare brand"] } : undefined) });
    const { ctx, events } = makeTestCtx({ normalized: { aboutA: "Coach", aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: [], ...ERIN } }, { step: "spec" });
    await spec.run(ctx);
    expect(ctx.snap.spec!.mustHave).toEqual(["indie skincare brand"]);
    expect(events.find(e => e.type === "spec.ready")).toMatchObject({ spec: { prefer: ["customers include women founders and entrepreneurs"] } });
  });
});

describe("step 2 · spec", () => {
  it("emits spec.ready with the strong model's cleaned spec", async () => {
    const net = fakeNet({ llm: p => (p.startsWith("About the user:") ? SPEC_REPLY : undefined) });
    const { ctx, events } = makeTestCtx({}, { step: "spec" });
    await spec.run(ctx);
    expect(net.llm.map(c => c.model)).toEqual(["test/strong"]);
    expect(net.llm[0].prompt).toContain('Include 2 of the form\n              site:linkedin.com/in "<role>" "<org>"');
    expect(events.find(e => e.type === "spec.ready")).toMatchObject({ spec: { roles: SPEC_REPLY.roles } });
    expect(ctx.snap.spec!.queries.filter(q => q.includes("site:linkedin.com"))).toHaveLength(2);
  });

  it("retries with the fast model when the strong one fails", async () => {
    const net = fakeNet({ llm: (p, model) => (model === "test/fast" ? SPEC_REPLY : "not json at all") });
    const { ctx } = makeTestCtx({}, { step: "spec" });
    await spec.run(ctx);
    expect(net.llm.map(c => c.model)).toEqual(["test/strong", "test/strong", "test/fast"]);   // strong + its corrective retry
    expect(ctx.snap.spec!.roles).toEqual(SPEC_REPLY.roles);
  });

  it("falls back to a template spec built from the goal when both fail", async () => {
    fakeNet({ llm: () => ({ nope: true }) });
    const { ctx, events } = makeTestCtx({ goal: "get on a cooking podcast" }, { step: "spec" });
    await spec.run(ctx);
    expect(ctx.snap.spec).toEqual(templateSpec({ intent: "get on a cooking podcast", domain: "", constraints: [] }));
    expect(ctx.snap.spec!.queries).toEqual(["get on a cooking podcast partnerships manager", "get on a cooking podcast team"]);
    expect(events.some(e => e.type === "spec.ready")).toBe(true);
  });

  it("caps a slow strong call so the fast retry still answers inside the step's 12 s", async () => {
    // The strong model hangs until aborted; the fast one answers at once.
    setFetchForTests(async (input, init) => {
      const body = JSON.parse(String(init?.body)) as { model: string };
      if (body.model === "test/strong") {
        await new Promise((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError"))));
      }
      return Response.json({ id: "g", object: "chat.completion", created: 1, model: body.model,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(SPEC_REPLY) } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    const { ctx, events } = makeTestCtx({}, { step: "spec", signal: timeoutSignal(spec.timeoutMs) });
    const p = spec.run(ctx);
    await vi.advanceTimersByTimeAsync(STRONG_MS + 100);
    await p;
    vi.useRealTimers();
    expect(STRONG_MS).toBeLessThan(spec.timeoutMs - 3_000);
    expect(ctx.snap.spec!.roles).toEqual(SPEC_REPLY.roles);
    expect(events.some(e => e.type === "spec.ready")).toBe(true);
  });

  it("lets a fatal error (no key) end the run instead of falling back", async () => {
    resetNet();          // the env is re-read on the next call
    vi.stubEnv("OPENROUTER_API_KEY", "");
    const { ctx } = makeTestCtx({}, { step: "spec" });
    const err = await spec.run(ctx).then(() => null, e => e);
    expect(isFatal(err)).toBe(true);
    expect(ctx.snap.spec).toBeUndefined();
  });
});
