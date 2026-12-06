import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, SPEC_REPLY, URL, llmReply, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, peopleUrl, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import type { RunSnapshot, TargetSpec } from "../types";
import { cleanSpec } from "./2-spec";
import { applyViolation, budgets, byOrgTurns, choose, fitChunks, focusOrgs, knownOrgs, mentionOrg, mustHaves, queriesFor, retryBudget, retryQueries, searchSources, spread, targetOrg, targets, weakPicks } from "./3-targets";

const BUDGETS = { ...budgets };
beforeEach(() => stubKeys());
afterEach(() => { resetNet(); Object.assign(budgets, BUDGETS); });

const SPEC: TargetSpec = cleanSpec(SPEC_REPLY);
const A = { a: { id: "a", name: "Kay Brooks", aliases: [], handles: ["@kaybeauty"], urls: [] } };
const found = (evs: RunEvent[]) => evs.flatMap(e => (e.type === "target.found" ? [e.target] : []));
const run = async (w: FakeWorld, snap: Partial<RunSnapshot> = {}, latency?: (url: string) => number) => {
  const net = fakeNet(w, latency);
  const { ctx, events } = makeTestCtx({ goal: GOAL, spec: SPEC, people: structuredClone(A), ...snap }, { step: "targets" });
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
        { name: "Nina Volkova", role: "VP Global Partnerships", org: null, quote: "Nina Volkova leads global partnerships for the brand." },
      ] }
      : llmReply(p)) };
    const pages = { ...world.pages, [URL.team]: htmlPage("Glow Recipe team", ["Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023 after six years in beauty retail.", "Nina Volkova leads global partnerships for the brand."]) };
    const { ctx, net } = await run({ ...w, pages });
    const nina = Object.values(ctx.snap.people).find(p => p.name === "Nina Volkova")!;
    expect(nina).toBeDefined();
    expect(ctx.snap.rejected.filter(r => r.to === nina.id)).toEqual([
      { url: URL.team, from: "targets", to: nina.id, quote: "Nina Volkova leads global partnerships for the brand.", reason: "target_no_org",
        detail: "no org on the page to tell Nina Volkova from namesakes" },
    ]);
    const fit = net.llm.filter(c => c.prompt.includes("Score each person 0-1"));
    expect(fit.length).toBeGreaterThan(0);
    expect(fit.some(c => c.prompt.includes("Nina Volkova"))).toBe(false);
    expect(fit.some(c => c.prompt.includes("Priya Shah"))).toBe(true);
  });

  it("takes a missing org from a known org the quote names, so the person isn't rejected", async () => {
    const w: FakeWorld = { ...world, llm: p => (p.startsWith("From this page") && peopleUrl(p) === URL.team
      ? { people: [{ name: "Nina Volkova", role: "VP Global Partnerships", org: null, quote: "Nina Volkova leads global partnerships at Glow Recipe." }] }
      : llmReply(p)) };
    const pages = { ...world.pages, [URL.team]: htmlPage("Our team", ["Nina Volkova leads global partnerships at Glow Recipe."]) };
    const { ctx, events } = await run({ ...w, pages });
    const nina = Object.values(ctx.snap.people).find(p => p.name === "Nina Volkova")!;
    expect(nina.org).toBe("Glow Recipe");
    expect(ctx.snap.rejected.some(r => r.to === nina.id)).toBe(false);
    expect(events.some(e => e.type === "debug" && e.detail.tag === "targets:org-from-text" && e.detail.note?.startsWith("Nina Volkova @ Glow Recipe"))).toBe(true);
  });

  // Live round 4 (goals c and d): each of these was rejected as target_no_org.
  it("reads a known org from a role, quote or snippet headline when the mention has none", () => {
    const c = knownOrgs({ exampleOrgs: ["Cocokind", "Naturium", "Province Apothecary", "Versed"], namedTargets: [{ name: "Ali Abdaal", org: "Deep Dive (podcast)", why: "" }] });
    expect(c).toEqual(["Cocokind", "Naturium", "Province Apothecary", "Versed", "Deep Dive"]);
    const d = ["University of Toronto Donnelly Centre", "Princess Margaret Cancer Centre", "Lunenfeld-Tanenbaum Research Institute"];
    expect(mentionOrg({ orgText: "Senior Scientist at Princess Margaret Cancer Centre, University Health Network\nToronto, Ontario, Canada (CA)" }, d))
      .toEqual({ org: "Princess Margaret Cancer Centre", via: "known org in text" });
    expect(mentionOrg({ orgText: "Assistant Professor, Department of Molecular Genetics (Investigator, Lunenfeld-Tanenbaum Research Institute)\nAssistant Professor, Department of Molecular Genetics, University of Toronto" }, d))
      .toEqual({ org: "Lunenfeld-Tanenbaum Research Institute", via: "known org in text" });
    expect(mentionOrg({ orgText: "Marketing Manager, Naturium at E.L.F. Beauty" }, c).org).toBe("Naturium");
    // The org it came with wins; no known org (or a lowercase common word) gives none.
    expect(mentionOrg({ org: "Glossier", orgText: "ex Naturium" }, c)).toEqual({ org: "Glossier" });
    expect(mentionOrg({ orgText: "Influencer Marketing Consultant, well versed in beauty" }, c)).toEqual({});
    expect(mentionOrg({ orgText: "Assistant Professor, University of Toronto" }, d)).toEqual({});
  });

  it("gives the retry round's fit call as long as round 1's took, plus a margin", () => {
    expect(retryBudget(12_000, 6_000)).toBe(24_000 - 12_000 - 7_500);
    expect(retryBudget(6_000, 1_000)).toBe(24_000 - 6_000 - 4_000);   // reserve floor
    expect(retryBudget(11_000, null)).toBe(24_000 - 11_000 - 8_000);  // round 1 scored nobody
    expect(retryBudget(23_000, 9_000)).toBe(2_000);                    // never under the floor
  });
});

