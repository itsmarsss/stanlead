import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, URL, llmReply, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { isFatal } from "../llm";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { givenFor, knownQueries, leadOnTarget, orbit, waveQueries } from "./4-orbit";
import { createRun, phase2 } from "../runner";
import { recall } from "../memory";
import { MAX_ORG_PER_PAGE, linkedInColleague } from "./extract";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const hang = (signal?: AbortSignal | null) => new Promise<Response>((_r, reject) =>
  signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" }))));
const near = (evs: RunEvent[]) => evs.flatMap(e => (e.type === "person.near" ? [e] : []));

// Steps 1-3 on the same world, then the orbit step.
async function research(w: FakeWorld) {
  const net = fakeNet(w);
  const { ctx, events } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit" });
  for (const s of [profile, spec, targets]) await s.run(ctx);
  const from = events.length;
  await orbit.run(ctx);
  return { net, ctx, events, orbitEvents: events.slice(from) };
}

describe("namesakes (D30)", () => {
  // Live run, Dec 5: pages about other people with the target's name passed acceptEdge, because
  // the name really is on the page next to the quote. Only the org tells them apart.
  it("extracts nothing from a page about a namesake that never names the target's org", async () => {
    const novelist = "https://books.example/maya-lee-novel";
    const w: FakeWorld = {
      ...world,
      search: (q, d) => (/"Maya Lee" "Glow Recipe" "worked with" OR partnered/.test(q) ? [{ url: novelist, title: "Maya Lee's new novel" }] : world.search!(q, d)),
      pages: { ...PAGES, [novelist]: htmlPage("Maya Lee's new novel", ["Maya Lee co-wrote the fantasy novel with Ann Other over three years in Lisbon."]) },
      llm: p => {
        const k = orbitKey(p);
        if (k?.url === novelist) return { people: [{ name: "Ann Other", handle: null, role: null, org: null, ring: "linked", relation: "coauthored", quote: "Maya Lee co-wrote the fantasy novel with Ann Other" }] };
        return llmReply(p);
      },
    };
    const { ctx, net } = await research(w);
    expect(net.pages).toContain(novelist);
    expect(net.llm.some(c => orbitKey(c.prompt)?.url === novelist)).toBe(false);
    expect(Object.values(ctx.snap.people).some(p => p.name === "Ann Other")).toBe(false);
  });

  it("takes a colleague from a LinkedIn title only when its current part names the org", () => {
    const url = "https://uk.linkedin.com/in/example-marc";
    expect(linkedInColleague("Marc Elwick - CEO & Founder BYOMA - LinkedIn", url, "Founder & CEO at BYOMA (Jan 2022 to present)", "BYOMA"))
      .toEqual({ name: "Marc Elwick", headline: "CEO & Founder BYOMA", quote: "Marc Elwick - CEO & Founder BYOMA - LinkedIn" });
    expect(linkedInColleague("Ann Other - Brand Manager at Glossier | Prev. BYOMA", url, "", "BYOMA")).toBeNull();
    expect(linkedInColleague("Ann Other - Brand Manager at Glossier", url, "Worked with BYOMA on a launch", "BYOMA")).toBeNull();
    expect(linkedInColleague("BYOMA | LinkedIn", "https://www.linkedin.com/company/byoma", "", "BYOMA")).toBeNull();
  });

  it("runs a lead only if it names the org, a linked person or a verified page's title", () => {
    const a = { names: ["BYOMA", "Jordan Park"], titles: ["Creator Week 2025 panels"] };
    expect(leadOnTarget("BYOMA Super Bowl campaign creators", a)).toBe(true);
    expect(leadOnTarget("Jordan Park night routine collab", a)).toBe(true);
    expect(leadOnTarget("Creator Week 2025 panel speakers", a)).toBe(true);
    expect(leadOnTarget("Reckon branding Aaron's Aa-Team Mr. T campaign credits", a)).toBe(false);
    expect(leadOnTarget("Science Fiction & Fantasy Marketing Podcast episode Rachel Aaker", a)).toBe(false);
    expect(leadOnTarget("anything at all", { names: [], titles: [] })).toBe(true);
  });
});

describe("waveQueries", () => {
  it("has with-org and no-org variants", () => {
    expect(waveQueries({ name: "Maya Lee", org: "Glow Recipe" })).toEqual([
      '"Maya Lee" "Glow Recipe"', 'site:linkedin.com/in "Glow Recipe"', '"Maya Lee" "Glow Recipe" interview OR podcast OR panel OR talk',
      '"Maya Lee" "Glow Recipe" "worked with" OR partnered OR client OR collaborated', '"Glow Recipe" team OR about',
    ]);
    expect(waveQueries({ name: "Ali Abdaal" })).toEqual([
      '"Ali Abdaal"', '"Ali Abdaal" interview OR podcast OR panel OR talk', '"Ali Abdaal" "worked with" OR partnered OR client OR collaborated', '"Ali Abdaal" team OR company OR agency',
    ]);
    // The goal's own ties (spec.ties, D34) replace the default: here, an agency search.
    expect(waveQueries({ name: "Sam Lee", org: "Northwind Studio" }, ['"case study" OR client', 'portfolio OR project'])).toEqual([
      '"Sam Lee" "Northwind Studio"', 'site:linkedin.com/in "Northwind Studio"', '"Sam Lee" "Northwind Studio" "case study" OR client',
      '"Sam Lee" "Northwind Studio" portfolio OR project', '"Northwind Studio" team OR about',
    ]);
  });
});

describe("step 4 · orbit", () => {
  it("caps pages per target at 10 (7 for the wave, the rest for leads) and reads each URL once", async () => {
    let n = 0;
    const many: FakeWorld = {
      ...world,
      search: (q, d) => (/^"(Maya Lee|Glow Recipe)"/.test(q) ? Array.from({ length: 4 }, () => ({ url: `https://many.example/p${n++}`, title: "p" })) : world.search!(q, d)),
      pages: new Proxy(PAGES, { get: (t, k: string) => t[k] ?? (k.startsWith("https://many.example/") ? htmlPage("p", ["Nothing about anyone at Glow Recipe here, just a long paragraph of text."]) : undefined) }),
    };
    const { net } = await research(many);
    const extractedForMaya = net.llm.filter(c => orbitKey(c.prompt)?.focal === "Maya Lee").map(c => orbitKey(c.prompt)!.url);
    expect(extractedForMaya.length).toBeLessThanOrEqual(10);
    expect(extractedForMaya.filter(u => u.startsWith("https://many.example/")).length).toBeLessThanOrEqual(7);
    expect(new Set(extractedForMaya).size).toBe(extractedForMaya.length);
    expect(new Set(net.pages).size).toBe(net.pages.length);
    expect(extractedForMaya.length).toBeGreaterThanOrEqual(7);
  });

  it("skips a page about a namesake: it never names the target's org", async () => {
    const other = "https://namesake.example/brewery";
    const w: FakeWorld = {
      ...world,
      search: (q, d) => (/^"Maya Lee" "Glow Recipe" podcast/.test(q) ? [{ url: other, title: "Brewery opening" }] : world.search!(q, d)),
      pages: { ...PAGES, [other]: htmlPage("Brewery opening", ["Maya Lee and Sam Ortiz opened a craft brewery in Ohio in 2016."]) },
    };
    const { net } = await research(w);
    expect(net.llm.some(c => orbitKey(c.prompt)?.url === other)).toBe(false);
  });

  it("caps org-ring entries at 12 per page, preferring goal-related roles", async () => {
    const staff = Array.from({ length: 20 }, (_, i) => ({ name: `Person Number${i}`, role: i >= 14 ? "Creator Partnerships" : "Accountant" }));
    const team = htmlPage("Our team | Glow Recipe", staff.map(s => `${s.name}, ${s.role} at Glow Recipe, based in Toronto.`));
    const w: FakeWorld = {
      ...world,
      pages: { ...PAGES, [URL.team]: team },
      llm: p => {
        const k = orbitKey(p);
        if (k?.url === URL.team && k.focal === "Maya Lee") {
          return { people: staff.map(s => ({ name: s.name, handle: null, role: s.role, org: "Glow Recipe", ring: "org", relation: "other", quote: `${s.name}, ${s.role} at Glow Recipe, based in Toronto.` })) };
        }
        return llmReply(p);
      },
    };
    const { orbitEvents } = await research(w);
    const org = near(orbitEvents).filter(e => e.ring === "org" && /^Person Number/.test(e.person.name));
    expect(org).toHaveLength(MAX_ORG_PER_PAGE);
    expect(org.filter(e => e.person.headline === "Creator Partnerships")).toHaveLength(6);
    for (const e of org) expect(e.orgEvidence?.url).toBe(URL.team);
  });

  it("Find my path (abort) stops new work at once; in-flight calls end within about a second", async () => {
    const ctl = new AbortController();
    const w: FakeWorld = { ...world, pages: { ...PAGES, [URL.panels]: hang, [URL.podcast]: hang, [URL.collab]: hang } };
    const net = fakeNet(w);
    const { ctx } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit", signal: ctl.signal });
    for (const s of [profile, spec, targets]) await s.run(ctx);
    const p = orbit.run(ctx);
    await new Promise(r => setTimeout(r, 150));
    const before = net.all.length;
    const t0 = Date.now();
    ctl.abort();
    await p;
    expect(Date.now() - t0).toBeLessThan(1500);
    await new Promise(r => setTimeout(r, 100));
    expect(net.all.length).toBe(before);              // nothing new started after the abort
  });

  it("a fatal model error (bad key) ends the step with that error", async () => {
    const w: FakeWorld = { ...world, llm: p => (orbitKey(p) ? undefined : llmReply(p)) };
    fakeNet(w);
    const { ctx } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "orbit" });
    for (const s of [profile, spec, targets]) await s.run(ctx);
    // From here on OpenRouter answers 401.
    const { setFetchForTests } = await import("../http");
    setFetchForTests(async input => (String(input).startsWith("https://openrouter.ai/")
      ? Response.json({ error: { message: "No auth credentials found" } }, { status: 401 })
      : Response.json({ results: [] })));
    const err = await orbit.run(ctx).then(() => null, e => e);
    expect(isFatal(err)).toBe(true);
  });

  it("someone found in both rings shows once, as linked; a target can be near another target", async () => {
    const { ctx } = await research(world);
    const maya = ctx.snap.targets[0].person.id;
    const ids = ctx.snap.near[maya].map(n => n.personId);
    expect(new Set(ids).size).toBe(ids.length);
    const chris = Object.values(ctx.snap.people).find(p => p.name === "Chris Tan")!;
    expect(ctx.snap.near[maya].find(n => n.personId === chris.id)).toEqual({ personId: chris.id, ring: "linked" });
    expect(chris.orgEvidence).toMatchObject({ url: URL.team });
  });

  it("attaches photos from a team page that names the person, before person.near goes out (#27)", async () => {
    const card = (img: string, text: string) => `<div class="card">${img}<p>${text}</p></div>`;
    const filler = "<p>This page is part of a hand-written test fixture. It has enough ordinary text for the page reader to keep it.</p>".repeat(3);
    const team = `<!doctype html><html><head><title>Our team | Glow Recipe</title></head><body><article><h1>Our team</h1>
${card(`<img src="https://cdn.glowrecipe.example/priya.jpg" alt="Priya Shah">`, "Priya Shah, Brand Marketing Lead, joined Glow Recipe in 2023 after six years in beauty retail.")}
${card(`<img src="https://cdn.glowrecipe.example/chris.jpg" alt="Chris">`, "Chris Tan, Social Lead at Glow Recipe, runs the brand's TikTok and creator seeding.")}
${card(`<img src="https://cdn.glowrecipe.example/kay.jpg" alt="Kay Brooks">`, "Kay Brooks reviewed our watermelon toner last spring.")}
${filler}</article></body></html>`;
    // The panel page's only image is a group shot: Jordan Park must not get it.
    const panels = PAGES[URL.panels].replace("<article>", `<article><img src="https://cdn.creatorweek.example/panel.jpg" alt="Maya Lee and Jordan Park on stage">`);
    const { ctx, orbitEvents } = await research({ ...world, pages: { ...PAGES, [URL.team]: team, [URL.panels]: panels } });
    const photo = (name: string) => Object.values(ctx.snap.people).find(p => p.name === name)?.photoUrl;
    expect(photo("Priya Shah")).toBe("https://cdn.glowrecipe.example/priya.jpg");
    expect(photo("Chris Tan")).toBe("https://cdn.glowrecipe.example/chris.jpg");
    expect(photo("Jordan Park")).toBeUndefined();
    // The chip arrives with its photo: no second event needed.
    const priyaNear = near(orbitEvents).find(e => e.person.name === "Priya Shah");
    expect(priyaNear?.person.photoUrl).toBe("https://cdn.glowrecipe.example/priya.jpg");
  });

  it("step 3 attaches a photo to candidates it reads from a page (the centre node's source, #27)", async () => {
    const team = PAGES[URL.team].replace("<article>", `<article><div><img src="https://cdn.glowrecipe.example/priya.jpg" alt="Priya Shah"></div>`);
    fakeNet({ ...world, pages: { ...PAGES, [URL.team]: team } });
    const { ctx } = makeTestCtx({ profile: PROFILE, goal: GOAL }, { step: "targets" });
    for (const s of [profile, spec, targets]) await s.run(ctx);
    const priya = Object.values(ctx.snap.people).find(p => p.name === "Priya Shah");
    expect(priya?.photoUrl).toBe("https://cdn.glowrecipe.example/priya.jpg");
    for (const t of ctx.snap.targets) expect(t.person.photoUrl).toBeUndefined();   // no target is named next to an image
  });
});

