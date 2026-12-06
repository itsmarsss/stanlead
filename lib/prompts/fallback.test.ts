import { describe, expect, it } from "vitest";
import { addPlanYears, datePlan, fallbackPrompt, planIssues, yearlessDates } from "./fallback";
import { hooksPrompt } from "./hooks";

const hooks = [{ hook: "Hosted a launch lunch at Bubble", quote: "We hosted an intimate lunch.", url: "https://example.com/post", date: "2026-11-01" }];

describe("earn-a-link and hooks prompts keep the target's current org", () => {
  it("tells the fallback model where the target works now", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaron", headline: "Creator Manager", org: "BYOMA" }, intent: "a brand deal", hooks });
    expect(p).toContain("There is no warm path yet.");
    expect(p).toContain("Rachel Aaron works at BYOMA now.");
    expect(p).toContain("never suggest promoting, reviewing or tagging another company's product");
  });
  it("adds nothing when the target has no org", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks });
    expect(p).not.toContain("works at");
  });
  it("asks the hooks model to name an earlier employer", () => {
    const p = hooksPrompt.build({ name: "Rachel Aaron", org: "BYOMA", pages: [{ url: "https://example.com/post", date: "2026-11-01", text: "x" }] });
    expect(p.startsWith("From these pages, list up to 3 recent")).toBe(true);
    expect(p).toContain("They work at BYOMA now.");
    expect(hooksPrompt.build({ name: "Rachel Aaron", pages: [] })).not.toContain("They work at");
  });
});

describe("earn-a-link prompt says who is asking", () => {
  const sources = [{ url: "https://example.com/panel", quote: "Rachel Aaron spoke on the panel." }];
  it("adds the user's about line in both branches", () => {
    const about = "Skincare creator, 40k followers, films honest routines";
    for (const p of [
      fallbackPrompt.build({ aName: "Ana", aboutA: about, d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks }),
      fallbackPrompt.build({ aName: "Ana", aboutA: about, d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks: [], sources }),
    ]) {
      expect(p).toContain(`Who's asking: ${about}`);
      expect(p).toContain("There is no warm path yet.");
    }
  });
  it("leaves the line out when there is no about", () => {
    expect(fallbackPrompt.build({ aName: "Ana", aboutA: " ", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks })).not.toContain("Who's asking");
  });
});

describe("earn-a-link prompt with no hooks known", () => {
  const sources = [{ url: "https://example.com/panel", quote: "Rachel Aaron, Creator Manager at BYOMA, spoke on the panel.", date: "2026-10-01" }];
  it("plans from the target's sources and keeps the no-warm-path marker", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaron", org: "BYOMA", why: "Runs creator deals" }, intent: "a brand deal", hooks: [], sources });
    expect(p).toContain("There is no warm path yet.");
    expect(p).toContain("Rachel Aaron works at BYOMA now.");
    expect(p).toContain("No recent posts, talks or launches by Rachel Aaron are known.");
    expect(p).toContain("Why Rachel Aaron fits the goal: Runs creator deals");
    expect(p).toContain('- "Rachel Aaron, Creator Manager at BYOMA, spoke on the panel." (https://example.com/panel, 2026-10-01)');
    expect(p).toContain("Each step's url must be one of the source urls above.");
    expect(p).not.toContain("Each step must use one of the hooks above.");
  });
  it("uses the hooks branch whenever hooks exist", () => {
    const p = fallbackPrompt.build({ aName: "Ana", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks, sources });
    expect(p).toContain("Each step must use one of the hooks above.");
    expect(p).not.toContain("https://example.com/panel");
  });
});

import { fitPrompt } from "./fit";
import { whyPrompt } from "./why";
import { cleanTies } from "../steps/2-spec";
import { DEFAULT_TIES } from "../steps/ties";

describe("goal-agnostic research (D34)", () => {
  it("keeps the spec's own ties, else the generic default", () => {
    expect(cleanTies(['"case study" OR client', ' "case study" OR client ', "x".repeat(90)])).toEqual(['"case study" OR client']);
    expect(cleanTies(undefined)).toEqual(DEFAULT_TIES);
    expect(DEFAULT_TIES.join(" ")).not.toMatch(/campaign|creator|brand/i);
  });
  it("scores a person's own role, not who they appeared next to", () => {
    expect(fitPrompt.build({ aboutA: "x", intent: "y", people: [] })).toContain("Score the person's OWN role");
  });
  it("tells the path writer who each edge connects", () => {
    const p = whyPrompt.build([{ pathId: "p1", kind: "known", nodes: [], edges: [{ between: ["Lorraine Lee", "Alanah Joseph"], relation: "collaborated", quote: "q" }], orgEvidence: null, sharedContext: null }]);
    expect(p).toContain('"between":["Lorraine Lee","Alanah Joseph"],"relation":"collaborated","verb":"collaborated with","says":"Lorraine Lee collaborated with Alanah Joseph"');
    expect(p).toContain("never say the user worked");
  });
});