// A seeded shuffle of arrival order: every request (search, page, model) waits 0-30 ms.
const jitter = (seed: number) => {
  let x = seed;
  return () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x % 31; };
};
// A tiny stable hash, so the fake fit score depends on the whole prompt (like a real model that
// scores relative to whoever else is in the list): a different prompt gives different scores.
const h = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

// n pages x 3 people with an org (5 pages per query): 24+ candidates, so round 1's early stop matters.
const ORGS = ["Acme Studio", "Brightside", "Corefield", "Dunmore", "Eastlake", "Foxglove", "Greyline", "Harbor Works", "Ivory Lane", "Juniper", "Kestrel", "Linden", "Marlow", "Northgate"];
const QS = ["q one", "q two", "q three"];
const many = (n = 8): { world: FakeWorld; spec: TargetSpec } => {
  const urls = ORGS.slice(0, n).map((_, i) => `https://agency${i}.example/team`);
  const people = (i: number) => ["Ana", "Ben", "Cal"].map(f => ({ name: `${f} ${ORGS[i].split(" ")[0]}son`, role: "Founder", org: ORGS[i], quote: `${f} ${ORGS[i].split(" ")[0]}son, Founder, runs ${ORGS[i]} from Toronto.` }));
  const world: FakeWorld = {
    search: q => (QS.includes(q) ? urls.slice(QS.indexOf(q) * 5, QS.indexOf(q) * 5 + 5) : []).map(url => ({ url, title: "Team" })),
    pages: Object.fromEntries(urls.map((u, i) => [u, htmlPage("Team", people(i).map(p => p.quote), [], "2025-01-01")])),
    llm: p => {
      if (p.startsWith("From this page")) return { people: people(urls.indexOf(peopleUrl(p)!)) };
      if (p.includes("Score each person 0-1")) {
        const ids = [...p.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
        return { scores: ids.map(id => ({ id, fit: (h(p + id) % 100) / 100, reason: `r${h(p + id) % 1000}` })) };
      }
      return undefined;
    },
  };
  return { world, spec: { ...SPEC, queries: QS.slice(0, Math.ceil(n / 5)), exampleOrgs: [], namedTargets: [] } };
};

describe("step 3 is deterministic (D41)", () => {
  it("picks the same targets with the same scores when pages and model replies arrive in a different order", async () => {
    const { world: w, spec } = many();
    const picks: unknown[] = [];
    const fits: string[][] = [];
    for (const seed of [1, 2, 3]) {
      const { events, net } = await run(w, { spec }, (() => { const r = jitter(seed); return () => r(); })());
      picks.push(found(events).map(t => [t.person.id, t.fit, t.fitReason, t.sourceUrl]));
      fits.push(net.llm.filter(c => c.prompt.includes("Score each person 0-1")).map(c => c.prompt).sort());
      resetNet();
      stubKeys();
    }
    expect((picks[0] as unknown[]).length).toBeGreaterThan(0);
    expect(picks[1]).toEqual(picks[0]);
    expect(picks[2]).toEqual(picks[0]);
    // The fit calls themselves are identical, so a warm cache answers them all.
    expect(fits[1]).toEqual(fits[0]);
    expect(fits[2]).toEqual(fits[0]);
  });

  it("stops round 1 on the first pages in search order, not the first to answer", async () => {
    const { world: w, spec } = many(14);
    // The last pages answer first: arrival order would stop on them.
    const slow = (url: string) => { const m = url.match(/agency(\d+)/); return m ? 150 - Number(m[1]) * 10 : 0; };
    const { ctx } = await run(w, { spec }, slow);
    const orgs = new Set(Object.values(ctx.snap.people).flatMap(p => (p.org ? [p.org] : [])));
    // 12 people are in after 4 pages, but round 1 reads at least 10 (in search order) before it stops.
    expect([...orgs].sort()).toEqual(ORGS.slice(0, 10).sort());
  });

  it("reads 10+ pages before fit on a cold run whose searches are slow (extraction's clock starts at the first page)", async () => {
    // The last search takes 900 ms of a 1 s extraction window. With one clock from the round's
    // start, reading began only when every search was in, and most pages missed the cut (live
    // round 3). Now the other searches' 10 pages are read while it's still out.
    // Every duration is 4x the original 2 s / 1 s / 3 s, 900 ms: same ratios, so the same property,
    // with room for event-loop lag when the machine is loaded (it flaked under parallel suites).
    Object.assign(budgets, { searchMs: 8_000, extractMs: 4_000, round1Ms: 12_000 });
    const { world: w, spec } = many(12);
    let searches = 0;
    const latency = (url: string) => (url === "https://api.exa.ai/search" ? (++searches === 3 ? 3_600 : 40) : /agency/.test(url) ? 160 : 20);
    const { ctx, net } = await run(w, { spec }, latency);
    // People go in only when their page is applied, and every page is applied before the fit call.
    const orgs = new Set(Object.values(ctx.snap.people).flatMap(p => (p.org ? [p.org] : [])));
    expect(orgs.size).toBeGreaterThanOrEqual(10);
    expect(net.llm.some(c => c.prompt.includes("Score each person 0-1"))).toBe(true);
  });

  it("gives the same targets and fit prompts whatever order slow searches and pages answer in", async () => {
    const { world: w, spec } = many(14);
    const picks: unknown[] = [];
    const fits: string[][] = [];
    for (const seed of [4, 5, 6]) {
      const r = jitter(seed);
      const latency = (url: string) => (url === "https://api.exa.ai/search" ? r() * 8 : r());
      const { events, net } = await run(w, { spec }, latency);
      picks.push(found(events).map(t => [t.person.id, t.fit, t.fitReason, t.sourceUrl]));
      fits.push(net.llm.filter(c => c.prompt.includes("Score each person 0-1")).map(c => c.prompt).sort());
      resetNet();
      stubKeys();
    }
    expect((picks[0] as unknown[]).length).toBeGreaterThan(0);
    expect(picks[1]).toEqual(picks[0]);
    expect(picks[2]).toEqual(picks[0]);
    expect(fits[1]).toEqual(fits[0]);
    expect(fits[2]).toEqual(fits[0]);
  });

  it("splits fit calls by a hash of the id, so adding someone changes one prompt only", () => {
    const ps = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}@x` }));
    const a = fitChunks(ps), b = fitChunks([...ps].reverse());
    expect(b).toEqual(a);
    const c = fitChunks([...ps, { id: "new@x" }]);
    expect(c.filter(chunk => !a.some(x => JSON.stringify(x) === JSON.stringify(chunk)))).toHaveLength(1);
  });

  it("chooses the same targets whatever order the candidates come in", () => {
    const c = (pid: string, src: number, extra: object = {}) => ({ pid, name: pid, role: "Founder", org: "X " + pid, url: "u", quote: "q", named: -1, src, ...extra });
    const cs = [c("b", 2), c("a", 1), c("d", 4), c("c", 3), c("n", 9, { named: 0, role: undefined })];
    const scores = new Map([["a", { fit: 0.7, reason: "" }], ["b", { fit: 0.7, reason: "" }], ["c", { fit: 0.9, reason: "" }], ["d", { fit: 0.4, reason: "" }]]);
    const ids = (xs: typeof cs) => choose(xs, scores, SPEC, 3).map(x => x.c.pid);
    expect(ids(cs)).toEqual(["n", "c", "a"]);
    expect(ids([...cs].reverse())).toEqual(["n", "c", "a"]);
  });
});

describe("step 3 · when nobody reaches the pick line (D41 follow-up)", () => {
  it("returns the best-scored candidates flagged weak instead of nothing", async () => {
    const { world: w, spec } = many(4);
    const low: FakeWorld = { ...w, llm: p => {
      if (!p.includes("Score each person 0-1")) return w.llm!(p, "");
      const ids = [...p.matchAll(/"id":"([^"]+)"/g)].map(m => m[1]);
      return { scores: ids.map(id => ({ id, fit: id.startsWith("ben-") ? 0.3 : 0.2, reason: "Unclear fit" })) };
    } };
    const { events, ctx } = await run(low, { spec });
    const ts = found(events);
    expect(ts).toHaveLength(3);
    expect(ts.every(t => t.weak === true)).toBe(true);
    expect(ts.map(t => t.fit)).toEqual([0.3, 0.3, 0.3]);
    expect(ts.map(t => t.person.name)).toEqual(["Ben Acmeson", "Ben Brightsideson", "Ben Corefieldson"]);   // search order breaks the tie
    expect(ctx.snap.searchSources?.map(s => s.url)).toEqual([0, 1, 2, 3].map(i => `https://agency${i}.example/team`));
  });

  it("keeps the pages it read as sources when there is nobody at all", async () => {
    const { world: w, spec } = many(3);
    const empty: FakeWorld = { ...w, llm: p => (p.startsWith("From this page") ? { people: [] } : w.llm!(p, "")) };
    const { events, ctx } = await run(empty, { spec });
    expect(found(events)).toEqual([]);
    expect(ctx.snap.searchSources).toEqual([0, 1, 2].map(i => ({ url: `https://agency${i}.example/team`, quote: "Team" })));
  });

  it("never weak-picks someone scored 0", () => {
    const c = (pid: string, src: number) => ({ pid, name: pid, org: "Acme", url: "u", quote: "q", named: -1, src });
    const scores = new Map([["a", { fit: 0, reason: "Not scored" }], ["b", { fit: 0.1, reason: "low" }]]);
    expect(weakPicks([c("a", 0), c("b", 1)], scores, SPEC, 3).map(x => x.c.pid)).toEqual(["b"]);
    expect(searchSources([{ url: "https://x.example/a", title: "", snippet: "  A   list of agencies ", publishedDate: "2025-03-01T00:00:00Z" }]))
      .toEqual([{ url: "https://x.example/a", quote: "A list of agencies", date: "2025-03-01" }]);
  });
});

