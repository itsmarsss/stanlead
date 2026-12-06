import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AUDIENCE, OFFER_FAKE, OFFERS, PROFILE, SAMPLE_FAKE, SAMPLE_REAL, STAN_HTML, URL, llmReply, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { makeTestCtx } from "../testing/ctx";
import { htmlPage } from "../testing/fakeFetch";
import { fakeNet, resetNet, stubKeys } from "../testing/fakeNet";
import { isCreatorOf, platformsFromUrls, profile } from "./1-profile";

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
    expect(n.styleSamples[0]).toBe(SAMPLE_REAL);                // the model's pick, verified on the page
    expect(n.styleSamples).not.toContain(SAMPLE_FAKE);         // the made-up one isn't on the page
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

  it("style samples from A's own pages: the store's bio and descriptions, first-person lines, each with its page (D38)", async () => {
    fakeNet(world);
    const { ctx } = makeTestCtx({ profile: PROFILE, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    const n = ctx.snap.normalized!;
    expect(n.styleSamples).toEqual([
      SAMPLE_REAL,
      "Book a one-on-one routine call or grab my free oily-skin starter guide below.",
      "30 minutes on Zoom: we go through your shelf and build your routine together.",
      "Honest skincare for oily and acne-prone skin, filmed in a tiny Toronto bathroom.",
      "A 4-week video course: build a routine for oily, acne-prone skin that you can keep.",
    ]);
    expect(n.styleSampleSources).toEqual([
      { url: URL.linktree, kind: "page" }, { url: URL.linktree, kind: "page" },
      { url: URL.stan, kind: "offer" }, { url: URL.stan, kind: "bio" }, { url: URL.stan, kind: "offer" },
    ]);
    // Third-person copy and the fixture filler aren't writing samples.
    expect(n.styleSamples.join(" ")).not.toMatch(/Kay Brooks makes|hand-written test fixture/);
  });

  it("with only a Stan Store link and no model answer, Your voice still has the store's own words", async () => {
    fakeNet({ ...world, llm: () => undefined });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(ctx.snap.normalized!.styleSamples).toHaveLength(3);
    expect(ctx.snap.normalized!.styleSampleSources!.map(s => s.kind)).toEqual(["offer", "bio", "offer"]);
  });

  it("reads A's first two newsletter posts; another writer's post or page never becomes a sample", async () => {
    const sub = "https://kaywrites.substack.com/";
    const archive = "https://kaywrites.substack.com/archive";
    const post = (n: number) => `https://kaywrites.substack.com/p/post-${n}`;
    const other = "https://otherwriter.substack.com/p/their-post";
    const net = fakeNet({
      ...world, llm: () => undefined,
      pages: {
        [URL.linktree]: htmlPage("Kay Brooks | Linktree", ["Links for Kay Brooks, skincare creator."], [sub]),
        [archive]: htmlPage("Archive", ["Kay's posts."], [post(1), other, post(2), post(3)]),
        [post(1)]: htmlPage("Post one", ["I tried twelve sunscreens this month and only two of them left my oily skin matte by noon."]),
        [post(2)]: htmlPage("Post two", ["My rule for any new serum is simple: two weeks, one change at a time, and photos every morning."]),
        [post(3)]: htmlPage("Post three", ["I should never be read: only the first two posts are."]),
        [other]: htmlPage("Their post", ["I am another writer and my words are not Kay's to copy."]),
      },
    });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.linktree] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.pages).toEqual([URL.linktree, archive, post(1), post(2)]);
    const n = ctx.snap.normalized!;
    expect(n.styleSamples).toEqual([
      "I tried twelve sunscreens this month and only two of them left my oily skin matte by noon.",
      "My rule for any new serum is simple: two weeks, one change at a time, and photos every morning.",
    ]);
    expect(n.styleSampleSources).toEqual([{ url: post(1), kind: "post" }, { url: post(2), kind: "post" }]);
  });

  it("a newsletter linked from a page that isn't A's link-in-bio is never read", async () => {
    const blog = "https://kay.example/blog";
    const net = fakeNet({ ...world, llm: () => undefined, pages: { [blog]: htmlPage("Kay's blog", ["A short note about skincare."], ["https://otherwriter.substack.com/"]) } });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [blog] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.pages).toEqual([blog]);
    expect(ctx.snap.normalized!.styleSamples).toEqual([]);
    expect(ctx.snap.normalized).not.toHaveProperty("styleSampleSources");
  });

  it("a slow newsletter post can't hold the step: samples from what arrived are kept", async () => {
    const sub = "https://kaywrites.substack.com/p/fast";
    const slow = "https://kaywrites.substack.com/p/slow";
    fakeNet({
      ...world, llm: () => undefined,
      pages: {
        [URL.linktree]: htmlPage("Kay Brooks | Linktree", ["Links for Kay Brooks, skincare creator."], [sub, slow]),
        [sub]: htmlPage("Fast", ["I tried twelve sunscreens this month and only two of them left my oily skin matte by noon."]),
        [slow]: hang,
      },
    });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.linktree] }, goal: "get a skincare brand deal" }, { step: "profile", signal: AbortSignal.timeout(400) });
    const t0 = Date.now();
    await profile.run(ctx);
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(ctx.snap.normalized!.styleSamples).toEqual(["I tried twelve sunscreens this month and only two of them left my oily skin matte by noon."]);
  });

  it("a Stan Store link is read once, and its offers are stored before the model answers (D43)", async () => {
    const net = fakeNet({ ...world, llm: () => undefined });
    const { ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.pages).toEqual([URL.stan]);
    expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, handles: ["@kaybeauty"], bookingUrl: URL.stan });
    // No model line yet: the audience is derived from the offer titles in code (live round 4).
    expect(ctx.snap.normalized).toMatchObject({ audience: "people who buy courses and coaching on oily skin routine", audienceSource: "derived" });
  });

  it("the model's audience wins and is marked as the model's; an empty one is derived from the offers (live round 4)", async () => {
    fakeNet(world);
    const a = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(a.ctx);
    expect(a.ctx.snap.normalized).toMatchObject({ audience: AUDIENCE, audienceSource: "model" });

    resetNet();
    stubKeys();
    fakeNet({ ...world, llm: prompt => ({ ...(llmReply(prompt) as object), audience: "" }) });
    const b = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
    await profile.run(b.ctx);
    expect(b.ctx.snap.normalized).toMatchObject({ audience: "people who buy courses and coaching on oily skin routine", audienceSource: "derived" });
  });

  describe("whose store it is (live round 4)", () => {
    const erin = STAN_HTML.replaceAll("Kay Brooks", "Erin Tremont");

    it("a store whose name is A's is used", async () => {
      fakeNet({ ...world, llm: () => undefined });
      const { events, ctx } = makeTestCtx({ profile: { name: "Kay Brooks", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, handles: ["@kaybeauty"] });
      expect(events.some(e => e.type === "debug" && e.detail.tag === "profile:not-own")).toBe(false);
    });

    it("someone else's store is ignored: no offers, samples, alias, handle, booking link or platforms; the feed says why", async () => {
      const net = fakeNet({ ...world, pages: { ...world.pages, [URL.stan]: erin } });
      const { ctx, events } = makeTestCtx({ profile: { name: "Kay Brooks", about: "Beauty creator, 40k on YouTube, Toronto", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      const n = ctx.snap.normalized!;
      expect(n).toEqual({
        aboutA: "Beauty creator, 40k on YouTube, Toronto", goal: { intent: "get a skincare brand deal", domain: "", constraints: [] },
        aliases: [], handles: [], orgs: [], isCreator: false, styleSamples: [],
      });
      expect(ctx.snap.people.a).toMatchObject({ aliases: [], handles: [] });
      expect(net.llm).toHaveLength(0);       // the only page wasn't A's: nothing for the model to read
      expect(events).toContainEqual(expect.objectContaining({ type: "debug", kind: "page", detail: expect.objectContaining({
        tag: "profile:not-own", url: URL.stan, note: "Link stan.store/kaybeauty looks like someone else's page (name mismatch); ignored",
      }) }));
      expect(events).toContainEqual(expect.objectContaining({ type: "step.progress", message: "stan.store/kaybeauty looks like Erin Tremont's page, not yours; skipped" }));
    });

    it("a store under another name is A's when A's other links have its handle (the linktree's instagram.com/kaybeauty)", async () => {
      fakeNet({ ...world, pages: { ...world.pages, [URL.stan]: erin } });
      const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, bookingUrl: URL.stan });
      expect(events.some(e => e.type === "debug" && e.detail.tag === "profile:not-own")).toBe(false);
    });

    it("a store under another name is A's when A's about line names its handle", async () => {
      fakeNet({ ...world, llm: () => undefined, pages: { ...world.pages, [URL.stan]: erin } });
      const { ctx, events } = makeTestCtx({ profile: { name: "Kay Brooks", about: "beauty creator, @kaybeauty everywhere", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, handles: ["@kaybeauty"], aliases: ["Erin Tremont"] });
      expect(events.some(e => e.type === "debug" && e.detail.tag === "profile:not-own")).toBe(false);
    });
  });

  describe("a goal plus one link: the name is read from the page (D48)", () => {
    const progress = (events: RunEvent[]) => events.flatMap(e => e.type === "step.progress" ? [e.message] : []);

    it("a bare Stan Store link: the name comes from its title, replaces You and is said in the feed", async () => {
      const net = fakeNet({ ...world, llm: () => undefined });
      const { ctx, events } = makeTestCtx({ profile: { name: "You", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.profile.name).toBe("Kay Brooks");
      expect(ctx.snap.people.a).toMatchObject({ name: "Kay Brooks", aliases: [], handles: ["@kaybeauty"] });
      expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS, aliases: [] });
      expect(progress(events)).toEqual(["Reading stan.store", "Reading your page… you're Kay Brooks"]);
      // The store named A, so the model isn't asked for a name.
      expect(net.llm[0].prompt).toContain("USER: Kay Brooks");
    });

    it("a bare Linktree link: its title gives the name before the store behind it is checked", async () => {
      const net = fakeNet(world);
      const { ctx, events } = makeTestCtx({ profile: { name: "You", links: [URL.linktree] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.people.a).toMatchObject({ name: "Kay Brooks", aliases: ["Kay Beauty"] });
      expect(progress(events)[1]).toBe("Reading your page… you're Kay Brooks");
      expect(ctx.snap.normalized).toMatchObject({ offers: OFFERS });
      // Named by code, so the model isn't asked for a name.
      expect(net.llm[0].prompt).toContain("USER: Kay Brooks");
      expect(net.llm[0].prompt).not.toContain('"name"');
    });

    it("a page whose title gives no name: the model's name counts only when it is written on the page", async () => {
      const site = "https://kay.example/about";
      const page = htmlPage("Welcome", ["Hi, I'm Kay Brooks. I review skincare for oily skin from a tiny Toronto bathroom every Sunday."]);
      const reply = (name: string) => (prompt: string) => ({ ...(llmReply(prompt) as object), name });
      for (const [name, want] of [["Kay Brooks", "Kay Brooks"], ["Kay Brookes", "You"]] as const) {
        resetNet();
        stubKeys();
        const net = fakeNet({ ...world, pages: { [site]: page }, llm: reply(name) });
        const { ctx } = makeTestCtx({ profile: { name: "You", links: [site] }, goal: "get a skincare brand deal" }, { step: "profile" });
        await profile.run(ctx);
        expect(net.llm[0].prompt).toContain("USER: (no name given)");
        expect(net.llm[0].prompt).toContain('"name": "their full name exactly as written on these pages');
        expect(ctx.snap.people.a!.name).toBe(want);
        expect(ctx.snap.profile.name).toBe(want);
      }
    });

    it("a name A typed is never replaced by the page's", async () => {
      fakeNet({ ...world, llm: () => undefined });
      const { ctx, events } = makeTestCtx({ profile: { name: "Kay B", about: "@kaybeauty", links: [URL.stan] }, goal: "get a skincare brand deal" }, { step: "profile" });
      await profile.run(ctx);
      expect(ctx.snap.people.a!.name).toBe("Kay B");
      expect(progress(events).some(m => m.includes("you're"))).toBe(false);
    });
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

describe("isCreator is decided in code (D45 follow-up)", () => {
  const GH = "https://github.com/itsmarsss";

  it("a CS student with only a GitHub link is not a creator; a creator with a store or channel is", () => {
    // The real demo run: the model said true for this profile.
    expect(isCreatorOf([GH], ["Waterloo CS/BBA double degree student", "Get a 20-minute chat with a product manager at Shopify"])).toBe(false);
    expect(isCreatorOf([GH], ["I make content about TypeScript"])).toBe(false);                     // no home for an audience
    expect(isCreatorOf(["https://linktr.ee/kaybeauty"], ["beauty creator, 40k on YouTube"])).toBe(true);
    expect(isCreatorOf(["https://stan.store/kaybeauty"], ["", "get a skincare brand deal"])).toBe(true);
    expect(isCreatorOf(["https://youtube.com/@kaybeauty"], ["40k subscribers who love skincare"])).toBe(true);
    expect(isCreatorOf(["https://youtube.com/@kaybeauty"], ["Software engineer"])).toBe(false);   // a channel, but no audience words
    expect(isCreatorOf(["https://youtube.com/watch?v=abc"], ["creator"])).toBe(false);            // a video link isn't a handle
  });

  it("step 1 ignores the model's isCreator and keeps A's school as A's own place", async () => {
    const page = htmlPage("itsmarsss (Kenny Ro) · GitHub", ["Kenny Ro builds Chrome extensions and Discord bots."]);
    const net = fakeNet({ pages: { [GH]: page }, llm: () => ({
      aboutA: "Kenny Ro is a Waterloo CS/BBA double degree student.", goal: { intent: "PM chat", domain: "product management", constraints: [] },
      aliases: [], orgs: [], isCreator: true, styleSamples: [], schools: ["Waterloo"],
    }) });
    const { ctx } = makeTestCtx({ profile: { name: "Kenny Ro", about: "Waterloo CS/BBA double degree student", links: [GH] }, goal: "Get a 20-minute chat with a product manager at Shopify" }, { step: "profile" });
    await profile.run(ctx);
    expect(net.llm).toHaveLength(1);
    expect(net.llm[0].prompt).not.toContain("isCreator");
    expect(ctx.snap.normalized).toMatchObject({ isCreator: false, schools: ["Waterloo"] });
    expect(ctx.snap.places?.found.a).toEqual([{ name: "Waterloo", type: "school", quote: "Waterloo CS/BBA double degree student", url: "", fromProfile: true }]);
  });

  it("a school neither A's about line nor A's pages name is not kept", async () => {
    fakeNet({ pages: { [GH]: htmlPage("itsmarsss · GitHub", ["Kenny Ro builds Chrome extensions and Discord bots."]) }, llm: () => ({
      aboutA: "", goal: { intent: "", domain: "", constraints: [] }, aliases: [], orgs: [], styleSamples: [], schools: ["Stanford"],
    }) });
    const { ctx } = makeTestCtx({ profile: { name: "Kenny Ro", about: "CS student", links: [GH] }, goal: "PM chat" }, { step: "profile" });
    await profile.run(ctx);
    expect(ctx.snap.places?.found.a ?? []).toEqual([]);
  });
});