describe("edge dedupe at store time (live, Dec 6)", () => {
  // c2/c3: one LinkedIn quote stored under linkedin.com and www.linkedin.com, once as guest_of
  // and once as hosted: 4 edges and a verified count of 4 for 2 links.
  it("stores one edge for the same quote under www. and not, as guest_of one way and hosted the other", async () => {
    const [bare, www] = ["https://dup.example/ep-4", "https://www.dup.example/ep-4/"];
    const quote = "Maya Lee was a guest on the Glow Recipe Talks show hosted by Omar Haddad this spring";
    const page = htmlPage("Glow Recipe Talks, episode 4", [`${quote}.`, "The episode covers creator briefs and how brands pick partners for a launch."]);
    const w: FakeWorld = {
      ...world,
      search: (q, d) => (/"Maya Lee" "Glow Recipe" interview/.test(q) ? [{ url: bare, title: "Episode 4" }, { url: www, title: "Episode 4" }] : world.search!(q, d)),
      pages: { ...PAGES, [bare]: page, [www.replace(/\/$/, "")]: page },
      llm: p => {
        const k = orbitKey(p);
        if (k?.url === bare) return { people: [{ name: "Omar Haddad", handle: null, role: null, org: null, ring: "linked", relation: "guest_of", quote }] };
        if (k?.url?.startsWith("https://www.dup.example")) return { people: [{ name: "Omar Haddad", handle: null, role: "Host", org: null, ring: "linked", relation: "hosted", quote }] };
        return llmReply(p);
      },
    };
    const { ctx, orbitEvents, net } = await research(w);
    expect(net.pages.filter(u => u.includes("dup.example"))).toHaveLength(2);
    const omar = Object.values(ctx.snap.people).find(p => p.name === "Omar Haddad")!;
    const maya = ctx.snap.targets[0].person.id;
    const edges = ctx.snap.edges.filter(e => [e.from, e.to].includes(omar.id));
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ from: omar.id, to: maya, relation: "hosted" });   // guest_of is stored as its inverse
    expect(near(orbitEvents).filter(e => e.person.id === omar.id)).toHaveLength(1);
    expect(orbitEvents.filter(e => e.type === "edge.added" && e.personId === omar.id)).toEqual([]);
  });
});