describe("step 3 · must-haves and orgs (D41)", () => {
  it("caps a violated must-have below the pick threshold and names it in the reason", () => {
    expect(applyViolation({ fit: 0.9, reason: "Founder of a web agency", violates: "based in Canada" }))
      .toEqual({ fit: 0.3, reason: "Founder of a web agency (fails: based in Canada)" });
    expect(applyViolation({ fit: 0.9, reason: "Not based in Canada", violates: "based in Canada" }).reason).toBe("Not based in Canada");
    expect(applyViolation({ fit: 0.8, reason: "ok", violates: null })).toEqual({ fit: 0.8, reason: "ok" });
    expect(mustHaves({ mustHave: [" based  in Canada ", "", "a", "b", "c"] })).toEqual(["based in Canada", "a", "b"]);
  });

  it("sends must-haves and source dates to the fit call and never picks someone who violates one", async () => {
    const { world: w, spec } = many();
    const fit = w.llm!;
    const world: FakeWorld = { ...w, llm: (p, m) => {
      if (!p.includes("Score each person 0-1")) return fit(p, m);
      const ids = [...p.matchAll(/"id":"([^"]+)"/g)].map(x => x[1]);
      return { scores: ids.map(id => ({ id, fit: 0.9, reason: "Runs an agency", violates: id.startsWith("ana") ? null : "based in Canada" })) };
    } };
    const { events, net } = await run(world, { spec: { ...spec, mustHave: ["based in Canada"] } });
    const prompt = net.llm.find(c => c.prompt.includes("Score each person 0-1"))!.prompt;
    expect(prompt).toContain('MUST-HAVES (hard constraints): "based in Canada"');
    expect(prompt).toContain('"date":"2025-01-01"');
    const ts = found(events);
    expect(ts.length).toBeGreaterThan(0);
    expect(ts.every(t => t.person.name.startsWith("Ana "))).toBe(true);
  });

  it("strips notes and lists from a target org", () => {
    expect(targetOrg("University of Toronto (Donnelly Centre for Cellular and Biomedical Research; Department of Molecular Genetics)")).toBe("University of Toronto");
    expect(targetOrg("Vector Institute; University of Toronto; SickKids; Ontario")).toBe("Vector Institute");
    expect(targetOrg("University of Toronto (Donnelly Centre; Department of Molecular Genetics")).toBe("University of Toronto");
    expect(targetOrg("Fuze (not Canadian, skip)")).toBeUndefined();
    expect(targetOrg("Glow Recipe")).toBe("Glow Recipe");
    expect(targetOrg("A".repeat(70))).toBeUndefined();
    expect(targetOrg(undefined)).toBeUndefined();
  });

  it("strips emoji and hiring taglines from a target org (D61)", () => {
    expect(targetOrg("Datadog 🐶")).toBe("Datadog");
    expect(targetOrg("Datadog - We're Hiring!")).toBe("Datadog");
    expect(targetOrg("HubSpot (we're hiring!)")).toBe("HubSpot");
  });

  it("gives a target from a page with an annotated org a short id", async () => {
    const { world: w, spec } = many();
    const long = "University of Toronto (Donnelly Centre for Cellular and Biomedical Research; Department of Molecular Genetics)";
    const llm0 = w.llm!;
    const world: FakeWorld = { ...w, llm: (p, m) => (p.startsWith("From this page") && peopleUrl(p) === "https://agency0.example/team"
      ? { people: [{ name: "Ana Acmeson", role: "Professor", org: long, quote: "Ana Acmeson, Founder, runs Acme Studio from Toronto." }] }
      : llm0(p, m)) };
    const { ctx } = await run(world, { spec });
    const ana = Object.values(ctx.snap.people).find(p => p.name === "Ana Acmeson")!;
    expect(ana.org).toBe("University of Toronto");
    expect(ana.id.length).toBeLessThan(40);
  });
});