import { headlineOrgs } from "../steps/extract";
import { waveQueries } from "../steps/4-orbit";

describe("a founder's own company from the headline (D34)", () => {
  it("reads the companies a headline names", () => {
    expect(headlineOrgs("Founder of Harborview Web Design")).toEqual(["Harborview Web Design"]);
    expect(headlineOrgs("Partner at Acme & Co")).toEqual(["Acme & Co"]);
    expect(headlineOrgs("Partner at Acme & Co, advisor at Northwind")).toEqual(["Acme & Co", "Northwind"]);
    expect(headlineOrgs("Creative Director")).toEqual([]);
    expect(headlineOrgs(undefined)).toEqual([]);
  });
  it("never reads a job title as an org (only the employer part counts)", () => {
    expect(headlineOrgs("Head of Partnerships at Glow Recipe")).toEqual(["Glow Recipe"]);
    expect(headlineOrgs("Head of Growth @ Stripe")).toEqual(["Stripe"]);
    expect(headlineOrgs("Chief of Staff at Notion")).toEqual(["Notion"]);
    expect(headlineOrgs("Director of Brand Marketing")).toEqual([]);
    expect(headlineOrgs("Co-founder of Acme at Northwind")).toEqual(["Northwind"]);
    expect(headlineOrgs("CEO of Bloom | advisor @Stripe")).toEqual(["Bloom", "Stripe"]);
  });
  it("never runs a query without the org when the target has one", () => {
    for (const headline of ["Head of Partnerships at Glow Recipe", "Head of Growth @ Stripe", "Director of Brand Marketing", "Chief of Staff at Notion"]) {
      const qs = waveQueries({ name: "Maya Lee", org: "Glow Recipe", headline });
      expect(qs.every(q => q.includes('"Glow Recipe"') || /^"Maya Lee" "(Stripe|Notion)"$/.test(q))).toBe(true);
      expect(qs.join(" ")).not.toMatch(/"(Partnerships|Growth|Staff|Brand Marketing)"/);
    }
  });
  it("adds a query for it when it isn't the org", () => {
    const q = waveQueries({ name: "Austin Miedema", org: "Logos", headline: "Founder of Harborview Web Design" });
    expect(q[1]).toBe('"Austin Miedema" "Harborview Web Design"');
    expect(waveQueries({ name: "Maya Lee", org: "Glow Recipe", headline: "Partnerships at Glow Recipe" })).toHaveLength(5);
  });
});

import { BANNED_PHRASES } from "./fallback";
import { checkFallbackQuality } from "../../eval/checks";
import { emptySnapshot } from "../testing/ctx";