describe("names the user said they know (D49)", () => {
  const WORKSHOP = "https://glowtalk.example/workshop";
  const LIAR = "https://gossip.example/ivy";
  const knownWorld: FakeWorld = {
    ...world,
    search: (q, d) => {
      if (/^"Nora Fields" "Glow Recipe"$/.test(q)) return [{ url: WORKSHOP, title: "Glow Recipe creator workshop" }];
      if (/^"Ivy Liar" "Glow Recipe"$/.test(q)) return [{ url: LIAR, title: "Glow Recipe gossip" }];
      if (/"(Nora Fields|Ivy Liar|Zed Quill)"/.test(q)) return [];
      return world.search!(q, d);
    },
    pages: {
      ...PAGES,
      [WORKSHOP]: htmlPage("Glow Recipe creator workshop", ["Nora Fields and Maya Lee ran the Glow Recipe creator workshop together in May."], [], "2025-05-20"),
      [LIAR]: htmlPage("Glow Recipe gossip", ["Glow Recipe launched a new toner this spring.", "Ivy Liar posted a review of it."], [], "2025-05-20"),
    },
    llm: p => {
      const k = orbitKey(p);
      if (k?.url === WORKSHOP && k.focal === "Maya Lee") return { people: [{ name: "Nora Fields", handle: null, role: null, org: null, ring: "linked", relation: "collaborated",
        quote: "Nora Fields and Maya Lee ran the Glow Recipe creator workshop together in May." }] };
      // A quote the page doesn't hold: acceptEdge must reject it, so Ivy is never stored or tapped.
      if (k?.url === LIAR && k.focal === "Maya Lee") return { people: [{ name: "Ivy Liar", handle: null, role: null, org: null, ring: "linked", relation: "worked_with",
        quote: "Ivy Liar and Maya Lee co-founded the Glow Recipe creator council." }] };
      return llmReply(p);
    },
  };
  const KNOWS = [
    { name: "Nora Fields", closeness: 3 as const, note: "We shot a launch video together" },
    { name: "Zed Quill" },
    { name: "Ivy Liar" },
  ];

  it("searches each name first, taps a verified match with the given closeness and note, and a path goes through them", async () => {
    const net = fakeNet(knownWorld);
    const h = createRun(PROFILE, GOAL, undefined, "owner:d49", KNOWS);
    await h.phase1Done;
    const evs = h.events;

    // Known-name queries go before every other orbit query (top priority, above lead affinity).
    const firstWave = net.queries.indexOf('"Maya Lee" "Glow Recipe"');
    const known = net.queries.indexOf('"Nora Fields" "Glow Recipe"');
    expect(known).toBeGreaterThanOrEqual(0);
    expect(known).toBeLessThan(firstWave);
    expect(net.queries).toContain('"Nora Fields" "Maya Lee"');
    expect(net.queries).toContain('"Zed Quill" "Topicals"');
    const progress = evs.flatMap(e => (e.type === "step.progress" ? [e.message] : []));
    expect(progress).toContain("Checking Nora Fields, who you said you know");
    expect(progress.filter(m => m.startsWith("Checking Nora Fields"))).toHaveLength(1);

    // The edge passed acceptEdge and was stored like any other; Nora is a normal orbit person, tapped.
    const nora = Object.values(h.snap.people).find(p => p.name === "Nora Fields")!;
    const maya = Object.values(h.snap.people).find(p => p.name === "Maya Lee")!.id;
    expect(h.snap.edges.some(e => [e.from, e.to].includes(nora.id) && e.evidenceUrl === WORKSHOP && e.evidenceVia === "page")).toBe(true);
    expect(near(evs).some(e => e.person.id === nora.id && e.dId === maya)).toBe(true);
    expect(h.snap.knows[nora.id]).toMatchObject({ closeness: 3, voiceNote: "We shot a launch video together" });
    expect(progress).toContain("Tapped Nora Fields: you said you know them");
    expect(recall("owner:d49").map(k => [k.name, k.closeness])).toContainEqual(["Nora Fields", 3]);   // D40

    // Not found, and found only with an invented quote: recorded as unmatched, never stored or tapped.
    expect(h.snap.knowsUnmatched).toEqual(["Zed Quill", "Ivy Liar"]);
    expect(progress).toContain("Couldn't find Zed Quill near any target (yet)");
    expect(progress).toContain("Couldn't find Ivy Liar near any target (yet)");
    expect(Object.values(h.snap.people).some(p => p.name === "Ivy Liar")).toBe(false);
    expect(h.snap.rejected.some(r => r.url === LIAR && r.to === "Ivy Liar")).toBe(true);
    expect(Object.keys(h.snap.knows)).toEqual([nora.id]);

    await phase2(h);
    expect(h.snap.paths?.some(p => p.nodes.join(">") === `a>${nora.id}>${maya}`)).toBe(true);
  });

  it("builds the name queries from the target's org, name and a different headline company", () => {
    expect(knownQueries("Nora Fields", { name: "Maya Lee", org: "Glow Recipe" })).toEqual(['"Nora Fields" "Glow Recipe"', '"Nora Fields" "Maya Lee"']);
    expect(knownQueries("Nora Fields", { name: "Ali Abdaal" })).toEqual(['"Nora Fields" "Ali Abdaal"']);
    expect(knownQueries("Nora Fields", { name: "Mike Ro", org: "Acme", headline: "Founder at Ro Studio" })).toEqual(['"Nora Fields" "Acme"', '"Nora Fields" "Mike Ro"', '"Nora Fields" "Ro Studio"']);
  });

  it("matches a person by full normalised name or alias only", () => {
    const given = [{ name: "Nora  Fields" }, { name: "Cher" }];
    expect(givenFor(given, { name: "nora fields", aliases: [] })?.name).toBe("Nora  Fields");
    expect(givenFor(given, { name: "N. Fields", aliases: ["Nora Fields"] })).toBeDefined();
    expect(givenFor(given, { name: "Cher", aliases: [] })).toBeUndefined();          // one word is too weak
    expect(givenFor(given, { name: "Nora Fieldstone", aliases: [] })).toBeUndefined();
  });
});
