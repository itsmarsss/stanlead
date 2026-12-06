// Phase 1 end to end through the runner with the real steps (#11-#14), on a hand-written
// world behind a fake network: checks the event stream the frontend reads.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initial, reducer } from "../../app/state";
import { GOAL, PROFILE, SAMPLE_REAL, URL, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { registry } from "../registry";
import { createRun } from "../runner";
import { RunEventSchema } from "../schemas";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import { acceptEdge, orgEvidenceOk } from "../verify";

const types = (evs: RunEvent[]): RunEvent["type"][] => evs.map(e => e.type).filter(t => t !== "debug" && t !== "stats");
const of = <T extends RunEvent["type"]>(evs: RunEvent[], t: T) => evs.filter((e): e is Extract<RunEvent, { type: T }> => e.type === t);

beforeEach(() => stubKeys());
afterEach(() => { resetNet(); registry.clear(); vi.useRealTimers(); });

describe("phase 1 with the real research steps", () => {
  it("leans the orbit toward A's world: Toronto lead first, shared place found and checked (D39)", async () => {
    fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    const evs = h.events;
    expect(h.snap.normalized).toMatchObject({ locations: ["Toronto"], platforms: ["Instagram", "YouTube", "TikTok"], topics: ["oily skin", "skincare reviews"] });

    // Lead affinity: the model listed the Toronto lead last; code runs it first and says why.
    // The Glow Recipe lead goes back to linkedin.com (2 pages read there, -2), so it runs last.
    const leads = of(evs, "step.progress").map(e => e.message).filter(m => m.startsWith("Following lead:"));
    expect(leads).toEqual([
      "Following lead: Creator Week 2025 panel — mentions Toronto, like you",
      "Following lead: Creator Week 2025 panel speaker list",
      "Following lead: Glow Recipe creator summit workshop",
    ]);

    // Shared places: Kay's "CreatorWeek 2025" matches Creator Week 2025 for Maya (target) and Jordan (ring 1).
    const shared = of(evs, "place.shared");
    const name = (id: string) => h.snap.people[id].name;
    expect(shared.map(e => [name(e.personId), e.place])).toEqual([
      ["Maya Lee", { name: "Creator Week 2025", type: "event" }],
      ["Jordan Park", { name: "Creator Week 2025", type: "event" }],
    ]);
    expect(shared[0]).toMatchObject({
      aQuote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage.",
      theirQuote: "Maya Lee and Jordan Park both spoke at Creator Week 2025 in Toronto.",
      urls: [URL.collab, URL.panels],
    });
    expect(h.snap.places?.shared).toHaveLength(2);
    // The Milan summit's quote isn't on the page: dropped, and counted in a debug event.
    expect(evs.filter(e => e.type === "debug" && e.detail.tag === "place:dropped")).toHaveLength(1);
    expect(Object.values(h.snap.places?.found ?? {}).flat().some(p => /Milan/.test(p.name))).toBe(false);
  });

  it("streams profile, spec, targets, orbit and suggestions in the order the UI expects", async () => {
    const net = fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    const evs = h.events;
    for (const e of evs) expect(RunEventSchema.safeParse(e).success, JSON.stringify(e)).toBe(true);
    expect(evs.map(e => e.seq)).toEqual(evs.map((_, i) => i));

    // Step order and the terminal event.
    const steps = of(evs, "step.started").map(e => e.step);
    expect(steps).toEqual(["profile", "spec", "targets", "orbit"]);
    const t = types(evs);
    expect(t[0]).toBe("run.started");
    expect(t.at(-1)).toBe("research.done");
    expect(of(evs, "error")).toEqual([]);
    const idx = (type: RunEvent["type"]) => t.indexOf(type);
    expect(idx("spec.ready")).toBeLessThan(idx("target.found"));
    expect(t.lastIndexOf("target.found")).toBeLessThan(idx("person.near"));
    expect(t.lastIndexOf("person.near")).toBeLessThan(idx("research.done"));

    // Step 1: link-in-bio pivot, handles, booking link, only real style samples.
    expect(of(evs, "step.progress").find(e => e.step === "profile")).toMatchObject({ message: "Reading linktr.ee", url: URL.linktree });
    expect(h.snap.normalized).toMatchObject({ handles: ["@kaybeauty"], bookingUrl: "https://stan.store/kaybeauty", isCreator: true });
    expect(h.snap.normalized!.styleSamples[0]).toBe(SAMPLE_REAL);
    expect(h.snap.people.a.handles).toContain("@kaybeauty");

    // Step 2: cleaned spec.
    const spec = of(evs, "spec.ready")[0].spec;
    expect(spec.queries.filter(q => q.includes("site:linkedin.com"))).toHaveLength(2);
    expect(new Set(spec.queries.map(q => q.toLowerCase())).size).toBe(spec.queries.length);

    // Step 3: two targets, both from LinkedIn search results (never fetched), scored and ordered.
    const targets = of(evs, "target.found").map(e => e.target);
    expect(targets.map(x => [x.person.name, x.fit, x.named])).toEqual([["Maya Lee", 0.94, false], ["Dev Rao", 0.88, false]]);
    expect(targets[0]).toMatchObject({ sourceUrl: URL.mayaLi, sourceQuote: "Maya Lee - Creator Partnerships Manager - Glow Recipe | LinkedIn" });
    expect(net.all.some(u => /linkedin\.com/.test(u))).toBe(false);
    const found = of(evs, "step.progress").filter(e => e.step === "targets").map(e => e.message);
    expect(found).toContain("Found Maya Lee, Creator Partnerships Manager at Glow Recipe");
    expect(found.some(m => /Nina Volkova|Kay Brooks/.test(m))).toBe(false);   // made-up quote; A

    // Step 4: orbit.
    const maya = targets[0].person.id, dev = targets[1].person.id;
    const near = of(evs, "person.near");
    const nearOf = (name: string) => near.filter(e => e.person.name === name).map(e => [e.dId, e.ring]);
    expect(nearOf("Jordan Park")).toEqual([[maya, "linked"]]);
    expect(nearOf("Priya Shah")).toEqual([[maya, "org"]]);
    expect(nearOf("Chris Tan")).toEqual([[maya, "org"], [maya, "linked"]]);   // the lead round moved Chris inward
    expect(nearOf("Sam Okafor")).toEqual([[dev, "linked"]]);
    expect(nearOf("Lena Ortiz")).toEqual([]);                                  // quote not on the page
    expect(h.snap.near[maya].filter(n => n.personId === near.find(e => e.person.name === "Chris Tan")!.person.id))
      .toEqual([{ personId: expect.any(String), ring: "linked" }]);
    expect(of(evs, "step.progress").map(e => e.message)).toContain("Following lead: Creator Week 2025 panel speaker list");
    expect(h.snap.rejected.map(r => [r.to, r.reason])).toContainEqual(["Lena Ortiz", "quote_not_found"]);

    // Every emitted link re-checks against its page (what the eval's hallucination check does).
    const text = async (url: string) => (await import("../fetchPage")).fetchPage(url);
    for (const e of near) {
      const page = await text(e.edge?.evidenceUrl ?? e.orgEvidence!.url);
      expect(page).not.toBeNull();
      if (e.edge) {
        const d = h.snap.people[e.dId];
        expect(acceptEdge(e.edge.evidenceQuote, { name: d.name, aliases: d.aliases }, { name: e.person.name, aliases: e.person.handles }, page!.text).ok).toBe(true);
        expect(e.edge.confidence).toBeGreaterThan(0);
      } else {
        expect(orgEvidenceOk(e.orgEvidence!.quote, { name: e.person.name, aliases: [] }, h.snap.people[e.dId].org!, page!.text)).toBe(true);
      }
    }

    // #14: Jordan is linked to A (collab video) and in Maya's orbit; A is on Dev's podcast page.
    const jordan = near.find(e => e.person.name === "Jordan Park")!.person.id;
    const sug = of(evs, "person.suggested");
    expect(sug.map(e => [e.personId, e.dId])).toEqual(expect.arrayContaining([[jordan, maya], [dev, dev]]));
    expect(sug).toHaveLength(2);
    for (const s of sug) {
      expect(s.edge?.id).toBe(s.edgeId);
      expect([s.edge!.from, s.edge!.to]).toContain(s.personId === s.dId ? "a" : s.personId);
      expect(h.snap.edges.some(e => e.id === s.edgeId)).toBe(true);
    }
    expect(sug.find(s => s.personId === jordan)!.edge).toMatchObject({ from: "a", to: jordan, evidenceUrl: URL.collab });
    expect(h.snap.aLinked[jordan]).toBe(sug.find(s => s.personId === jordan)!.edgeId);

    // Honesty counter.
    const done = of(evs, "research.done")[0].stats;
    expect(done).toMatchObject({ edgesVerified: h.snap.edges.length, edgesRejected: h.snap.rejected.length, people: 4 });
    expect(done.pagesRead).toBeGreaterThanOrEqual(6);
    expect(h.snap.status).toBe("ready");

    // The frontend reducer turns the stream into the orbit screen's state.
    const ui = evs.reduce((s, e) => reducer(s, { type: "event", event: e }), initial);
    expect(ui.targets.map(x => x.person.id)).toEqual([maya, dev]);
    expect(ui.near[maya].map(n => [ui.people[n.personId].name, n.ring])).toEqual(expect.arrayContaining([["Jordan Park", "linked"], ["Chris Tan", "linked"], ["Priya Shah", "org"]]));
    expect(ui.suggested[jordan]).toEqual([{ dId: maya, edgeId: h.snap.aLinked[jordan] }]);
    expect(ui.researchDone).toBe(true);
  });

  it("re-running the same goal is a full cache hit: no network calls", async () => {
    fakeNet(world);
    await createRun(PROFILE, GOAL).phase1Done;
    const again = fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    expect(again.all).toEqual([]);
    expect(of(h.events, "target.found")).toHaveLength(2);
    expect(of(h.events, "person.near").length).toBeGreaterThan(0);
  });

  it("without API keys the run fails fast with a fatal error the UI shows as the Error screen", async () => {
    resetNet();
    for (const k of ["OPENROUTER_API_KEY", "MODEL_FAST", "MODEL_STRONG", "SEARCH_API_KEY"]) vi.stubEnv(k, "");
    const net = fakeNet({});
    const t0 = Date.now();
    const h = createRun({ name: "No Keys", links: [] }, GOAL);
    await h.phase1Done;
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(net.all).toEqual([]);
    const last = h.events.at(-1)!;
    expect(last).toMatchObject({ type: "error", step: "spec", recoverable: false });
    expect(h.snap.status).toBe("failed");
    expect(types(h.events)).not.toContain("research.done");
    const ui = h.events.reduce((s, e) => reducer(s, { type: "event", event: e }), initial);
    expect(ui.screen).toBe("error");
  });

  it("with a link but no keys, the profile step's model call is what fails", async () => {
    resetNet();
    for (const k of ["OPENROUTER_API_KEY", "MODEL_FAST", "MODEL_STRONG", "SEARCH_API_KEY"]) vi.stubEnv(k, "");
    fakeNet(world);
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    expect(h.events.at(-1)).toMatchObject({ type: "error", step: "profile", recoverable: false });
    expect(h.snap.status).toBe("failed");
  });
});