describe("earn-a-link quality: dates, voice, concrete steps", () => {
  const dated = [
    { hook: "Hosted The Buying Journey Series, a free live workshop, on November 25, 2026.", url: "https://example.com/workshop", date: "unknown" },
    { hook: "Will speak at the Indie Beauty Expo on January 20, 2027.", url: "https://example.com/expo", date: "2026-11-30" },
    { hook: "Launched a refill program", url: "https://example.com/refill", date: "2026-11-01" },
  ];
  it("passes today's date and labels each hook past, upcoming or undated", () => {
    const p = fallbackPrompt.build({ aName: "Kay", d: { name: "Oyéta" }, intent: "a brand deal", hooks: dated, today: "2026-12-06" });
    expect(p).toContain("Today is 2026-12-06.");
    expect(p).toContain("- Hosted The Buying Journey Series, a free live workshop, on November 25, 2026. (https://example.com/workshop, posted unknown) [PAST: happened 2026-11-25]");
    expect(p).toContain("(https://example.com/expo, posted 2026-11-30) [UPCOMING: 2027-01-20]");
    expect(p).toContain("(https://example.com/refill, posted 2026-11-01) [undated]");
    expect(p).toContain("never suggest attending, joining or registering for it");
  });
  it("labels source quotes too, and defaults today to the current date", () => {
    const p = fallbackPrompt.build({ aName: "Kay", d: { name: "Oyéta" }, intent: "x", hooks: [], sources: [{ url: "https://example.com/s", quote: "She ran the seminar on 9 October 2026." }] });
    expect(p).toContain(`Today is ${new Date().toISOString().slice(0, 10)}.`);
    expect(p).toContain("[PAST: happened 2026-10-09]");
  });
  it("asks for a friend's advice and bans the growth-hack phrases", () => {
    const p = fallbackPrompt.build({ aName: "Kay", d: { name: "Oyéta" }, intent: "x", hooks });
    expect(p).toContain("well-connected friend");
    for (const s of ["engage with their content", "add value", "get on their radar", "as a fan"]) {
      expect(p).toContain(`"${s}"`);
      expect(BANNED_PHRASES.some(re => re.test(s))).toBe(true);
    }
    expect(BANNED_PHRASES.some(re => re.test("Post a short note, as a fan observing"))).toBe(true);
    expect(BANNED_PHRASES.some(re => re.test("get on Stefan's radar"))).toBe(true);
    expect(BANNED_PHRASES.some(re => re.test("Reply to her Nov 25 session post with one onboarding question"))).toBe(false);
  });

  const snapWith = (steps: { action: string; where: string; url: string; why: string }[]) => {
    const snap = emptySnapshot({ name: "Kay", about: "x", links: [] }, "x");
    snap.createdAt = Date.UTC(2026, 11, 6);
    snap.hooks = { d: dated };
    snap.fallback = { dId: "d", steps };
    return snap;
  };
  it("eval check: known url, ≤ 40 words, no banned phrase, nothing past to attend", () => {
    const good = { action: "Reply to her Nov 25 workshop recap with the one question your viewers ask about refills", where: "the workshop page", url: "https://example.com/workshop", why: "shows you know her buyers" };
    const expo = { action: "Register for the Indie Beauty Expo where she speaks on January 20, 2027", where: "the expo page", url: "https://example.com/expo", why: "meet her in person" };
    const r = checkFallbackQuality(snapWith([good, expo]));
    expect(r.checked).toBe(2);
    expect(r.failures).toEqual([]);
    const bad = checkFallbackQuality(snapWith([
      { action: "Attend The Buying Journey Series workshop", where: "the series page", url: "https://example.com/workshop", why: "meet her" },
      { action: "Join the seminar on October 9, 2026", where: "x", url: "https://example.com/refill", why: "y" },
      { action: "Post a short note as a fan observing", where: "x", url: "https://example.com/refill", why: "y" },
      { action: "Comment ".repeat(41), where: "x", url: "https://example.com/refill", why: "y" },
      { action: "Email the team", where: "x", url: "https://made-up.example/team", why: "y" },
    ])).failures;
    expect(bad).toHaveLength(5);
    expect(bad[0]).toContain("attends an event that happened before 2026-12-06");
    expect(bad[1]).toContain("attends an event");
    expect(bad[2]).toContain("banned phrase");
    expect(bad[3]).toContain("42 words");
    expect(bad[4]).toContain("isn't a known source");
  });
});

describe("earn-a-link prompt knows what the creator sells (D44)", () => {
  const offers = [{ title: "4-week oily-skin routine course", kind: "course" }, { title: "routine call", kind: "coaching" },
    { title: "starter guide", kind: "freebie" }, { title: "brand kit", kind: "digital product" }];
  it("lists at most 3 offers and the audience, with the single-offer rule, in both branches", () => {
    const sources = [{ url: "https://example.com/panel", quote: "Rachel Aaron spoke on the panel." }];
    for (const p of [
      fallbackPrompt.build({ aName: "Kay", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks, offers, audience: "people with acne-prone skin" }),
      fallbackPrompt.build({ aName: "Kay", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks: [], sources, offers, audience: "people with acne-prone skin" }),
    ]) {
      expect(p).toContain(`What Kay sells (Stan Store, titles as written): "4-week oily-skin routine course" (course); "routine call" (coaching); "starter guide" (freebie). For: people with acne-prone skin`);
      expect(p).not.toContain("brand kit");
      expect(p).toContain("one step may use ONE of them");
      expect(p).toContain("Never more than one offer in a step or a plan");
      expect(p).toContain("never a price");
    }
  });
  it("adds nothing without offers", () => {
    const p = fallbackPrompt.build({ aName: "Kay", d: { name: "Rachel Aaron" }, intent: "a brand deal", hooks, audience: "people with acne-prone skin" });
    expect(p).not.toContain("sells");
    expect(p).not.toContain("offers");
  });
});

