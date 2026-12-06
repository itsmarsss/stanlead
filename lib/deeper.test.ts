// The go-deeper pass (D50): POST /api/run/:id/deeper streams deeper.started, ring-2 people and the
// re-rank, ends on deeper.done, and stops at its budget with what it found.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as deeperPOST } from "@/app/api/run/[id]/deeper/route";
import type { RunEvent } from "./events";
import { RunHandle, registry } from "./registry";
import { canStartDeeper, deeper, phase2 } from "./runner";
import { RunEventSchema } from "./schemas";
import { rankPaths } from "./steps/6-rank";
import { DEEPER_MS, MAX_PAIR_QUERIES, planDeeper } from "./steps/deeper";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "./testing/fakeNet";
import type { Person, RunSnapshot } from "./types";

beforeEach(() => stubKeys());
afterEach(() => { resetNet(); registry.clear(); vi.useRealTimers(); });

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });
const PAIR = "https://papers.example/payments";
const WORKSHOP = "https://stripe.example/blog/merchant-workshop";

// Kenny knows Nicolas (Shopify, same org as Leonice: a company path). Priya, around Leonice, works at
// Stripe. The web says Nicolas co-wrote a paper with Priya, and Priya ran a workshop with Omar.
function world(): FakeWorld {
  return {
    search: q => q === `"Nicolas Grasset" "Priya Rao"` ? [{ url: PAIR, title: "Payments paper" }]
      : q === `"Priya Rao" "Stripe"` ? [{ url: WORKSHOP, title: "Stripe merchant workshop" }] : [],
    pages: {
      [PAIR]: htmlPage("Payments paper", ["Nicolas Grasset co-wrote the payments paper with Priya Rao of Stripe last spring."], [], "2026-04-01"),
      [WORKSHOP]: htmlPage("Stripe merchant workshop", ["Priya Rao and Omar Diaz ran the Stripe merchant workshop together in Toronto."], [], "2026-05-01"),
    },
    llm: p => {
      const k = orbitKey(p);
      if (k?.url === PAIR && k.focal === "Priya Rao") return { people: [{ name: "Nicolas Grasset", handle: null, role: null, org: null, ring: "linked", relation: "coauthored", quote: "Nicolas Grasset co-wrote the payments paper with Priya Rao of Stripe" }] };
      if (k?.url === WORKSHOP && k.focal === "Priya Rao") return { people: [
        { name: "Omar Diaz", handle: null, role: "Engineer", org: "Stripe", ring: "linked", relation: "collaborated", quote: "Priya Rao and Omar Diaz ran the Stripe merchant workshop together" },
        // Not on the page: rejected, never stored (rule 1).
        { name: "Zed Nobody", handle: null, role: null, org: null, ring: "linked", relation: "collaborated", quote: "Zed Nobody and Priya Rao built the Stripe checkout together" },
      ] };
      if (k) return { people: [] };
      return undefined;
    },
  };
}

function run(status: RunSnapshot["status"]): RunHandle {
  const leonice = person("leonice", "Leonice Cheung", { org: "Shopify", headline: "Product Manager" });
  const snap: RunSnapshot = {
    ...emptySnapshot({ name: "Kenny Wu", links: [] }, "PM chat at Shopify"),
    id: `r_deep_${status}`, status,
    targets: [{ person: leonice, fit: 0.75, fitReason: "", sourceUrl: "https://shop.example/careers", sourceQuote: "", named: false }],
  };
  Object.assign(snap.people, {
    leonice,
    nicolas: person("nicolas", "Nicolas Grasset", { org: "Shopify", orgEvidence: { url: "https://shop.example/team", quote: "Nicolas Grasset, Shopify" } }),
    priya: person("priya", "Priya Rao", { org: "Stripe", headline: "Researcher" }),
  });
  snap.edges.push({ id: "cd", from: "priya", to: "leonice", relation: "worked_with", evidenceUrl: "https://blog.example/cd",
    evidenceQuote: "Priya Rao worked with Leonice Cheung on the merchant study", evidenceVia: "page", pageDate: "unknown", confidence: 0.8, foundVia: [] });
  snap.near.leonice = [{ personId: "priya", ring: "linked" }, { personId: "nicolas", ring: "org" }];
  snap.knows.nicolas = { personId: "nicolas", closeness: 2, at: 1 };
  if (status === "completed") snap.paths = rankPaths(snap);
  const h = new RunHandle(snap);
  h.phase = status === "completed" ? 2 : 1;
  registry.set(snap.id, h);
  return h;
}

const sse = async (res: Response): Promise<RunEvent[]> =>
  (await res.text()).split("\n\n").filter(b => b.startsWith("id:")).map(b => JSON.parse(b.split("\ndata: ")[1]) as RunEvent);
