import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AUDIENCE, OFFER_FAKE, OFFERS, PROFILE, SAMPLE_FAKE, SAMPLE_REAL, URL, world } from "../../eval/fixtures/research/world";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import { platformsFromUrls, profile } from "./1-profile";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const hang = (signal?: AbortSignal | null) => new Promise<Response>((_r, reject) =>
  signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));

describe("step 1 · profile", () => {
  it("with no links: done in well under 1 s, aboutA is the about line, no network", async () => {
    const net = fakeNet({});
    const { ctx, events } = makeTestCtx({ profile: { name: "Sam Lee", about: "CS student who likes robotics", links: [] }, goal: "research internship" }, { step: "profile" });
    const t0 = Date.now();
    await profile.run(ctx);
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(net.all).toEqual([]);
    expect(ctx.snap.normalized).toEqual({
      aboutA: "CS student who likes robotics", goal: { intent: "research internship", domain: "", constraints: [] },
      aliases: [], handles: [], orgs: [], isCreator: false, styleSamples: [],
    });
    expect(events.filter(e => e.type === "step.progress")).toEqual([]);
  });

  it("pivots through a link-in-bio page: handles, the stan.store booking link, verified style samples", async () => {
    const net = fakeNet(world);
    const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(events.find(e => e.type === "step.progress")).toMatchObject({ message: "Reading linktr.ee", url: URL.linktree });
    const n = ctx.snap.normalized!;
    expect(n.handles).toEqual(["@kaybeauty"]);
    expect(n.bookingUrl).toBe("https://stan.store/kaybeauty");
    expect(n.styleSamples).toEqual([SAMPLE_REAL]);              // the made-up one isn't on the page
    expect(n.styleSamples).not.toContain(SAMPLE_FAKE);
    expect(n).toMatchObject({ isCreator: true, aliases: ["Kay Beauty"], goal: { domain: "creator brand deals" } });
    expect(ctx.snap.people.a).toMatchObject({ id: "a", name: "Kay Brooks", aliases: ["Kay Beauty"], handles: ["@kaybeauty"] });
    // The socials behind the link-in-bio page are read as URLs only, not fetched; the Stan Store is (D43).
    expect(net.pages).toEqual([URL.linktree, URL.stan]);
    expect(net.llm).toHaveLength(1);
  });

  it("reads the Stan Store behind the link-in-bio page: offers from the page, the audience, nothing invented (D43)", async () => {
    const net = fakeNet(world);
    const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(events.filter(e => e.type === "step.progress").map(e => e.type === "step.progress" && e.message)).toEqual(["Reading linktr.ee", "Reading stan.store"]);
    const n = ctx.snap.normalized!;
    expect(n.offers).toEqual(OFFERS);                 // the model's duplicate is merged, its made-up offer dropped
    expect(JSON.stringify(n.offers)).not.toContain(OFFER_FAKE);
    expect(n.audience).toBe(AUDIENCE);
    // The model saw the offers code read, and the store page.
    expect(net.llm[0].prompt).toContain("OFFERS ALREADY READ FROM THEIR STAN STORE:\n- Oily Skin Routine Course (course, $49)\n- 1:1 Routine Call (coaching, $35)");
    expect(net.llm[0].prompt).toContain(`--- ${URL.stan} ---`);
    expect(ctx.snap.stats.pagesRead).toBe(2);
  });

  it("a Stan Store link is read once, and its offers are stored before the model answers (D43)", async () => {
    const net = fakeNet({ ...world, llm: () => undefined });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.pages).toEqual([URL.stan]);
    expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, handles: ["@kaybeauty"], bookingUrl: URL.stan });
    expect(ctx.snap.normalized!.audience).toBeUndefined();
  });

  it("without a Stan Store the profile and its prompt are unchanged: no offers, no audience (D43)", async () => {
    const other = "https://kay.example/about";
    const net = fakeNet({ ...world, pages: { [other]: world.pages![URL.team] as string } });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [other] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    const n = ctx.snap.normalized!;
    expect(n).not.toHaveProperty("offers");
    expect(n).not.toHaveProperty("audience");
    expect(net.pages).toEqual([other]);
    expect(net.llm[0].prompt).not.toMatch(/STAN STORE|"offers"|"audience"/);
  });

  it("only A's own links count for the booking URL: a stan.store link on another page doesn't", async () => {
    const other = "https://blog.example/post";
    fakeNet({ ...world, pages: { [other]: (world.pages![URL.team] as string).replace("</nav>", '<a href="https://stan.store/someoneelse">x</a></nav>') } });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [other] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(ctx.snap.normalized!.bookingUrl).toBeUndefined();
    expect(ctx.snap.normalized!.handles).toEqual([]);
  });

  it("a slow link can't hold the step past its timeout; what was read is kept", async () => {
    const slow = "https://slow.example/about";
    fakeNet({ ...world, pages: { ...world.pages, [slow]: hang } });
    const { ctx } = makeTestCtx({ profile: { ...PROFILE, links: [URL.linktree, slow] }, goal: "get a skincare brand deal" }, { step: "profile", signal: AbortSignal.timeout(300) });
    const t0 = Date.now();
    await profile.run(ctx);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(ctx.snap.normalized).toMatchObject({ aboutA: PROFILE.about, handles: ["@kaybeauty"], bookingUrl: "https://stan.store/kaybeauty" });
  });

  it("reads at most 3 links", async () => {
    const net = fakeNet(world);
    const links = ["https://a.example/1", "https://a.example/2", "https://a.example/3", "https://a.example/4"];
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.pages.filter(u => u.startsWith("https://a.example/"))).toEqual(links.slice(0, 3));
  });

  it("reads A's platforms from the hosts of A's own links, in code (D39)", () => {
    expect(platformsFromUrls(["https://www.youtube.com/@kaybeauty", "https://youtu.be/x", "https://www.tiktok.com/@kay", "https://stan.store/kay", "nope"]))
      .toEqual(["YouTube", "TikTok"]);
  });
});
