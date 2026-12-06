// Orbit coverage fix 1 (dev/research/orbit-coverage-proposal.md): every name the orbit model
// returns either reaches a person.near, is rejected, or leaves a "drop:<reason>" debug event.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, URL, llmReply, world } from "../../eval/fixtures/research/world";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import type { RunEvent } from "../events";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { orbit } from "./4-orbit";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

export const PEOPLE_URL = "https://glowrecipe.example/people";
// 9 roster lines, all close to the org's name at the top of the page. With the 5 other org
// entries below (directors, so the cap keeps them first) that's 14: the last 2 roster names are cut.
export const ROSTER = ["Alex Adams", "Bea Brown", "Cal Cruz", "Dana Diaz", "Eli Evans", "Fay Fox", "Gus Gray", "Hal Hart", "Ivy Irwin"];
export const CUT = ["Hal Hart", "Ivy Irwin"];
const FAR = "Ana Farrow led the packaging redesign for three seasons in a row.";
const PADDING = Array.from({ length: 8 }, (_, i) => `Paragraph ${i + 1} talks about shipping, boxes, warehouses and seasonal schedules in plain words.`);

const org = (name: string, quote: string, role = "Senior Designer") => ({ name, handle: null, role, org: null, ring: "org", relation: "other", quote });
const linked = (name: string, quote: string) => ({ name, handle: null, role: null, org: null, ring: "linked", relation: "collaborated", quote });

export const coverageWorld: FakeWorld = {
  ...world,
  search: (q, d) => (/"Glow Recipe" team OR about/i.test(q) ? [{ url: PEOPLE_URL, title: "People | Glow Recipe" }] : world.search!(q, d)),
  pages: {
    ...PAGES,
    [PEOPLE_URL]: htmlPage("People | Glow Recipe", [
      "Glow Recipe is a skincare brand founded in 2014. Meet the people behind Glow Recipe.",
      ...ROSTER.map(n => `${n}, Senior Designer`),
      ...PADDING,
      FAR,
    ]),
  },
  llm: p => {
    const k = orbitKey(p);
    if (k?.url === PEOPLE_URL && k.focal === "Maya Lee") return { people: [
      ...ROSTER.map(n => org(n, `${n}, Senior Designer`)),
      org("Ana Farrow", FAR, "Director"),                                                           // org check fails: org > 600 chars away
      org("Bo Fake", "Bo Fake runs creator seeding at Glow Recipe.", "Director"),                   // quote not on the page
      org("Maya Lee", "Maya Lee, Creator Partnerships Manager", "Director"),                      // focal
      org("Kay Brooks", "Kay Brooks reviewed our watermelon toner.", "Director"),                 // is A
      org("Sam", "Sam, Senior Designer at the studio", "Director"),                               // no full name
      { ...org("Zoe Quinn", ""), quote: " " },                                           // no quote
    ] };
    if (k?.url === URL.panels && k.focal === "Maya Lee") {
      const out = llmReply(p) as { people: object[] };
      const jordan = linked("Jordan Park", "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park");
      return { ...out, people: [...out.people, jordan] };                               // the same link twice: dup
    }
    if (k?.url === URL.collab) {
      const out = llmReply(p) as { people: object[] };
      return { ...out, people: [...out.people, org("Lena Ortiz", "Kay Brooks and Jordan Park filmed a nighttime skincare routine")] };   // A's page: no org ring
    }
    return llmReply(p);
  },
};

export async function coverageRun(w: FakeWorld = coverageWorld) {
  fakeNet(w);
  const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit" });
  for (const s of [profile, spec, targets]) await s.run(ctx);
  await orbit.run(ctx);
  return { ctx, events };
}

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