describe("earn-a-link: old hooks are history, facts about the user are only theirs (round three)", () => {
  const today = "2026-12-06";
  const old = { hook: "Posted #OpenForBusiness on LinkedIn in March 2020", url: "https://example.com/2020", date: "2020-03-24" };
  const fresh = { hook: "Joined a webinar on computational proteomics on November 17, 2026", url: "https://example.com/webinar", date: "2026-11-17" };
  it("labels an old hook [OLD], marks the newest and says old hooks are background only", () => {
    const p = fallbackPrompt.build({ aName: "Sam", d: { name: "David Terry" }, intent: "x", hooks: [old, fresh], today });
    expect(p).toContain("(https://example.com/2020, posted 2020-03-24) [OLD: 2020, history only]\n");
    expect(p).toContain("(https://example.com/webinar, posted 2026-11-17) [PAST: happened 2026-11-17] [NEWEST]");
    expect(p).toContain("Never make it the thing a step acts on");
    expect(p).toContain("Prefer what David Terry posted, said or did over a comment");
    expect(p).not.toContain("They are all [OLD]");
  });
  it("when every hook is old, the steps lean on the current role", () => {
    const p = fallbackPrompt.build({ aName: "Sam", d: { name: "David Terry", org: "The Brit Agency" }, intent: "x", hooks: [old], today });
    expect(p).toContain("They are all [OLD]: base the steps on David Terry's current role at The Brit Agency");
  });
  it("never adds to what the user said, and no gendered examples", () => {
    const p = fallbackPrompt.build({ aName: "Sam", aboutA: "Third-year biochemistry student", d: { name: "John A. Morris" }, intent: "x", hooks: [fresh], today });
    expect(p).toContain("Never add experience, skills, numbers or audience details they don't state");
    expect(p).toContain("Call John A. Morris by name or they/their unless the sources use he or she");
    expect(p).not.toMatch(/\b(her|his)\b/);
  });
});

describe("hooks prompt prefers the person's own posts", () => {
  it("ranks own > about > comment and asks for the kind and a year-only date", () => {
    const p = hooksPrompt.build({ name: "Celine Gouvin", pages: [] });
    expect(p).toContain(`"kind":"own|about|comment"`);
    expect(p).toContain("A comment Celine Gouvin left on someone else's post (\"comment\") only if nothing else is found");
    expect(p).toContain("YYYY-MM or YYYY");
    expect(hooksPrompt.schema.parse({ hooks: [{ hook: "h", quote: "q", url: "u", kind: "comment" }] }).hooks[0].kind).toBe("comment");
  });
});