const post = (id: string, body: unknown = {}) =>
  deeperPOST(new Request(`http://x/api/run/${id}/deeper`, { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });

describe("planDeeper", () => {
  it("expands each live target's strongest ring-1 people with an org, and pairs A's people with them", () => {
    const h = run("ready");
    const plan = planDeeper(h.snap);
    expect(plan.dIds).toEqual(["leonice"]);
    expect(plan.beam.map(b => b.cId)).toEqual(["priya"]);       // Nicolas is A's tap: never expanded
    expect(plan.beam[0].queries[0]).toBe(`"Priya Rao" "Stripe"`);
    expect(plan.beam[0].queries.some(q => q.startsWith("site:"))).toBe(false);
    expect(plan.pairs.map(p => p.query)).toEqual([`"Nicolas Grasset" "Shopify"`, `"Nicolas Grasset" "Priya Rao"`]);
    expect(plan.pairs.length).toBeLessThanOrEqual(MAX_PAIR_QUERIES);
  });
});

describe("POST /api/run/:id/deeper", () => {
  it("streams ring-2 people with via, finds the chain, re-ranks, and ends on deeper.done", async () => {
    const net = fakeNet(world());
    const h = run("completed");
    expect(h.snap.paths!.map(p => p.kind)).toEqual(["company"]);
    const evs = await sse(await post(h.snap.id));
    for (const e of evs) expect(RunEventSchema.safeParse(e).success, e.type).toBe(true);
    expect(evs[0]).toMatchObject({ type: "deeper.started", dIds: ["leonice"], around: ["priya"] });
    const omar = evs.find(e => e.type === "person.near" && e.person.name === "Omar Diaz");
    expect(omar).toMatchObject({ dId: "leonice", ring: "linked", via: "priya", depth: 2 });
    // Nicolas was already around Leonice: his new link to Priya arrives as edge.added, via Priya.
    expect(evs.find(e => e.type === "edge.added" && e.personId === "nicolas")).toMatchObject({ via: "priya", depth: 2 });
    expect(h.snap.near.leonice.filter(n => n.depth === 2).map(n => h.snap.people[n.personId].name)).toEqual(["Omar Diaz"]);
    expect(Object.values(h.snap.people).some(p => p.name === "Zed Nobody")).toBe(false);
    expect(h.snap.rejected.some(r => r.to === "Zed Nobody")).toBe(true);
    // The chain outranks the 0.35 company path, so steps 6 and 7 ran again.
    const ranked = evs.filter(e => e.type === "path.ranked").at(-1)!;
    expect(ranked.type === "path.ranked" && ranked.paths[0].nodes).toEqual(["a", "nicolas", "priya", "leonice"]);
    expect(h.snap.paths![0].kind).toBe("chain");
    expect(evs.at(-1)).toMatchObject({ type: "deeper.done", added: 1, paths: 2 });
    expect(h.snap.deeper?.added.map(id => h.snap.people[id].name)).toEqual(["Omar Diaz"]);
    expect(h.snap.status).toBe("completed");
    expect(net.queries).toContain(`"Nicolas Grasset" "Priya Rao"`);
  });

  it("404s an unknown run or target, 409s while busy, 400s a bad body", async () => {
    fakeNet(world());
    expect((await post("r_nope")).status).toBe(404);
    const h = run("researching");
    expect((await post(h.snap.id, { dId: "nobody" })).status).toBe(404);
    expect((await post(h.snap.id)).status).toBe(409);
    expect((await post(h.snap.id, { extra: 1 })).status).toBe(400);
    expect(canStartDeeper(h)).toBe(false);
  });

  it("on a ready run researches only, and phase 2 ranks the chain afterwards", async () => {
    fakeNet(world());
    const h = run("ready");
    await deeper(h);
    expect(h.events.some(e => e.type === "path.ranked")).toBe(false);
    expect(h.events.at(-1)).toMatchObject({ type: "deeper.done", added: 1, paths: 2 });
    expect(rankPaths(h.snap)[0].kind).toBe("chain");
  });
});

describe("the budget", () => {
  it("stops at DEEPER_MS with what it has, and phase 2 can stop it sooner", async () => {
    vi.useFakeTimers();
    fakeNet(world(), () => 10 * DEEPER_MS);         // every request hangs past the budget
    const h = run("ready");
    const done = deeper(h);
    expect(canStartDeeper(h)).toBe(false);
    await vi.advanceTimersByTimeAsync(DEEPER_MS - 1_000);
    expect(h.events.some(e => e.type === "deeper.done")).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    await done;
    expect(h.events.at(-1)).toMatchObject({ type: "deeper.done", added: 0, partial: true });
    expect(h.snap.deeper?.partial).toBe(true);
    expect(canStartDeeper(h)).toBe(true);

    // Find my path during a pass stops it at once and ranks.
    const h2 = run("ready");
    h2.snap.id = "r_deep_two";
    const again = deeper(h2);
    const ranked = phase2(h2, {}, []);
    await vi.advanceTimersByTimeAsync(10);
    await again;
    await ranked;
    expect(h2.events.find(e => e.type === "deeper.done")).toMatchObject({ partial: true });
    expect(h2.snap.status).toBe("completed");
  });
});
