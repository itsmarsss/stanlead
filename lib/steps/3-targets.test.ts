import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, SPEC_REPLY, URL, llmReply, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, peopleUrl, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import type { RunSnapshot, TargetSpec } from "../types";
import { cleanSpec } from "./2-spec";
import { queriesFor, retryBudget, retryQueries, targets } from "./3-targets";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const SPEC: TargetSpec = cleanSpec(SPEC_REPLY);
const A = { a: { id: "a", name: "Kay Brooks", aliases: [], handles: ["@kaybeauty"], urls: [] } };
const found = (evs: RunEvent[]) => evs.flatMap(e => (e.type === "target.found" ? [e.target] : []));
const run = async (w: FakeWorld, snap: Partial<RunSnapshot> = {}) => {
  const net = fakeNet(w);
  const { ctx, events } = makeTestCtx({ goal: GOAL, spec: SPEC, people: A, ...snap }, { step: "targets" });
  await targets.run(ctx);
  return { net, ctx, events };
};

describe("step 3 · targets", () => {
  it("finds named people from LinkedIn results (never fetched) and pages, checks quotes, scores, then emits 3 at most", async () => {
    const { net, ctx, events } = await run(world);
    expect(net.all.some(u => /linkedin\.com/.test(u))).toBe(false);
    expect(net.pages).toContain(URL.team);
    const ts = found(events);
    expect(ts.map(t => [t.person.name, t.person.org, t.fit, t.sourceUrl])).toEqual([
      ["Maya Lee", "Glow Recipe", 0.94, URL.mayaLi],
      ["Dev Rao", "Topicals", 0.88, URL.devLi],
    ]);
    expect(ts[0].fitReason).toBe("Runs creator deals at a brand in your niche");
    // Targets are emitted only after scoring: every Found line comes first.
    const lastFound = events.map(e => e.type).lastIndexOf("step.progress");
    expect(lastFound).toBeLessThan(events.findIndex(e => e.type === "target.found"));
    // Nina's quote isn't on the page; Kay is A.
    const names = Object.values(ctx.snap.people).map(p => p.name);
    expect(names).toContain("Priya Shah");
    expect(names).not.toContain("Nina Volkova");
    expect(Object.keys(ctx.snap.people).filter(id => ctx.snap.people[id].name === "Kay Brooks")).toEqual(["a"]);
    expect(ctx.snap.targets.map(t => t.person.id)).toEqual(ts.map(t => t.person.id));
    // The fit call scored everyone at once, with the named flag.
    const fit = net.llm.find(c => c.prompt.includes("Score each person 0-1"))!;
    expect(fit.model).toBe("test/strong");
    expect(fit.prompt).toContain('"named":false');
  });

  it("puts a named target first (Ali Abdaal's podcast), plus a reachable decider", async () => {
    const spec = cleanSpec({ ...SPEC_REPLY, namedTargets: [{ name: "Ali Abdaal", org: null, why: "the goal names him" }], exampleOrgs: [], queries: ["Deep Dive podcast guest booker"] });
    const team = "https://deepdive.example/team";
    const w: FakeWorld = {
      search: q => /^"Ali Abdaal"$/.test(q)
        ? [{ url: "https://video.example/ali", title: "Ali Abdaal - Videos", text: "Ali Abdaal is a doctor turned YouTuber who hosts the Deep Dive podcast every week." }]
        : /guest booker/.test(q) ? [{ url: team, title: "Deep Dive team" }] : [],
      pages: { [team]: htmlPage("Deep Dive team", ["Hannah Reed, guest booker for Deep Dive with Ali Abdaal, reads every pitch herself."]) },
      llm: p => {
        if (p.startsWith("From this page")) return peopleUrl(p) === team
          ? { people: [{ name: "Hannah Reed", role: "Guest booker", org: "Deep Dive", quote: "Hannah Reed, guest booker for Deep Dive with Ali Abdaal, reads every pitch herself." }] }
          : { people: [] };
        if (p.includes("Score each person 0-1")) {
          const ids = [...p.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
          return { scores: ids.map(id => ({ id, fit: id.startsWith("ali") ? 0.4 : 0.8, reason: "x" })) };
        }
        return undefined;
      },
    };
    const { events } = await run(w, { spec, goal: "get on Ali Abdaal's podcast" });
    const ts = found(events);
    expect(ts.map(t => [t.person.name, t.named])).toEqual([["Ali Abdaal", true], ["Hannah Reed", false]]);
    expect(ts[0].sourceQuote).toBe("Ali Abdaal is a doctor turned YouTuber who hosts the Deep Dive podcast every week.");
    expect(queriesFor(spec).slice(0, 2)).toEqual(['"Ali Abdaal"', '"Ali Abdaal" interview OR podcast']);
  });

  it("drops A's own orgs and one-word names", async () => {
    const w: FakeWorld = { ...world, llm: p => (p.startsWith("From this page")
      ? { people: [{ name: "Priya", role: "Lead", org: "Glow Recipe", quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023" }] }
      : llmReply(p)) };
    const { events, ctx } = await run(w, {
      normalized: { aboutA: "", goal: { intent: GOAL, domain: "", constraints: [] }, aliases: [], handles: [], orgs: ["Glow Recipe Inc."], isCreator: true, styleSamples: [] },
    });
    expect(found(events).map(t => t.person.name)).toEqual(["Dev Rao"]);     // Maya works at A's org
    expect(Object.values(ctx.snap.people).map(p => p.name)).not.toContain("Priya");
  });

  it("retries once with example-org queries when no target qualifies", async () => {
    const retry = retryQueries(SPEC);
    expect(retry).toEqual(['"Glow Recipe" team OR about', 'site:linkedin.com/in "Creator Partnerships Manager" "Glow Recipe"', '"Topicals" team OR about', 'site:linkedin.com/in "Creator Partnerships Manager" "Topicals"']);
    let retried = false;
    const w: FakeWorld = {
      ...world,
      search: (q, d) => {
        if (retry.map(x => x.replace("site:linkedin.com/in ", "")).includes(q)) retried = true;
        return retried ? world.search!(q, d) : [];
      },
    };
    const { events, ctx, net } = await run(w);
    expect(ctx.snap.retriedTargets).toBe(true);
    expect(net.queries).toContain("\"Glow Recipe\" team OR about");
    expect(found(events).map(t => t.person.name)).toContain("Maya Lee");
  });

  it("reads at most 12 pages", async () => {
    // 5 results for each of the 4 non-LinkedIn queries: 20 pages on offer.
    const spec = { ...SPEC, queries: ["q one", "q two", "q three", "q four"] };
    const first = spec.queries;
    const w: FakeWorld = { ...world, search: (q, d) => (d.length ? [] : Array.from({ length: 5 }, (_, i) => ({ url: `https://many.example/q${first.indexOf(q)}/${i}`, title: q }))) };
    const { net, ctx } = await run(w, { spec });
    expect(first.length * 5).toBeGreaterThan(12);
    expect(net.pages.filter(u => /^https:\/\/many\.example\/q\d/.test(u))).toHaveLength(12);
    expect(ctx.snap.retriedTargets).toBe(true);     // nothing found, so the example-org retry ran too
  });

  it("records an unnamed candidate with no org as rejected and never sends them to the fit call", async () => {
    const w: FakeWorld = { ...world, llm: p => (p.startsWith("From this page") && peopleUrl(p) === URL.team
      ? { people: [
        { name: "Priya Shah", role: "Brand Marketing Lead", org: "Glow Recipe", quote: "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023" },
        { name: "Nina Volkova", role: "VP Global Partnerships", org: null, quote: "Nina Volkova leads global partnerships at Glow Recipe." },
      ] }
      : llmReply(p)) };
    const pages = { ...world.pages, [URL.team]: htmlPage("Glow Recipe team", ["Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023 after six years in beauty retail.", "Nina Volkova leads global partnerships at Glow Recipe."]) };
    const { ctx, net } = await run({ ...w, pages });
    const nina = Object.values(ctx.snap.people).find(p => p.name === "Nina Volkova")!;
    expect(nina).toBeDefined();
    expect(ctx.snap.rejected.filter(r => r.to === nina.id)).toEqual([
      { url: URL.team, from: "targets", to: nina.id, quote: "Nina Volkova leads global partnerships at Glow Recipe.", reason: "target_no_org" },
    ]);
    const fit = net.llm.filter(c => c.prompt.includes("Score each person 0-1"));
    expect(fit.length).toBeGreaterThan(0);
    expect(fit.some(c => c.prompt.includes("Nina Volkova"))).toBe(false);
    expect(fit.some(c => c.prompt.includes("Priya Shah"))).toBe(true);
  });

  it("gives the retry round's fit call as long as round 1's took, plus a margin", () => {
    expect(retryBudget(12_000, 6_000)).toBe(24_000 - 12_000 - 7_500);
    expect(retryBudget(6_000, 1_000)).toBe(24_000 - 6_000 - 4_000);   // reserve floor
    expect(retryBudget(11_000, null)).toBe(24_000 - 11_000 - 8_000);  // round 1 scored nobody
    expect(retryBudget(23_000, 9_000)).toBe(2_000);                    // never under the floor
  });
});