describe("round five: steps reach the target, dated hooks carry the year", () => {
  const maggie = { name: "Maggie Rummel", headline: "Director of Brand Marketing", org: "cocokind" };
  const mh = [
    { hook: "Hiring a Senior Graphic Designer and a Graphic Designer at cocokind", url: "https://www.linkedin.com/posts/maggierummel_jobs", date: "2026-05-07" },
    { hook: "At cocokind, launched the latest community brand trip", url: "https://www.linkedin.com/posts/maggierummel_trip", date: "2025-12-19" },
    { hook: "Tagged in Connie Yuan's post analysing the cocokind x OLIPOP campaign", url: "https://www.linkedin.com/posts/connieyuann_olipop", date: "2026-02-25" },
  ];

  it("labels a source over 6 months old with its year and a job ad as such; asks every step to reach the target", () => {
    const p = fallbackPrompt.build({ aName: "Kay", d: maggie, intent: "a paid brand deal", hooks: mh, today: "2026-12-06" });
    expect(p).toContain(`[over 6 months ago: write "December 19, 2025", never "recently"]`);
    expect(p).toContain("[JOB AD]");
    expect(p).toContain("[TAGGED: someone else's post]");
    expect(p).toContain("Never write to, ask or message anyone else");
    expect(p).toContain("At least one step reaches Maggie Rummel directly");
    // The trip leads, not the newer job ad or the tag.
    expect(p).toMatch(/community brand trip \(.*\) .*\[NEWEST\]/);
    expect(p).not.toMatch(/Graphic Designer at cocokind \(.*\[NEWEST\]/);
  });

  it("planIssues: a third party, no step that reaches the target, a date with no year, 'recently' on an old post", () => {
    const steps = [
      { action: "Reply to Maggie's December 19 post on the community brand trip with one creator angle", where: "her LinkedIn post", url: mh[1].url, why: "shows you know the trip" },
      { action: "Write a short note to Connie Yuan asking which creator angle the team prioritised", where: "Connie's post", url: mh[2].url, why: "inside view" },
      { action: "Read the OLIPOP analysis recently posted and jot down three lines", where: "LinkedIn", url: mh[2].url, why: "context" },
    ];
    const out = planIssues(steps, maggie, mh, "2026-12-06");
    expect(out.some(x => x.includes("without its year"))).toBe(true);
    expect(out.some(x => x.includes("writes to Connie Yuan"))).toBe(true);
    expect(out.some(x => x.includes("names neither Maggie Rummel"))).toBe(true);
    expect(out.some(x => x.includes("calls a source from 2026-02-25 recent"))).toBe(true);
    const fine = [{ action: "Reply to Maggie's December 19, 2025 post on the community brand trip with one creator angle", where: "her post", url: mh[1].url, why: "a peer's note" }];
    expect(planIssues(fine, maggie, mh, "2026-12-06")).toEqual([]);
    const readOnly = [{ action: "Read Maggie Rummel's trip post and jot down three lines", where: "LinkedIn", url: mh[1].url, why: "prep" }];
    expect(planIssues(readOnly, maggie, mh, "2026-12-06")).toEqual(["no step reaches Maggie Rummel: one step should reply, comment or write to them"]);
  });
});

describe("earn-a-link dates carry the year (round six)", () => {
  const today = "2026-12-06";
  it("yearlessDates: day or month alone, never a verb 'may' or a dated mention", () => {
    expect(yearlessDates("Comment on the Aug 31 Webflow Conf Boston post and the July 2 thread").map(m => m.text)).toEqual(["Aug 31", "July 2"]);
    expect(yearlessDates("Reply to the Sept 16 post, from October")).toHaveLength(2);
    expect(yearlessDates("Reply to the Aug 31, 2026 post in March 2026; you may ask; Mar is short")).toEqual([]);
  });

  it("planIssues flags a date with no year whatever its age", () => {
    const hooks = [{ hook: "Spoke at Webflow Conf Boston", url: "https://x.example/webflow", date: "2026-08-31" }];
    const steps = [{ action: "Comment on Armando Ascione's Aug 31 Webflow Conf Boston post with one question", where: "LinkedIn", url: hooks[0].url, why: "shows you were paying attention" }];
    expect(planIssues(steps, { name: "Armando Ascione" }, hooks, today)).toEqual([expect.stringContaining('"Aug 31" without its year (the source is from 2026-08-31)')]);
  });

  it("datePlan adds the source's year to its month; another month is left to the lint", () => {
    const sources = [{ url: "https://x.example/a", text: "Webflow Conf Boston talk", date: "2026-08-31" },
      { url: "https://x.example/b", text: "Announced joining the podcast on September 16, 2026", date: "2026-09-20" }];
    const steps = [
      { action: "Comment on their Aug 31 Webflow Conf Boston post", where: "their Aug 31 post", url: sources[0].url, why: "peer note" },
      { action: "Reply to the Sept 16 announcement, not the July 2 one", where: "LinkedIn", url: sources[1].url, why: "timely" },
    ];
    const out = datePlan(steps, sources, today);
    expect(out[0].action).toBe("Comment on their Aug 31, 2026 Webflow Conf Boston post");
    expect(out[0].where).toBe("their Aug 31, 2026 post");
    expect(out[1].action).toBe("Reply to the Sept 16, 2026 announcement, not the July 2 one");
    expect(addPlanYears("since October", "2025-10-02")).toBe("since October 2025");
  });

  it("the prompt asks for the year and marks a reaction", () => {
    const p = fallbackPrompt.build({ aName: "Erin", d: { name: "Dina Lipton" }, intent: "a brand deal", today,
      hooks: [{ hook: "Liked LipDub AI's launch post", url: "https://x.example/l", date: "2026-10-01" }, { hook: "Posted a launch recap", url: "https://x.example/r", date: "2026-11-01" }] });
    expect(p).toContain('writes every date with its year ("Nov 25, 2026"');
    expect(p).toMatch(/Liked LipDub.*\[REACTION/);
    expect(p).toMatch(/launch recap.*\[NEWEST\]/);
  });
});
