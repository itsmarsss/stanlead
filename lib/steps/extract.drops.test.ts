// Orbit coverage fix 1 (dev/research/orbit-coverage-proposal.md): every name the orbit model
// returns either reaches a person.near, is rejected, or leaves a "drop:<reason>" debug event.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CUT, ROSTER, coverageRun } from "../testing/coverage";
import { resetNet, stubKeys } from "../testing/fakeNet";
import type { RunEvent } from "../events";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const drops = (events: RunEvent[]) => events.flatMap(e => (e.type === "debug" && e.detail.tag.startsWith("drop:") ? [[e.detail.tag.slice(5), e.detail.note!] as const] : []));

describe("drop:<reason> debug events (orbit coverage fix 1)", () => {
  it("logs each silent drop with its reason and the name", async () => {
    const { events } = await coverageRun();
    const d = drops(events);
    expect(d.filter(([r]) => r === "cap")).toEqual(CUT.map(n => ["cap", n]));
    expect(d).toContainEqual(["focal", "Maya Lee"]);
    expect(d).toContainEqual(["is-a", "Kay Brooks"]);
    expect(d).toContainEqual(["no-full-name", "Sam"]);
    expect(d).toContainEqual(["no-quote", "Zoe Quinn"]);
    expect(d).toContainEqual(["no-org-ring", "Lena Ortiz"]);
    expect(d).toContainEqual(["dup", "Jordan Park"]);
    for (const e of events) if (e.type === "debug" && e.detail.tag.startsWith("drop:")) expect(e.detail.url).toMatch(/^https:\/\//);
  });

  it("changes nothing else: rejections stay rejections and kept names still reach the orbit", async () => {
    const { ctx, events } = await coverageRun();
    const rejected = ctx.snap.rejected.map(r => r.to);
    expect(rejected).toContain("Ana Farrow");
    expect(rejected).toContain("Bo Fake");
    const d = drops(events).map(([, n]) => n);
    expect(d).not.toContain("Ana Farrow");
    expect(d).not.toContain("Bo Fake");
    const near = new Set(ctx.snap.near["maya-lee"].map(n => ctx.snap.people[n.personId].name));
    for (const n of ROSTER) expect(near.has(n)).toBe(!CUT.includes(n));
  });
});