describe("step 3 · org spread (D61)", () => {
  const c = (pid: string, org: string, src: number, extra: object = {}) => ({ pid, name: pid, role: "Recruiter", org, url: "u", quote: "q", named: -1, src, ...extra });
  const fits = (xs: [string, number][]) => new Map(xs.map(([id, fit]) => [id, { fit, reason: "" }]));
  const BROAD = { ...SPEC, mustHave: ["hires software interns"], namedTargets: [] };

  it("takes another org over a close second at the same org, but not over a much weaker one", () => {
    const cs = [c("a", "Wealthsimple", 0), c("b", "Wealthsimple", 1), c("d", "Pinterest", 2)];
    const ids = (s: Map<string, { fit: number; reason: string }>) => choose(cs, s, BROAD, 2, "Job referrals").map(x => x.c.pid);
    expect(ids(fits([["a", 0.72], ["b", 0.7], ["d", 0.6]]))).toEqual(["a", "d"]);
    expect(ids(fits([["a", 0.9], ["b", 0.88], ["d", 0.55]]))).toEqual(["a", "b"]);
  });

  it("still fills every slot when one org is all there is, and returns picks named first then by fit", () => {
    const cs = [c("a", "Datadog", 0), c("b", "Datadog", 1), c("d", "HubSpot", 2), c("n", "Datadog", 3, { named: 0 })];
    const s = fits([["a", 0.8], ["b", 0.75], ["d", 0.6]]);
    expect(choose(cs, s, BROAD, 3, "technology internship").map(x => x.c.pid)).toEqual(["n", "a", "d"]);
    expect(choose(cs.filter(x => x.pid !== "d" && x.pid !== "n"), s, BROAD, 3, "technology internship").map(x => x.c.pid)).toEqual(["a", "b"]);
  });

  it("never spreads away from an org the goal is about (Shopify PM, MrBeast)", () => {
    const cs = [c("a", "Shopify", 0), c("b", "Shopify", 1), c("e", "Shopify", 2), c("d", "Wealthsimple", 3)];
    const s = fits([["a", 0.9], ["b", 0.8], ["e", 0.7], ["d", 0.69]]);
    const shopify = { ...SPEC, mustHave: ["works as a product manager at Shopify"], namedTargets: [] };
    expect(choose(cs, s, shopify, 3, "Get a 20-minute chat with a product manager at Shopify").map(x => x.c.pid)).toEqual(["a", "b", "e"]);
    const focus = focusOrgs({ mustHave: ["works on MrBeast videos or Beast Industries"] }, "Get featured in a MrBeast video");
    expect([focus("MrBeast"), focus("MrBeast Youtube"), focus("Beast Industries"), focus("Spotter")]).toEqual([true, true, true, false]);
    expect(focusOrgs({ namedTargets: [{ name: "Jane Roe", org: "Acme", why: "" }] }, "")("Acme Inc")).toBe(true);
  });

  it("is order-independent, and weak picks spread the same way", () => {
    const cs = [c("a", "X", 0), c("b", "X", 1), c("d", "Y", 2), c("e", "Z", 3)];
    const s = fits([["a", 0.45], ["b", 0.44], ["d", 0.3], ["e", 0.1]]);
    const ids = (xs: typeof cs) => weakPicks(xs, s, BROAD, 3, "Job referrals").map(x => x.c.pid);
    expect(ids(cs)).toEqual(["a", "b", "d"]);   // b (0.44 - 0.25) still beats e (0.1)
    expect(ids([...cs].reverse())).toEqual(["a", "b", "d"]);
  });

  it("sends the fit call one org at a time", () => {
    const cs = [c("a1", "A", 0), c("a2", "A", 1), c("a3", "A Corp", 2), c("b1", "B", 3), c("n", "A", 4, { named: 0 }), c("c1", "C", 5)];
    expect(byOrgTurns(cs).map(x => x.pid)).toEqual(["a1", "b1", "n", "c1", "a2", "a3"]);
    expect(spread(cs, 0, () => 1, () => false)).toEqual([]);
  });

  it("turns Exa's bare-name LinkedIn results into candidates, with the snippet's headline as role and org", async () => {
    const li = "https://www.linkedin.com/in/ednadelgado";
    const w: FakeWorld = {
      search: () => [{ url: li, title: "Edna Delgado", text: "# Edna Delgado\n\nRecruitment Lead @Shopify 🚀\n\nToronto, Ontario, Canada (CA)\n\n500 connections" }],
      llm: p => (p.includes("Score each person 0-1")
        ? { scores: [...p.matchAll(/"id":"([^"]+)"/g)].map(m => ({ id: m[1], fit: 0.8, reason: "Recruits for Shopify" })) }
        : { people: [] }),
    };
    const { net, events } = await run(w, { spec: { ...SPEC, namedTargets: [], exampleOrgs: ["Shopify"], queries: ['site:linkedin.com/in "recruiter" "Shopify"'] } });
    expect(net.all.some(u => /linkedin\.com/.test(u))).toBe(false);
    expect(found(events).map(t => [t.person.name, t.person.org, t.person.headline, t.sourceQuote]))
      .toEqual([["Edna Delgado", "Shopify", "Recruitment Lead", "Edna Delgado\nRecruitment Lead @Shopify 🚀"]]);
  });
});
