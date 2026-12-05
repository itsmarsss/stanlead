import { describe, expect, it } from "vitest";
import { loadCard, loadPhase } from "@/lib/mock/fixtures";
import { PublicCardSchema, RunEventSchema } from "@/lib/schemas";
import type { RunEvent } from "@/lib/events";

describe("mock fixtures", async () => {
  const p1 = await loadPhase(1);
  const p2 = await loadPhase(2);

  it.each([["phase 1", p1], ["phase 2", p2]] as const)("%s: every line is a valid RunEvent", (_, events) => {
    for (const ev of events) {
      const r = RunEventSchema.safeParse(ev);
      expect(r.success, `seq ${ev.seq}: ${r.success ? "" : r.error.message}`).toBe(true);
    }
  });

  it("seq is contiguous across both phases and t never goes backwards", () => {
    const all = [...p1, ...p2];
    all.forEach((ev, i) => expect(ev.seq).toBe(i));
    for (let i = 1; i < all.length; i++) expect(all[i].t).toBeGreaterThanOrEqual(all[i - 1].t);
  });

  it("phase 1 ends with research.done, phase 2 with run.completed", () => {
    expect(p1.at(-1)?.type).toBe("research.done");
    expect(p2.at(-1)?.type).toBe("run.completed");
    expect(p1.filter(e => e.type === "research.done")).toHaveLength(1);
  });

  it("phase 1 has the shape #10 builds against", () => {
    const of = <K extends RunEvent["type"]>(k: K) => p1.filter((e): e is Extract<RunEvent, { type: K }> => e.type === k);
    const targets = of("target.found").map(e => e.target.person.id);
    const near = of("person.near");
    expect(targets).toHaveLength(3);
    expect(near.length).toBeGreaterThanOrEqual(20);
    expect(near.every(e => targets.includes(e.dId))).toBe(true);
    expect(near.filter(e => e.ring === "org").length).toBeGreaterThanOrEqual(4);
    expect(near.every(e => (e.ring === "linked" ? !!e.edge : !!e.orgEvidence))).toBe(true);
    const upgraded = near.filter(e => e.ring === "org").some(o => near.some(l => l.ring === "linked" && l.person.id === o.person.id && l.seq > o.seq));
    expect(upgraded).toBe(true);
    expect(of("person.suggested")).toHaveLength(2);
    expect(of("people.merged")).toHaveLength(1);
    expect(of("stats").length).toBeGreaterThanOrEqual(10);
    expect(of("step.progress").some(e => e.message.startsWith("Following lead:"))).toBe(true);
    const done = p1.at(-1)!;
    expect(done.t).toBeGreaterThan(55_000);
    expect(done.t).toBeLessThan(65_000);
  });

  it("every edge is attached to its target and carries its quote", () => {
    for (const e of p1) {
      if (e.type !== "person.near" || !e.edge) continue;
      expect(e.edge.from).toBe(e.dId);
      expect(e.edge.to).toBe(e.person.id);
      expect(e.edge.evidenceQuote.length).toBeGreaterThanOrEqual(20);
    }
  });

  it("phase 2 reproduces the worked example in 05 § Scoring", () => {
    const ranked = p2.find(e => e.type === "path.ranked");
    if (ranked?.type !== "path.ranked") throw new Error("no path.ranked");
    expect(ranked.paths.map(p => p.kind)).toEqual(["direct", "direct", "company"]);
    expect(ranked.paths.map(p => Math.round(p.score * 100) / 100)).toEqual([0.86, 0.62, 0.33]);
    for (const p of ranked.paths) for (const id of p.nodes) expect(ranked.people[id], id).toBeDefined();
    const msgs = p2.filter(e => e.type === "messages.ready");
    expect(msgs.map(m => m.type === "messages.ready" && m.pathId)).toEqual(ranked.paths.map(p => p.id));
  });

  it("the demo card is a valid PublicCard at rung vouched with only path people", async () => {
    const card = await loadCard();
    const r = PublicCardSchema.safeParse(card);
    expect(r.success, r.success ? "" : r.error.message).toBe(true);
    expect(card.rung).toBe("vouched");
    expect(Object.keys(card.people).sort()).toEqual([...card.path.nodes].sort());
    expect(card.toB).toBeUndefined();
  });

  it("uses placeholder URLs only", () => {
    const text = JSON.stringify([...p1, ...p2]);
    const hosts = new Set([...text.matchAll(/https?:\/\/([^/"]+)/g)].map(m => m[1]));
    for (const h of hosts) expect(h.endsWith(".example") || h === "www.linkedin.com", h).toBe(true);
  });
});
