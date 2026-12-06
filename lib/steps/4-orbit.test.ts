import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PAGES, PROFILE, URL, llmReply, world } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { isFatal } from "../llm";
import { makeTestCtx } from "../testing/ctx";
import { fakeNet, htmlPage, orbitKey, resetNet, stubKeys, type FakeWorld } from "../testing/fakeNet";
import { profile } from "./1-profile";
import { spec } from "./2-spec";
import { targets } from "./3-targets";
import { PHASE1_MAX_MS, givenFor, knownFound, knownQueries, leadOnTarget, orbit, thinTargets, topUpMs, waveQueries } from "./4-orbit";
import { createRun, phase2 } from "../runner";
import { recall } from "../memory";
import { MAX_ORG_PER_PAGE, linkedInColleague } from "./extract";
import { checkEdges } from "../../eval/checks";
import { cachedPageText } from "../../eval/harness";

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
      if (/^"Nora Fields" "Glow Recipe"$/.test(q)) return [{ url: WORKSHOP, title: "Glow Recipe creator workshop", text: "Nora Fields and Maya Lee ran the Glow Recipe creator workshop together." }];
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

    // Not found, and found only with an invented quote: recorded as unmatched, with what was
    // checked. They are tapped on A's word alone: no ring, no edge, so no path (rules 1 and 2).
    const n = h.snap.targets.length;
    expect(h.snap.knowsUnmatched).toEqual(["Zed Quill", "Ivy Liar"]);
    expect(progress).toContain(`Checked Zed Quill against ${n} targets: no public link found`);
    expect(progress).toContain(`Checked Ivy Liar against ${n} targets: no public link found`);
    expect(h.snap.rejected.some(r => r.url === LIAR && r.to === "Ivy Liar")).toBe(true);
    const declared = ["Zed Quill", "Ivy Liar"].map(name => Object.values(h.snap.people).find(p => p.name === name)!);
    for (const p of declared) {
      expect(h.snap.knows[p.id]).toMatchObject({ closeness: 2 });
      expect(Object.values(h.snap.near).flat().some(x => x.personId === p.id)).toBe(false);
      expect(h.snap.edges.some(e => [e.from, e.to].includes(p.id))).toBe(false);
    }
    expect(progress).toContain("Tapped Zed Quill: you said you know them, no public link to a target");
    expect(Object.keys(h.snap.knows).sort()).toEqual([nora.id, ...declared.map(p => p.id)].sort());

    await phase2(h);
    expect(h.snap.paths?.some(p => p.nodes.join(">") === `a>${nora.id}>${maya}`)).toBe(true);
    expect(h.snap.paths?.some(p => declared.some(d => p.nodes.includes(d.id)))).toBe(false);
  });

  // D58: r_cbb7d407ebf7 ran ~22 known-name searches (4 names x 3 targets) and none named both.
  it("searches each name against each org once, and against a target's name only when the org search named both", async () => {
    const net = fakeNet(knownWorld);
    const h = createRun(PROFILE, GOAL, undefined, "owner:d58", KNOWS);
    await h.phase1Done;
    const asked = (name: string) => net.queries.filter(q => q.startsWith(`"${name}" `));
    const orgs = h.snap.targets.map(t => t.person.org).filter((o): o is string => !!o);
    // Nora's "Glow Recipe" result names her and the org: Maya's own name search runs too.
    expect(asked("Nora Fields")).toContain('"Nora Fields" "Maya Lee"');
    // Zed's and Ivy's org searches named nobody: no per-target name searches at all.
    for (const name of ["Zed Quill", "Ivy Liar"]) {
      expect(asked(name).sort()).toEqual([...new Set(orgs)].map(o => `"${name}" "${o}"`).sort());
    }
    // Before D58 every name searched every target's org and name: 2 per target here.
    expect(net.queries.filter(q => /^"(Zed Quill|Ivy Liar)" /.test(q)).length).toBeLessThan(2 * 2 * h.snap.targets.length);
  });

  it("knownFound needs a result naming the person in full and the org", () => {
    const r = (title: string, snippet = "") => ({ url: "https://x.example/", title, snippet });
    expect(knownFound("Nikolai Garnett", "Shopify", [r("Better context for your store's data", "Work with Nikolai Garnett on analytics at Shopify.")])).toBe(true);
    expect(knownFound("Kenny Ro", "Atlassian", [r("Atlassian Team '25 sessions", "Hear from the Jira team.")])).toBe(false);
    expect(knownFound("Kenny Ro", "Atlassian", [r("Kenny Ro's portfolio", "Projects in React and Go.")])).toBe(false);
    expect(knownFound("Jack Le", "Shopify", [r("Jack Lee joins Shopify")])).toBe(false);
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

// Live round six: cold, Arina Hemati joined Province Apothecary's org ring; warm, on the same
// cache, she was "near no target". With every cached search resolving at once, the name query's
// pages used up the known-name page cap before the org query's LinkedIn result was checked.
describe("known names, whatever search returns first (D49 follow-up)", () => {
  const EXA = "https://api.exa.ai/search";
  const LIA = "https://www.linkedin.com/in/lia-moreno";
  const RAE = "https://ca.linkedin.com/in/rae-kim";
  const fill = (n: number) => `https://glownews.example/${n}`;
  const news = (ns: number[]) => ns.map(n => ({ url: fill(n), title: "Glow Recipe news" }));
  const w: FakeWorld = {
    ...world,
    search: (q, d) => {
      // Proof only the colleague check accepts (no org parsed from the title), after 3 pages.
      if (/^"Lia Moreno" "Glow Recipe"$/.test(q)) return [...news([1, 2, 3]), { url: LIA, title: "Lia Moreno - Creator Partnerships Glow Recipe | LinkedIn", text: "Lia Moreno. Creator Partnerships at Glow Recipe. New York." }];
      if (/^"Lia Moreno" "Maya Lee"$/.test(q)) return news([4, 5, 6]);
      // Several titles run together, naming the target's org; her own profile says Kim Studio.
      if (/^"Rae Kim" "Glow Recipe"$/.test(q)) return [{ url: RAE, title: "Rae Kim - Content Lead & Creat…Glow Recipe | Skincare …All Products — Glow RecipeHome | Rae Kim…",
        text: "# Rae Kim\n\nContent Strategist | Photographer\n\n## Experience\n\n### Founder & Creative Director - [Kim Studio](https://www.linkedin.com/company/kim-studio) (Current)\n\nNov 2018 - Present" }];
      if (/"(Lia Moreno|Rae Kim)"/.test(q)) return [];
      return world.search!(q, d);
    },
    pages: { ...PAGES, ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(n => [fill(n), htmlPage("Glow Recipe news", [`Glow Recipe launched toner number ${n} this spring.`], [], "2025-05-20")])) },
  };
  const KNOWS = [{ name: "Lia Moreno", closeness: 3 as const }, { name: "Rae Kim" }];

  // Delays (ms) for the known-name searches, by the order they are issued; every other call is instant.
  async function runWith(delays: number[], knownAt: number[]) {
    let call = 0;
    const net = fakeNet(w, url => {
      if (url !== EXA) return 0;
      const i = knownAt.indexOf(call++);
      return i < 0 ? 0 : delays[i % delays.length];
    });
    const h = createRun(PROFILE, GOAL, undefined, undefined, KNOWS);
    await h.phase1Done;
    await phase2(h);
    const person = (name: string) => Object.values(h.snap.people).find(p => p.name === name);
    const lia = person("Lia Moreno"), rae = person("Rae Kim");
    const progress = h.events.flatMap(e => (e.type === "step.progress" ? [e.message] : []));
    const sig = JSON.stringify({
      near: Object.fromEntries(Object.entries(h.snap.near).map(([d, l]) => [d, l.map(n => `${n.personId}:${n.ring}`).sort()]).sort()),
      knows: Object.values(h.snap.knows).map(k => `${k.personId}:${k.closeness}`).sort(),
      lia: lia && { org: lia.org, orgEvidence: lia.orgEvidence }, rae: rae && { org: rae.org, headline: rae.headline, orgEvidence: rae.orgEvidence },
      paths: (h.snap.paths ?? []).map(p => p.nodes.join(">")).sort(),
    });
    return { h, net, lia, rae, progress, sig };
  }

  it("taps the same people with the same evidence and paths in every arrival order", async () => {
    // First run, no delays: where the known-name searches fall among all search calls.
    const dry = await runWith([0], []);
    const known = dry.net.queries.flatMap((q, i) => (/"(Lia Moreno|Rae Kim)"/.test(q) ? [i] : []));
    expect(known.length).toBeGreaterThanOrEqual(4);
    resetNet(); stubKeys();
    const n = known.length;
    const orders = [
      known.map((_, i) => i * 15), known.map((_, i) => (n - i) * 15),       // in order, reversed
      known.map((_, i) => ((i * 3) % n) * 15), known.map((_, i) => (i % 2 ? 0 : 40)),   // interleaved, name queries first
    ];
    const sigs: string[] = [dry.sig];
    for (const delays of orders) {
      const r = await runWith(delays, known);
      resetNet(); stubKeys();
      const maya = Object.values(r.h.snap.people).find(p => p.name === "Maya Lee")!.id;
      // Lia: in Maya's org ring from her own LinkedIn title, tapped at 3, a company path through her.
      expect(r.h.snap.near[maya]).toContainEqual({ personId: r.lia!.id, ring: "org" });
      expect(r.lia!.orgEvidence).toEqual({ url: LIA, quote: "Lia Moreno - Creator Partnerships Glow Recipe | LinkedIn" });
      expect(r.h.snap.knows[r.lia!.id]).toMatchObject({ closeness: 3 });
      expect(r.h.snap.paths?.some(p => p.nodes.join(">") === `a>${r.lia!.id}>${maya}`)).toBe(true);
      // Rae: the garbled title is not proof and her own profile is at Kim Studio, so she joins no
      // ring; she is tapped on A's word, with her own org, and no path goes through her.
      expect(Object.values(r.h.snap.near).flat().some(x => x.personId === r.rae!.id)).toBe(false);
      expect(r.rae).toMatchObject({ org: "Kim Studio", headline: "Founder & Creative Director" });
      expect(r.h.snap.knows[r.rae!.id]).toMatchObject({ closeness: 2 });
      expect(r.h.snap.paths?.some(p => p.nodes.includes(r.rae!.id))).toBe(false);
      expect(r.progress).toContain(`Checked Rae Kim against ${r.h.snap.targets.length} targets: no public link found`);
      expect(r.progress).toContain("Tapped Rae Kim: you said you know them (Founder & Creative Director at Kim Studio), no public link to a target");
      sigs.push(r.sig);
    }
    expect(new Set(sigs).size).toBe(1);
  }, 30_000);
});

describe("short quotes widened to the page's sentence (MrBeast run, Dec 6)", () => {
  // Nine orbit mentions came back with a bare name as the quote and were thrown out as too short.
  it("stores the whole sentence naming both people; keeps rejecting when no sentence does or the fragment isn't there", async () => {
    const url = "https://short.example/ep-7";
    const both = "Maya Lee was a guest on the Glow Recipe Talks show hosted by Omar Haddad this spring.";
    const page = htmlPage("Glow Recipe Talks, episode 7", [both, "The episode covers creator briefs and how brands choose partners.", "Priya Nand produced every episode of the series."]);
    const w: FakeWorld = {
      ...world,
      search: (q, d) => (/"Maya Lee" "Glow Recipe" interview/.test(q) ? [{ url, title: "Episode 7" }] : world.search!(q, d)),
      pages: { ...PAGES, [url]: page },
      llm: p => {
        const k = orbitKey(p);
        if (k?.url === url && k.focal === "Maya Lee") {
          const m = (name: string, quote: string) => ({ name, handle: null, role: null, org: null, ring: "linked", relation: "collaborated", quote });
          return { people: [m("Omar Haddad", "Omar Haddad"), m("Priya Nand", "Priya Nand"), m("Zed Quill", "Zed Quill")] };
        }
        return llmReply(p);
      },
    };
    const { ctx } = await research(w);
    const omar = Object.values(ctx.snap.people).find(p => p.name === "Omar Haddad")!;
    const edge = ctx.snap.edges.find(e => [e.from, e.to].includes(omar.id))!;
    expect(edge).toMatchObject({ evidenceUrl: url, evidenceQuote: both, quoteWidened: true });
    const rej = ctx.snap.rejected.filter(r => r.url === url);
    expect(rej.map(r => [r.to, r.reason, r.quote])).toEqual([["Priya Nand", "quote_too_short", "Priya Nand"], ["Zed Quill", "quote_too_short", "Zed Quill"]]);
    expect(Object.values(ctx.snap.people).some(p => p.name === "Priya Nand" || p.name === "Zed Quill")).toBe(false);
    expect(ctx.snap.edges.filter(e => e.quoteWidened)).toEqual([edge]);
    // The eval re-runs the unchanged acceptEdge on the widened quote from the cached page.
    const checked = checkEdges(ctx.snap, cachedPageText);
    expect(checked.failures).toEqual([]);
    expect(checked.checked).toBeGreaterThan(0);
  });
});

describe("top-up for thin targets (D58)", () => {
  it("is for targets with fewer than 3 people near them", () => {
    const p = (id: string) => ({ id, name: id, aliases: [], handles: [], urls: [] });
    const t = (id: string) => ({ person: p(id), fit: 1, fitReason: "", sourceUrl: "" });
    const n = (k: number) => Array.from({ length: k }, (_, i) => ({ personId: `x${i}`, ring: "linked" as const }));
    const snap = { targets: [t("d1"), t("d2"), t("d3")], people: { d1: p("d1"), d2: p("d2") }, near: { d1: n(3), d2: n(2) } };
    expect(thinTargets(snap as never)).toEqual(["d2"]);   // d3 was merged away
  });

  it("takes only the time steps 1-3 left unused in phase 1", () => {
    expect(PHASE1_MAX_MS).toBe(8_000 + 12_000 + 24_000 + 40_000);
    expect(topUpMs(1_000_000 + 7_000, 1_000_000)).toBe(20_000);   // a fast start: the full 20 s
    expect(topUpMs(1_000_000 + 29_000, 1_000_000)).toBe(15_000);  // r_cbb7d407ebf7: orbit at 29 s
    expect(topUpMs(1_000_000 + 40_000, 1_000_000)).toBe(0);       // 4 s left: not worth a read
  });
});
