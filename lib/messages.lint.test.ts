// The message rubric (D38): every lint rule on hand-written drafts, the hook dating, and the
// recorded demo messages passing the rules that need no inputs.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askIsQuestion, balanceParens, whyStale, bFirstPerson, bThirdPerson, doubleAsk, oneAsk, overstatedLinks, staleRecent, BLOCKING, citedUrls, fixPronouns, greetsByName, hookWhen, inventedAudience, inventedClaims, inventedDeeds, jargonIn, lintMessages, offersIn, offerTitlesIn, repairMessages, sourcedPoints, unclaim, unknownOffers, whyPronoun, type LintRule } from "./messages.lint";
import type { MessagesInput } from "./prompts/messages";
import type { Messages } from "./types";

const input = (over: Partial<MessagesInput> = {}): MessagesInput => ({
  aName: "Kay Brooks", aboutA: "Kay Brooks reviews skincare for oily skin on YouTube.", intent: "Land a paid deal with an indie skincare brand",
  kind: "direct", b: { name: "Jordan Park", headline: "Beauty creator" }, d: { name: "Maya Lee", headline: "Creator Partnerships Manager", org: "Glow Recipe" },
  sharedContext: "filmed a night routine collab", closeness: 3,
  edges: [{ relation: "collaborated", quote: "Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park", url: "https://creatorweek.example/2025/panels" }],
  hooks: [{ hook: "Launched a creator fund for long-term reviews", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }],
  styleSamples: [], style: "generic", today: "2026-12-05", ...over,
});

const good = (): Messages => ({
  toB: "Hey Jordan, since our night routine collab, your brand-creator trust panel with Maya is why I'm asking you. Could you intro me to Maya? The creator fund fits my oily-skin reviews. I wrote a blurb you can forward. If now's a bad time, no worries.",
  forwardable: "Wanted to introduce Kay Brooks, who reviews skincare for oily skin. Maya's creator fund pays for long-term reviews, which is what Kay makes. Want me to connect you two by email?",
  toD: "Hi Maya, your creator fund for long-term reviews is why I'm writing. I review oily-skin products on YouTube. Could I send you a sample review?",
  subjectLine: "Long-term reviews for the creator fund",
  talkingPoints: {
    withB: ["Our night routine collab", "The intro to Maya", "A shout-out to my YouTube viewers"],
    withD: [{ point: "The creator fund for long-term reviews", url: "https://glowrecipe.example/blog/creator-fund" }, { point: "The brand-creator trust panel", url: null }],
  },
  style: "generic",
});

const rules = (m: Messages, i = input()) => lintMessages(m, i).issues.map(x => `${x.field}:${x.rule}`);
const has = (m: Messages, rule: LintRule, i = input()) => lintMessages(m, i).issues.some(x => x.rule === rule);
const words = (n: number) => Array.from({ length: n }, (_, k) => `word${k}`).join(" ");

describe("lintMessages", () => {
  it("a message that follows the rubric passes", () => {
    expect(rules(good())).toEqual([]);
  });

  it("word limits: ask 90, forward 70, opener 60", () => {
    const m = good();
    m.toB = `Hey Jordan, your brand-creator trust panel with Maya. ${words(90)}`;
    m.forwardable = `Kay Brooks and the creator fund. ${words(70)}`;
    m.toD = `Your creator fund. ${words(60)}`;
    expect(rules(m).filter(r => r.endsWith(":length"))).toEqual(["toB:length", "forwardable:length", "toD:length"]);
  });

  it("banned phrases anywhere, including talking points and the subject", () => {
    for (const p of ["I hope this finds you well.", "Just reaching out.", "Let's touch base.", "Real synergy.", "I'm passionate about skin.",
      "Huge fan!", "Can I pick your brain?", "I'll circle back.", "We could leverage this.", "Excited to connect!", "Quick question:",
      "I'll be direct.", "We've crossed paths.", "That's partly why I'm writing.", "Thank you for considering it.", "Let me know what days work for you."]) {
      const m = good();
      m.toD = `Your creator fund. ${p}`;
      expect(has(m, "banned"), p).toBe(true);
    }
    const m = good();
    m.talkingPoints.withB[0] = "Synergy with my YouTube viewers";
    m.subjectLine = "Quick question";
    expect(rules(m)).toEqual(["subjectLine:banned", "withB:banned"]);
  });

  it("flattery adjectives in the opener", () => {
    const m = good();
    m.toD = "Hi Maya, your amazing creator fund is why I'm writing. Could I send a sample?";
    expect(rules(m)).toEqual(["toD:flattery"]);
  });

  it("the ask must name the shared thing early; a company path's shared thing is the org", () => {
    const m = good();
    m.toB = "Hey Jordan! Long time. Could you intro me to Maya? If it's not a fit, all good.";
    expect(rules(m)).toEqual(["toB:shared_ref"]);
    const company = input({ kind: "company", edges: [], org: { name: "Glow Recipe", quote: "Priya Shah joined Glow Recipe", url: "https://glowrecipe.example/team" } });
    expect(has(m, "shared_ref", company)).toBe(true);
    m.toB = "Hi Priya, you're at Glow Recipe with Maya. Would you introduce me? Happy to hear a no.";
    expect(has(m, "shared_ref", company)).toBe(false);
  });

  it("the forward names A and ties A to D's work; the opener leads with D's recent thing", () => {
    const m = good();
    m.forwardable = "Wanted to introduce someone great who makes videos. Can I send you their email?";
    m.toD = "Hi Maya, I make honest videos about oily skin on YouTube every single Sunday and I would really like to talk with your team about a paid series. Your creator fund came up too. Could I send a sample?";
    expect(rules(m)).toEqual(["forwardable:a_name", "forwardable:d_work", "toD:hook_first"]);
  });

  it("never claims B endorsed the contact in A's own messages; the forward (B's voice) may", () => {
    for (const p of ["Jordan thought we should connect.", "Jordan suggested we connect.", "Jordan told me to reach out.", "Jordan sent me your way.", "Priya pointed me to you."]) {
      const m = good();
      m.toD = `Hi Maya, your creator fund for long-term reviews. ${p}`;
      expect(has(m, "endorsement"), p).toBe(true);
    }
    const m = good();
    m.forwardable = "Wanted to introduce Kay Brooks; I thought you two should connect about the creator fund. Can I send their email?";
    expect(rules(m)).toEqual([]);
  });

  it("no placeholders survive", () => {
    for (const p of ["My card is here: [card link]", "See {{cardUrl}}", "Book via <booking link>"]) {
      const m = good();
      m.toB = `${good().toB} ${p}`;
      expect(has(m, "placeholder"), p).toBe(true);
    }
  });

  it("at most one easy-out sentence", () => {
    const m = good();
    m.toB = "Hey Jordan, your brand-creator trust panel with Maya. Could you intro me? No pressure at all if it's not a fit. And a quick no is completely fine.";
    expect(rules(m)).toEqual(["toB:double_hedge"]);
  });

  it("internal vocabulary never reaches the user", () => {
    for (const p of ["per the org evidence", "making Jordan a direct route", "on a company path", "from the orbit", "the edge between them", "B can introduce you to D"]) {
      expect(jargonIn(p), p).not.toBeNull();
    }
    for (const p of ["vitamin D serum", "Plan B", "cutting-edge formulas", "A paid review series", "Ring light setup"]) {
      expect(jargonIn(p), p).toBeNull();
    }
    const m = good();
    m.toD = "Hi Maya, your creator fund for long-term reviews, per the org evidence. Could I send a sample?";
    expect(rules(m)).toEqual(["toD:jargon"]);
  });

  it("a hook that already happened is not written as upcoming", () => {
    const i = input({ hooks: [{ hook: "Hosting The Buying Journey Series workshop on November 25, 2026", url: "https://okoko.example/events", date: "unknown" }] });
    const m = good();
    m.toD = "Hi Maya, I saw you're hosting The Buying Journey Series workshop. Could I send you a sample?";
    expect(has(m, "past_as_future", i)).toBe(true);
    m.toD = "Hi Maya, your Buying Journey Series workshop on Nov 25 stuck with me. Could I send you a sample?";
    expect(has(m, "past_as_future", i)).toBe(false);
  });

  it("talking points are sourced topics, not generic phrases or instructions", () => {
    const m = good();
    m.talkingPoints.withB = ["Mention we know each other a bit", "The intro to Maya", "Our night routine collab"];
    m.talkingPoints.withD = [{ point: "Your journey", url: null }, { point: "Propose a 15-minute call", url: null }, { point: "Tariffs on steel imports", url: null }];
    expect(rules(m)).toEqual(["withB:instruction_point", "withD:generic_point", "withD:instruction_point", "withD:untied_point", "withD:few_points"]);
  });

  it("every url or domain cited is one of the inputs' receipts", () => {
    const m = good();
    m.toD = "Hi Maya, your creator fund (glowrecipe.example/blog/creator-fund) is why I'm writing. More at kaybeauty.example/rates. Could I send a sample?";
    m.talkingPoints.withD[1] = { point: "The brand-creator trust panel", url: "https://made-up.example/x" };
    expect(rules(m)).toEqual(["withD:unknown_url", "toD:unknown_url"]);
    expect(lintMessages(m, input()).issues.find(x => x.field === "toD")?.detail).toBe("kaybeauty.example/rates");
    m.toD = "Hi Maya, your creator fund is why I'm writing; see creatorweek.example for the panel. Could I send a sample?";
    expect(has(m, "unknown_url")).toBe(true);    // still the made-up talking-point link
    m.talkingPoints.withD[1].url = null;
    expect(rules(m)).toEqual([]);
  });

  it("citedUrls finds urls and bare domains, not abbreviations", () => {
    expect(citedUrls("See https://a.example/x, or b.com. e.g. ep. 20 at 9 a.m.")).toEqual(["https://a.example/x", "b.com"]);
  });
});

describe("A's offers (D44 follow-up)", () => {
  const OFFERS = [{ title: "4-week oily-skin routine course", kind: "course" as const, price: "$49" }, { title: "routine call", kind: "coaching" as const, price: "$35" }];
  const withOffers = (over: Partial<MessagesInput> = {}) => input({ offers: OFFERS, audience: "people with acne-prone skin", ...over });
  const toD = "Hi Maya, your creator fund for long-term reviews is why I'm writing.";

  it("one real offer, in the title's words or a shorter piece, passes", () => {
    for (const p of ["I run a 4-week oily-skin routine course for people with acne-prone skin.", "I teach a routine course for acne-prone skin.", "My Routine Course is for acne-prone skin."]) {
      const m = good();
      m.toD = `${toD} ${p} Could I send a sample?`;
      expect(rules(m, withOffers()), p).toEqual([]);
    }
  });

  it("an offer A doesn't sell fails, Title Case or quoted; D's own titled things from the hooks don't", () => {
    for (const p of ["I also run the Glass Skin Masterclass.", 'My "Acne Reset Bootcamp" sold out.', "Kay's Dewy Skin Course is for oily skin."]) {
      const m = good();
      m.toD = `${toD} ${p} Could I send a sample?`;
      expect(rules(m, withOffers()), p).toEqual(["toD:offer_unknown"]);
    }
    const m = good();
    m.toD = `${toD} Your Creator Program sounds like a fit. Could I send a sample?`;
    expect(rules(m, withOffers({ hooks: [{ hook: "Opened the Glow Creator Program to long-term reviewers", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }] }))).toEqual([]);
    expect(unknownOffers("I run the Glass Skin Masterclass and a Routine Call.", OFFERS)).toEqual(["Glass Skin Masterclass"]);
  });

  it("two offers in one message fail", () => {
    const m = good();
    m.toD = `${toD} I run a routine course and a routine call for acne-prone skin. Could I send a sample?`;
    expect(rules(m, withOffers())).toEqual(["toD:offer_count"]);
    expect(offersIn("my routine course and 1:1 routine calls", OFFERS)).toEqual(["4-week oily-skin routine course"]);
  });

  it("a dollar amount must be an offer's price (or in the evidence)", () => {
    const m = good();
    m.toD = `${toD} My routine course is $49. Could I send a sample?`;
    expect(rules(m, withOffers())).toEqual([]);
    expect(has(m, "offer_price")).toBe(true);          // no offers given: no price to match
    m.toD = `${toD} My routine course is $99. Could I send a sample?`;
    expect(rules(m, withOffers())).toEqual(["toD:offer_price"]);
    m.toD = `${toD} Your $50,000 fund fits. Could I send a sample?`;
    expect(rules(m, withOffers({ hooks: [{ hook: "Launched a $50,000 creator fund for long-term reviews", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }] }))).toEqual([]);
  });

  it("the ask to a B who knows A well leaves the offer out", () => {
    const m = good();
    m.toB = `${good().toB} I also run a routine course now.`;
    expect(rules(m, withOffers())).toEqual(["toB:offer_to_b"]);
    expect(rules(m, withOffers({ closeness: 2 }))).toEqual([]);
  });

  it("ordinary messages name no offers", () => {
    expect(offerTitlesIn(`${good().toB} ${good().forwardable} ${good().toD}`)).toEqual([]);
    expect(offerTitlesIn("Could I send you a sample review? Happy to hop on a call.")).toEqual([]);
  });
});

describe("facts about people (round three)", () => {
  const b2 = (over: Partial<MessagesInput> = {}) => input({
    aName: "Lea Fontaine", aboutA: "Solo game developer in Montreal, shipped two Steam games, 8k followers on Bluesky",
    intent: "Get a guest spot on a podcast about indie game development",
    b: { name: "Glen Schofield", headline: "creator of Dead Space" }, d: { name: "Ale \"Gengis\" Penno", headline: "podcast host at The Party Is Full", org: "The Party Is Full" },
    sharedContext: null, edges: [{ relation: "guest_of", quote: "Ale with Glen Schofield, creator of Dead Space.", url: "https://thepartyisfull.com" }],
    hooks: [{ hook: "Featured Glen Schofield, creator of Dead Space, in a conversation on The Party Is Full.", url: "https://thepartyisfull.com", date: "2026-07-18" }],
    ...over,
  });
  it("a descriptor added to A's follower count fails; the count as stated passes", () => {
    const i = b2();
    const m = good();
    m.forwardable = "Lea Fontaine is a solo developer in Montreal with about 8k followers on Bluesky, mostly indie developers and game fans. Worth a chat about The Party Is Full?";
    const issue = lintMessages(m, i).issues.find(x => x.rule === "invented_fact");
    expect(issue?.field).toBe("forwardable");
    expect(issue?.detail).toContain("fans");
    expect(inventedAudience("Lea has 8k followers on Bluesky.", i.aboutA, i.aboutA)).toEqual([]);
    expect(inventedAudience("Lea has 8k engaged followers.", i.aboutA, i.aboutA)).toEqual(["8k engaged followers (engaged)"]);
    expect(inventedAudience("Lea has 20k followers.", i.aboutA, i.aboutA)).toEqual(["20k followers"]);
    expect(inventedAudience("Kay has 40,000 subscribers", "40k on YouTube, 40k subscribers", "")).toEqual([]);
  });
  it("a gendered pronoun fails unless the inputs use it; in the forward only A's inputs count", () => {
    const m = good();
    m.forwardable = "Sam Idowu is a third-year biochemistry student. She is looking for a mentor for her thesis. Worth a chat?";
    const sam = input({ aName: "Sam Idowu", aboutA: "Third-year biochemistry student at UofT, did one summer in a wet lab",
      hooks: [{ hook: "She ran a workshop on proteomics", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-11-01" }] });
    expect(lintMessages(m, sam).issues.filter(x => x.rule === "pronoun").map(x => x.field)).toEqual(["forwardable"]);
    const he = good();
    he.toB = `${good().toB} I'd love to be a guest on his show.`;
    expect(has(he, "pronoun")).toBe(true);
    // Maya's hook says "her": the ask may use it.
    const hers = input({ hooks: [{ hook: "Launched her creator fund for long-term reviews", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }] });
    const ok = good();
    ok.toB = ok.toB!.replace("Could you intro me to Maya?", "Could you intro me to her?");
    expect(lintMessages(ok, hers).issues.filter(x => x.rule === "pronoun")).toEqual([]);
  });
  it("a company path at a big institution doesn't open on it", () => {
    const i = input({ kind: "company", aName: "Sam Idowu", b: { name: "Ivy Lao", headline: "Undergraduate Student" },
      d: { name: "Hannes Röst", headline: "Principal Investigator", org: "University of Toronto" }, edges: [],
      org: { name: "University of Toronto", quote: "Ivy Lao, Undergraduate Student", url: "https://morris-lab.org/team" } });
    const m = good();
    m.toB = "Hi Ivy, I know you're at University of Toronto, in the same university as Hannes Röst. Would you introduce us? Happy to hear a no.";
    expect(has(m, "big_org_lead", i)).toBe(true);
    expect(has(m, "shared_ref", i)).toBe(false);
    m.toB = "Hi Ivy, I'm hoping to meet Hannes Röst about his proteomics webinar. Since you're both at University of Toronto, would you introduce us? Happy to hear a no.";
    expect(has(m, "big_org_lead", i)).toBe(false);
  });
  it("a length issue says how many words to cut", () => {
    const m = good();
    m.toD = words(69);
    expect(lintMessages(m, input()).issues.find(x => x.rule === "length")?.detail).toBe("69 words, limit 60: cut at least 9 words");
  });
});

describe("round four: no invented claims, courtesy, real asks", () => {
  // Live round four, b2 and c2: the inputs, roughly.
  const nina = (over: Partial<MessagesInput> = {}) => input({
    aName: "Lea Fontaine", aboutA: "Solo game developer in Montreal, shipped two Steam games, 8k followers on Bluesky",
    intent: "Get a guest spot on a podcast about indie game development", sharedContext: null, closeness: 2,
    b: { name: "Nina Freeman", headline: "creator of Cibele" }, d: { name: "Anthony L. Wolf", headline: "host of The Indie Diarist" },
    edges: [{ relation: "hosted", quote: "For this very special occasion, we meet Nina Freeman, creator of Cibele", url: "https://indiediarist.example/nina" }],
    hooks: [{ hook: "Released the Diary episode with Davide Pinto about Codename Medusa", url: "https://zeno.example/davide", date: "2026-11-16" }],
    ...over,
  });

  it("first-person consumption and A–B history claims fail as invented_fact (BLOCKING); what D did passes", () => {
    const i = nina();
    for (const x of ["I watched Anthony L. Wolf's Indie Diarist interview with you about Cibele.", "Nina, I keep thinking about your episode with Anthony!",
      "I've been following The Indie Diarist for a while.", "I loved your episode with Anthony.", "I caught your talk on Cibele.",
      "Lea also read Anthony's interview.", "Given our recent conversations, could you intro me?", "Lea and Nina's existing connection",
      "Hi Nina, your episode with Anthony stuck with me."]) {
      expect(inventedClaims(x, i), x).toHaveLength(1);
    }
    for (const x of ["You released the Diary episode with Davide Pinto.", "Your episode with Anthony is why I'm asking you.", "You wrote that solo dev is lonely.",
      "I'd love an intro to Anthony.", "I read games for a living? No."]) {
      expect(inventedClaims(x, i).filter(y => !y.startsWith("I read")), x).toEqual([]);
    }
    const m = good();
    m.toB = "Hi Nina, I watched Anthony L. Wolf's Indie Diarist interview with you. Could you intro me? Happy to hear a no.";
    m.talkingPoints.withB = ["Lea and Nina's existing connection and recent conversations", "The intro to Anthony", "Cibele"];
    const bad = lintMessages(m, i).issues.filter(x => x.rule === "invented_fact").map(x => x.field);
    expect(bad).toEqual(["toB", "withB"]);
    expect(BLOCKING).toEqual(["pronoun", "invented_fact", "b_knows_d"]);
    // A's own voice note saying so makes it true.
    expect(inventedClaims("I watched your interview with Anthony.", nina({ sharedContext: "I watched Nina's GDC talk and we met after" }))).toEqual([]);
    expect(inventedClaims("As we discussed, could you intro me?", nina({ sharedContext: "we talked at GDC" }))).toEqual([]);
  });

  it("unclaim keeps a clause and drops a claim with no claim-free reading", () => {
    const i = nina();
    expect(unclaim("Hi Anthony, I saw you were named a keynote speaker for GDC 2027.", i)).toBe("Hi Anthony, you were named a keynote speaker for GDC 2027.");
    expect(unclaim("I saw that Anthony L. Wolf was named a keynote speaker.", i)).toBe("Anthony L. Wolf was named a keynote speaker.");
    expect(unclaim("I watched Anthony L. Wolf's Indie Diarist interview with you.", i)).toBeNull();
    expect(unclaim("Would you intro me?", i)).toBe("Would you intro me?");
    expect(unclaim("Hi Nina, your episode with Anthony really stuck with me.", i)).toBe("Hi Nina, your episode with Anthony.");
  });

  it("the opener's ask is a question; 'if it fits' is banned", () => {
    expect(askIsQuestion("Hi Ale, you hosted Glen. Would you be open to having me on?\n\nThanks,\nLea")).toBe(true);
    expect(askIsQuestion("Hi Ale, I can send an outline; would that help? I'm Lea.")).toBe(true);
    expect(askIsQuestion("Hi Alistair, your new site launched. I'd love to be considered for a scoping call, if it fits.")).toBe(false);
    const m = good();
    m.toD = "Hi Maya, your creator fund for long-term reviews is why I'm writing. I'd love to be considered for a paid series, if it fits.";
    expect(rules(m)).toEqual(["toD:banned", "toD:ask_question"]);
  });

  it("toB and toD greet the person by name; at most one exclamation mark", () => {
    expect(greetsByName("Hi Dr. Hoffman, you were a panelist", "Dr. Michael Hoffman")).toBe(true);
    expect(greetsByName("Ale, you hosted Glen", "Ale \"Gengis\" Penno")).toBe(true);
    expect(greetsByName("I'm working toward my first paid deal!", "Arina Hemati")).toBe(false);
    const m = good();
    m.toB = "I'm working toward my first paid deal! Your brand-creator trust panel with Maya is why I'm asking. Could you intro me to Maya? Fun!";
    expect(rules(m)).toEqual(["toB:greeting", "toB:exclaim"]);
  });

  it("an old hook's month carries its year", () => {
    const i = input({ hooks: [{ hook: "Panelist on Open Questions in AI for Genomics at the Data Sciences Institute workshop", url: "https://dsi.example/ws", date: "2025-08-18" }] });
    const m = good();
    m.toD = "Hi Maya, you were a panelist at the Data Sciences Institute workshop in August. Could I send a sample?";
    expect(has(m, "hook_year", i)).toBe(true);
    m.toD = "Hi Maya, you were a panelist at the Data Sciences Institute workshop in August 2025. Could I send a sample?";
    expect(has(m, "hook_year", i)).toBe(false);
    expect(repairMessages({ ...m, toD: "Hi Maya, you were a panelist at the Data Sciences Institute workshop on August 18. Could I send a sample?" }, i).toD)
      .toBe("Hi Maya, you were a panelist at the Data Sciences Institute workshop on August 18, 2025. Could I send a sample?");
    // A recent hook needs no year.
    const recent = input({ hooks: [{ hook: "Panelist at the Data Sciences Institute workshop", url: "https://dsi.example/ws", date: "2026-08-18" }] });
    expect(has({ ...m, toD: "Hi Maya, your Data Sciences Institute workshop panel in August. Could I send a sample?" }, "hook_year", recent)).toBe(false);
  });

  it("withD points keep a source: a hook's url, the evidence or the voice note (no url); else dropped, never padded", () => {
    const i = input({ sharedContext: "we filmed a night routine collab in Lisbon" });
    const out = sourcedPoints([
      { point: "The creator fund", url: "https://glowrecipe.example/blog/creator-fund" },
      { point: "The brand-creator trust panel", url: null },
      { point: "The Lisbon night routine collab", url: null },
      { point: "How Glow Recipe works with a 12-person startup", url: null },
    ], i);
    expect(out).toEqual([
      { point: "The creator fund", url: "https://glowrecipe.example/blog/creator-fund" },
      { point: "The brand-creator trust panel", url: null },
      { point: "The Lisbon night routine collab", url: null },
    ]);
    expect(sourcedPoints([{ point: "Long-term reviews and the creator fund", url: null }], i)).toEqual([{ point: "Long-term reviews and the creator fund", url: "https://glowrecipe.example/blog/creator-fund" }]);
    const m = good();
    m.talkingPoints.withD = [{ point: "The creator fund", url: "https://glowrecipe.example/blog/creator-fund" }, { point: "How Glow Recipe works with a startup", url: null }];
    expect(rules(m)).toEqual(["withD:few_points"]);
    expect(has(m, "few_points", input({ edges: [] }))).toBe(false);     // one source given: one point is enough
  });

  it("repairMessages: invented claims dropped or reworded, pronouns become names, greeting and one '!', no '?.'", () => {
    const i = nina();
    const m: Messages = {
      toB: "I watched Anthony L. Wolf's Indie Diarist interview with you about Cibele, Last Call and how do you Do It?. Would you be open to introducing me to Anthony, since he books guests? Totally your call!!",
      forwardable: "Lea Fontaine is a solo developer in Montreal. She has shipped two Steam games! Lea also read your Davide Pinto episode. Happy to connect you two by email!",
      toD: "you released the Diary episode with Davide Pinto! I'm Lea. Would you be open to having me on?.",
      subjectLine: "Guest idea!!",
      talkingPoints: { withB: ["Lea and Nina's recent conversations", "The intro to Anthony"], withD: [{ point: "The Davide Pinto episode", url: "https://zeno.example/davide" }] },
      style: "generic",
    };
    const r = repairMessages(m, i, "Hey");
    expect(r.toB).toBe("Hey Nina,\n\nWould you be open to introducing me to Anthony, since Anthony books guests? Totally your call!");
    expect(r.forwardable).toBe("Lea Fontaine is a solo developer in Montreal. Lea has shipped two Steam games! Happy to connect you two by email.");
    expect(r.toD).toBe("Hey Anthony,\n\nyou released the Diary episode with Davide Pinto! I'm Lea. Would you be open to having me on?");
    expect(r.subjectLine).toBe("Guest idea!");
    expect(r.talkingPoints.withB).toEqual(["The intro to Anthony"]);
    expect(lintMessages(r, i).issues.filter(x => BLOCKING.includes(x.rule))).toEqual([]);
    // Inputs that use the pronoun keep it.
    const her = nina({ aboutA: "Lea Fontaine is a solo game developer; she has shipped two Steam games" });
    expect(repairMessages(m, her).forwardable).toContain("She has shipped");
  });

  it("fixPronouns: possessive or object 'her', 'he's', and no one to refer to drops the sentence", () => {
    expect(fixPronouns("Maya Lee runs a fund. I'd love to meet her and see her fund.", ["she/her"], ["Kay Brooks", "Maya Lee"]))
      .toBe("Maya Lee runs a fund. I'd love to meet Maya and see Maya's fund.");
    expect(fixPronouns("Marcus Chen runs a startup. He's looking for an agency, and he's been burned before.", ["he/him"], ["Marcus Chen"]))
      .toBe("Marcus Chen runs a startup. Marcus is looking for an agency, and Marcus has been burned before.");
    expect(fixPronouns("He runs a startup. Worth a chat?", ["he/him"], ["Marcus Chen"])).toBe("Worth a chat?");
    expect(fixPronouns("He runs a startup.", ["he/him"], ["Marcus Chen"], "Marcus")).toBe("Marcus runs a startup.");
  });

  it("why text: a pronoun nothing given uses is named for step 6's regeneration", () => {
    const p = { nodes: [{ role: null }, { role: "Graduate Teaching Assistant" }, { role: "Assistant Professor" }],
      edges: [{ quote: "Aleksandrina Goeva joined the Donnelly Centre" }], orgEvidence: null, sharedContext: null };
    expect(whyPronoun("You know Jennifer, and both she and Aleksandrina Goeva work at the Donnelly Centre.", p)).toContain('"she"');
    expect(whyPronoun("You know Jennifer, and both Jennifer and Aleksandrina Goeva work at the Donnelly Centre.", p)).toBeNull();
    expect(whyPronoun("Maya hosted her on the show.", { ...p, edges: [{ quote: "Maya welcomed her to the show" }] })).toBeNull();
  });
});

describe("round five: one ask, no upgraded links, dated recency, real openers", () => {
  // Live round five, c2 (Kathy → Maggie, Kathy → Sherlyn) and d2 (Alec → Jüri), roughly.
  const maggie = (over: Partial<MessagesInput> = {}) => input({
    kind: "company", b: { name: "Kathy Yale", headline: "Senior Manager, content + social at Cocokind" },
    d: { name: "Maggie Rummel", headline: "Director of Brand Marketing", org: "cocokind" }, sharedContext: null, closeness: 2, edges: [],
    org: { name: "Cocokind", quote: "Kathy Yale, Senior Manager of content + social at Cocokind", url: "https://theorg.example/cocokind" },
    hooks: [
      { hook: "Hiring two in-house designers at cocokind in the Bay Area: a Senior Graphic Designer and a Graphic Designer.", url: "https://li.example/maggie-hiring", date: "2026-05-07" },
      { hook: "At cocokind, launched the latest community brand trip and beat the last FREE PR drop by nearly 300%.", url: "https://li.example/maggie-trip", date: "2025-12-19" },
    ],
    today: "2026-12-06", ...over,
  });
  const olipop = { hook: "Tagged in Connie Yuan's LinkedIn post analyzing the cocokind x OLIPOP collaboration campaign", url: "https://li.example/olipop", date: "2026-02-25" };

  it("double_ask: a second request after the ask fails, and the repair keeps the first", () => {
    const c2 = "Hi Maggie, your community brand trip beat the last PR drop by nearly 300%. I'm Kay, a Toronto beauty creator. Could I send you a short two-line pitch for a Cocokind video, and would you share your creator brief in return?";
    const d2 = "Hi Jüri, you co-led the prostate genome study. I'm a third-year student. May I send you a half-page note on the thesis questions I'm considering, and would you suggest one paper to read first?";
    expect(doubleAsk(c2)).toMatch(/and would you share/);
    expect(doubleAsk(d2)).toMatch(/and would you suggest/);
    expect(oneAsk(c2)).toBe("Hi Maggie, your community brand trip beat the last PR drop by nearly 300%. I'm Kay, a Toronto beauty creator. Could I send you a short two-line pitch for a Cocokind video?");
    expect(oneAsk(d2)).toMatch(/May I send you a half-page note on the thesis questions I'm considering\?$/);
    expect(oneAsk("Hi Maggie, your trip beat the PR drop. May I send you a two-line pitch for a paid video with Cocokind, and would that be useful to look at?"))
      .toBe("Hi Maggie, your trip beat the PR drop. May I send you a two-line pitch for a paid video with Cocokind?");
    expect(oneAsk("Hi Maya, your fund launched. Could I send a sample review in return?")).toBe("Hi Maya, your fund launched. Could I send a sample review?");
    expect(oneAsk("Hi Maya, your fund launched.\nDo you work with small creators? Could I send a sample review?\n\nThanks,\nKay"))
      .toBe("Hi Maya, your fund launched.\nCould I send a sample review?\n\nThanks,\nKay");
    for (const ok of [good().toD, "Hi Maya, your fund launched. Would you be open to a paid collaboration with a creator like me?", "Hi Maya, your fund launched. Could I send you what I'm working on?"]) {
      expect(doubleAsk(ok), ok).toBeNull();
    }
    expect(has({ ...good(), toD: c2 }, "double_ask", maggie())).toBe(true);
    expect(repairMessages({ ...good(), toD: c2 }, maggie()).toD).not.toMatch(/creator brief/);
  });

  it("overstated_link: a tag is not a collaboration, a tap is not a working relationship", () => {
    const i = maggie({ d: { name: "Sherlyn Gregory", headline: "Influencer Marketing Director", org: "Cocokind" }, hooks: [olipop] });
    const fw = "Kay Brooks is a beauty creator in Toronto. Since you lead influencer marketing at Cocokind, including the OLIPOP collaboration, I thought Kay's work might be relevant. Shall I pass along Kay's details?";
    expect(overstatedLinks(fw, "forwardable", i)).toHaveLength(1);
    expect(repairMessages({ ...good(), forwardable: fw }, i).forwardable)
      .toBe("Kay Brooks is a beauty creator in Toronto. Since you lead influencer marketing at Cocokind, I thought Kay's work might be relevant. Shall I pass along Kay's details?");
    // A–B from a tap with no note (d2); a point that makes the claim is dropped.
    const d2 = input({ aName: "Sam Lee", b: { name: "Alec Bahcheli", headline: "PhD student" }, d: { name: "Jüri Reimand", org: "OICR" }, sharedContext: null, closeness: 3, edges: [], kind: "company", org: { name: "OICR", quote: "Alec Bahcheli, OICR", url: "https://oicr.example" } });
    expect(overstatedLinks("Alec and Sam's existing working relationship", "withB", d2)).toHaveLength(1);
    expect(repairMessages({ ...good(), talkingPoints: { withB: ["Alec and Sam's existing working relationship", "The intro to Jüri"], withD: [] } }, d2).talkingPoints.withB).toEqual(["The intro to Jüri"]);
    // B–D: hosted is hosted, not a collaboration; a collaborated edge may say so.
    const hosted = input({ edges: [{ relation: "hosted", quote: "Jordan Park hosted Maya Lee on the show", url: "https://show.example/maya", says: "Jordan Park hosted Maya Lee" }] });
    expect(overstatedLinks("Hi Jordan, your collaboration with Maya is why I'm asking.", "toB", hosted)).toHaveLength(1);
    expect(overstatedLinks("Hi Jordan, your collaboration with Maya is why I'm asking.", "toB", input())).toEqual([]);
    // The ask is not a claim; A's note can state the A–B work.
    expect(overstatedLinks("Would you be open to a paid collaboration?", "toD", i)).toEqual([]);
    expect(overstatedLinks("Since we worked together on the night routine collab, could you intro me?", "toB", input())).toEqual([]);
    expect(overstatedLinks("Since we worked together at the studio, I thought of you.", "toB", input({ sharedContext: null }))).toHaveLength(1);
    expect(has({ ...good(), forwardable: fw }, "overstated_link", i)).toBe(true);
  });

  it("stale_recent: 'recently' only for a hook within 90 days; the repair drops the word", () => {
    const i = maggie({ d: { name: "Sherlyn Gregory", org: "Cocokind" }, hooks: [olipop] });
    const toD = "Hi Sherlyn, your cocokind x OLIPOP campaign was recently analysed in a LinkedIn post that tagged you. Could I send a sample?";
    expect(staleRecent(toD, i, "2026-12-06")).toHaveLength(1);
    expect(repairMessages({ ...good(), toD }, i).toD).toContain("your cocokind x OLIPOP campaign was analysed in a LinkedIn post");
    expect(staleRecent(toD, maggie({ hooks: [{ ...olipop, date: "2026-11-20" }] }), "2026-12-06")).toEqual([]);
  });

  it("hook_year from 6 months: a Dec 2025 post is 'December 19, 2025'", () => {
    const toD = "Hi Maggie, your December 19 post on the community brand trip beat the last PR drop. Could I send a two-line pitch?";
    expect(has({ ...good(), toD }, "hook_year", maggie())).toBe(true);
    expect(repairMessages({ ...good(), toD }, maggie()).toD).toContain("your December 19, 2025 post");
  });

  it("hook_kind: a job ad is not the opener, unless the goal is a job", () => {
    const toD = "Hi Maggie, you posted that Cocokind is hiring a Senior Graphic Designer in the Bay Area. I'm Kay, a beauty creator. Could I send a two-line pitch?";
    expect(has({ ...good(), toD }, "hook_kind", maggie())).toBe(true);
    expect(has({ ...good(), toD }, "hook_kind", maggie({ intent: "Get a design job at an indie skincare brand" }))).toBe(false);
    // The trip, not the job ad, is the recent thing hook_first wants.
    expect(has({ ...good(), toD: "Hi Maggie, your community brand trip beat the last PR drop by nearly 300%. Could I send a pitch?" }, "hook_first", maggie())).toBe(false);
  });

  it("sign_off: a bare 'Thanks,' gets A's first name, inline or on its own line", () => {
    const toB = "Hi Jordan, your brand-creator trust panel with Maya is why I'm asking. Could you intro me to Maya? If now's a bad time, no worries. Thanks,";
    expect(has({ ...good(), toB }, "sign_off")).toBe(true);
    expect(repairMessages({ ...good(), toB }, input()).toB).toBe(`${toB.replace(/ Thanks,$/, "")}\n\nThanks,\nKay`);
    const signed = "Hi Maya, your creator fund is why I'm writing. Could I send a sample?\n\nThanks,\nKay";
    expect(has({ ...good(), toD: signed }, "sign_off")).toBe(false);
    expect(repairMessages({ ...good(), toD: "Hi Maya, your creator fund is why I'm writing. Could I send a sample?\n\nBest,\nP.S. I review oily skin." }, input()).toD)
      .toBe("Hi Maya, your creator fund is why I'm writing. Could I send a sample?\n\nBest,\nKay\nP.S. I review oily skin.");
    expect(has(good(), "sign_off")).toBe(false);
  });

  it("b_third_person: B's own forward says 'me', not B's name", () => {
    const i = input({ b: { name: "Glen Schofield", headline: "creator of Dead Space" }, d: { name: "Ale Penno", headline: "podcast host" } });
    const fw = "Kay Brooks reviews skincare on YouTube. Since your podcast has featured creators like Glen, Kay could bring a reviewer's view. Happy to connect you two by email.";
    expect(bThirdPerson(fw, i)).toHaveLength(1);
    expect(bFirstPerson(fw, i)).toBe("Kay Brooks reviews skincare on YouTube. Since your podcast has featured creators like me, Kay could bring a reviewer's view. Happy to connect you two by email.");
    expect(bFirstPerson("Glen's studio knows Kay. Kay reviews skincare.", i)).toBe("my studio knows Kay. Kay reviews skincare.");
    expect(bThirdPerson("Kay Brooks reviews skincare. Want an intro?\n— Glen", i)).toEqual([]);
    expect(rules({ ...good(), forwardable: fw }, i)).toContain("forwardable:b_third_person");
  });

  it("parens: an unclosed bracket fails and the repair drops the fragment", () => {
    expect(has({ ...good(), toD: "Hi Maya, your creator fund (launched in January is why I'm writing. Could I send a sample?" }, "parens")).toBe(true);
    expect(balanceParens("Your creator fund (launched in January is why I'm writing. Could I send a sample?")).toBe("Your creator fund. Could I send a sample?");
    expect(balanceParens("Your fund (in January) is why) I'm writing.")).toBe("Your fund (in January) is why I'm writing.");
    expect(balanceParens("Farid Yaghini: was hosted by Michelle (themindspapodcast.buzzs…, near Michelle")).toBe("Farid Yaghini: was hosted by Michelle");
  });
});

describe("hook dates", () => {
  it("labels a hook more than 18 months back old: a text date, a text year, or its page date", () => {
    const today = "2026-12-05";
    expect(hookWhen({ hook: "Posted #OpenForBusiness in March 2020", date: "2020-03-24" }, today)).toEqual({ date: "2020", when: "old" });
    expect(hookWhen({ hook: "Joined TULA's team in 2021", date: "unknown" }, today)).toEqual({ date: "2021", when: "old" });
    expect(hookWhen({ hook: "Spoke on May 3, 2025", date: "unknown" }, today)).toEqual({ date: "2025-05-03", when: "old" });
    expect(hookWhen({ hook: "Spoke on July 3, 2025", date: "unknown" }, today).when).toBe("past");
    expect(hookWhen({ hook: "Launched a fund", date: "2024-11-01" }, today)).toEqual({ date: "2024-11-01", when: "old" });
    expect(hookWhen({ hook: "Co-authored a 2026 study", date: "2026-10-30" }, today).when).toBe("past");
  });

  it("labels hooks past, upcoming or unknown; a date in the text wins over the page date", () => {
    const today = "2026-12-05";
    expect(hookWhen({ hook: "Workshop on November 25, 2026", date: "unknown" }, today)).toEqual({ date: "2026-11-25", when: "past" });
    expect(hookWhen({ hook: "Keynote on January 14, 2027", date: "2026-11-01" }, today)).toEqual({ date: "2027-01-14", when: "upcoming" });
    expect(hookWhen({ hook: "Launched a fund", date: "2026-01-20" }, today).when).toBe("past");
    expect(hookWhen({ hook: "Launched a fund", date: "unknown" }, today)).toEqual({ date: null, when: "unknown" });
  });
});

describe("the recorded demo messages", () => {
  it("pass every rule that needs no inputs", () => {
    const events = readFileSync("eval/fixtures/demo-phase2.jsonl", "utf8").trim().split("\n").map(l => JSON.parse(l));
    const ready = events.filter(e => e.type === "messages.ready");
    expect(ready.length).toBeGreaterThan(0);
    const inputFree: LintRule[] = ["length", "banned", "flattery", "endorsement", "placeholder", "double_hedge", "jargon", "generic_point", "instruction_point", "offer_unknown", "offer_price", "offer_count"];
    for (const e of ready) {
      const bad = lintMessages(e.messages, input({ hooks: [], edges: [], b: undefined, kind: "known" })).issues.filter(x => inputFree.includes(x.rule));
      expect(bad, e.pathId).toEqual([]);
    }
  });
});

describe("no name for A (D48)", () => {
  it("an empty aName names no one: no a_name issue, and another person's \"saw\" isn't A's claim", () => {
    const i = input({ aName: "" });
    expect(inventedClaims("Maya saw a 3x lift from creator codes.", i)).toEqual([]);
    expect(inventedClaims("I watched your interview.", i)).toHaveLength(1);
    expect(unclaim("Maya saw a 3x lift.", i)).toBe("Maya saw a 3x lift.");
    const m = { toB: "Hi Jordan,\n\nWould you intro me to Maya?", forwardable: "A skincare creator who reviews serums for oily skin.", toD: "Hi Maya,\n\nQuick question?", talkingPoints: { withB: [], withD: [] }, style: "generic" as const };
    expect(lintMessages(m, i).issues.filter(x => x.rule === "a_name")).toEqual([]);
  });
});

describe("round six: stale targets, B's org, closeness, brand voice, reactions", () => {
  const stale = { kind: "left_org", reason: "Held Brand Manager role at Province Apothecary until November 2025, past role." };
  const company = (over: Partial<MessagesInput> = {}) => input({
    aName: "Erin Tremont", aboutA: "Erin Tremont is a Toronto beauty creator. She also runs a podcast.", aOwn: "Beauty creator, 40k on YouTube, Toronto\nGet my first paid brand deal with an indie skincare brand",
    intent: "Land her first paid brand deal with an indie skincare brand", kind: "company", edges: [], sharedContext: null,
    b: { name: "Arina Hemati", headline: "Creative Director", org: "Province Apothecary" },
    d: { name: "Dina Lipton", headline: "Brand Manager", org: "Province Apothecary", stale },
    org: { name: "Province Apothecary", quote: "Arina Hemati - Creative Director at Province Apothecary", url: "https://ca.linkedin.com/in/arina-hemati" },
    hooks: [{ hook: "Held the Brand Manager role at Province Apothecary until November 2025, per LinkedIn.", url: "https://linkedin.com/in/dina-lipton", date: "2025-11" },
      { hook: "Liked LipDub AI's LinkedIn post announcing its lip-sync launch.", url: "https://linkedin.com/in/dina-lipton", date: "2023-07-25" }],
    ...over,
  });
  // The live set from round six, run A (path to Dina).
  const live = (): Messages => ({
    toB: "Hi Arina, I know you well, so I'll keep this short. You're at Province Apothecary with Dina Lipton. Are you comfortable making an intro to Dina? Dina held the Brand Manager role there.\n\nThanks,\nErin",
    forwardable: "Dina held the Brand Manager role at Province Apothecary. Erin Tremont is a Toronto beauty creator, and she's looking for her first paid deal with an indie skincare brand like ours. Worth a quick chat with Erin about it?",
    toD: "Hi Dina, you were Brand Manager at Province Apothecary until November 2025. I'm Erin, a Toronto beauty creator. What would you need to see to consider a creator brief?\n\nThanks,\nErin",
    talkingPoints: { withB: ["Arina and Dina both at Province Apothecary", "Intro to Dina for a first paid skincare deal"],
      withD: [{ point: "Brand Manager role at Province Apothecary until November 2025", url: "https://linkedin.com/in/dina-lipton" },
        { point: "Liking LipDub AI's lip-sync launch post in July 2023", url: "https://linkedin.com/in/dina-lipton" }] },
    style: "generic",
  });
  const rules = (m: Messages, i: MessagesInput) => lintMessages(m, i).issues.map(x => `${x.field} ${x.rule}`);

  it("lints every round-six failure on the live set", () => {
    const r = rules(live(), company());
    for (const want of ["toB stale_present", "withB stale_present", "toB closeness", "forwardable pronoun", "forwardable voice", "withD hook_kind"]) expect(r).toContain(want);
    expect(r).not.toContain("toD stale_present");          // "you were … until November 2025" is past
  });

  it("repairs them: past tense, no closeness, a name for the pronoun, the org for 'ours', no reaction point", () => {
    const i = company();
    const out = repairMessages(live(), i);
    expect(out.toB).toBe("Hi Arina,\n\nYou're at Province Apothecary, where Dina Lipton used to work. Are you comfortable making an intro to Dina? Dina held the Brand Manager role there.\n\nThanks,\nErin");
    expect(out.forwardable).toContain("Erin is looking for their first paid deal with an indie skincare brand like Province Apothecary.");
    expect(out.talkingPoints.withB).toEqual(["Intro to Dina for a first paid skincare deal"]);
    expect(out.talkingPoints.withD.map(p => p.point)).toEqual(["Brand Manager role at Province Apothecary until November 2025"]);
    const left = rules(out, i).filter(x => /stale_present|closeness|pronoun|voice|hook_kind|b_org/.test(x));
    expect(left).toEqual([]);
  });

  it("a stale target that only stopped a segment may still be at the org; no stale flag, no rule", () => {
    const m = live();
    expect(rules(m, company({ d: { ...company().d, stale: { kind: "stopped_segment", reason: "x" } } }))).not.toContain("toB stale_present");
    expect(rules(m, company({ d: { ...company().d, stale: undefined } }))).not.toContain("toB stale_present");
  });

  it("the forward and the opener: 'you' is D there, so 'you lead creative at X' is present tense", () => {
    const m = { ...live(), forwardable: "Dina, you lead brand at Province Apothecary, and Erin Tremont makes skincare videos. Worth a quick chat with Erin about it?" };
    expect(rules(m, company())).toContain("forwardable stale_present");
    // No past-tense reading of "you lead brand at": the sentence goes.
    expect(repairMessages(m, company()).forwardable).toBe("Worth a quick chat with Erin about it?");
  });

  it("b_org: B is never put at an org B's own profile doesn't name", () => {
    const i = company({ b: { name: "Arina Hemati", headline: "Founder, Barclay Media", org: "Barclay Media" }, d: { ...company().d, stale: undefined } });
    const m = { ...live(), toB: "Hi Arina, since you're at Province Apothecary, would you introduce me to Dina? She runs brand there.\n\nThanks,\nErin" };
    expect(rules(m, i)).toContain("toB b_org");
    expect(repairMessages(m, i).toB).toMatch(/^Hi Arina, would you introduce me to Dina\?/);
    const ok = { ...m, toB: "Hi Arina, since you're at Barclay Media, would you introduce me to Dina?\n\nThanks,\nErin" };
    expect(rules(ok, i)).not.toContain("toB b_org");
  });

  it("closeness and 'ours': lint and repair", () => {
    const i = company({ d: { ...company().d, stale: undefined } });
    const m = { ...live(), toB: "Hi Arina, since we're close, could you intro me to Dina? A brand like ours needs creators.\n\nThanks,\nErin" };
    expect(rules(m, i)).toEqual(expect.arrayContaining(["toB closeness", "toB voice"]));
    const t = repairMessages(m, i).toB!;
    expect(t).not.toMatch(/close|ours/);
    expect(t).toContain("A brand like Province Apothecary needs creators.");
    // A who works at D's org may say "ours" to B.
    expect(rules(m, company({ aOwn: "Designer at Province Apothecary", d: { ...company().d, stale: undefined } }))).not.toContain("toB voice");
  });

  it("an opener that leads with a reaction is hook_kind", () => {
    const m = { ...live(), toD: "Hi Dina, you liked LipDub AI's launch post. Would you share a creator brief?\n\nThanks,\nErin" };
    expect(rules(m, company())).toContain("toD hook_kind");
  });

  it("without aOwn the model's about is still a source (old inputs keep their behaviour); with it, it isn't", () => {
    const m = live();
    expect(rules(m, company({ aOwn: undefined }))).not.toContain("forwardable pronoun");
    expect(rules(m, company())).toContain("forwardable pronoun");
  });

  it("'her first' before a noun is possessive; 'introduce her first.' is the object", () => {
    expect(fixPronouns("Erin Tremont films. Erin is looking for her first paid deal.", ["she/her"], ["Erin Tremont"])).toBe("Erin Tremont films. Erin is looking for Erin's first paid deal.");
    expect(fixPronouns("Maya Lee is here. Introduce her first.", ["she/her"], ["Maya Lee"])).toBe("Maya Lee is here. Introduce Maya first.");
  });

  it("the subject line is repaired for pronouns too", () => {
    const out = repairMessages({ ...live(), subjectLine: "Erin and her skincare videos" }, company());
    expect(out.subjectLine).toBe("Erin and Erin's skincare videos");
  });

  it("whyStale: a stale D told in the present", () => {
    const p = { nodes: [{ name: "You", org: null }, { name: "Arina Hemati", org: "Province Apothecary" }, { name: "Dina Lipton", org: "Province Apothecary" }], stale };
    expect(whyStale("You know Arina Hemati. Dina Lipton, Brand Manager, also works at Province Apothecary, so both work at the same company.", p)).toMatch(/also works at Province Apothecary/);
    expect(whyStale("You know Arina Hemati, who works at Province Apothecary, where Dina Lipton was Brand Manager until November 2025.", p)).toBeNull();
    expect(whyStale("Dina Lipton also works at Province Apothecary.", { ...p, stale: undefined })).toBeNull();
  });
});

// D50 live: C's note to D said Kenny "wrote about your Shopify Foundations role". The hook was
// Paul's own post; Kenny wrote nothing.
describe("invented deeds of A (D50 follow-up)", () => {
  const kenny = (over: Partial<MessagesInput> = {}) => input({
    aName: "Kenny Lin", aboutA: "Kenny Lin is a CS student breaking into product management.",
    aOwn: "CS student at Waterloo, want to break into product management\nA 20-minute chat with a PM at Shopify",
    intent: "A 20-minute chat with a product manager at Shopify about breaking into PM", kind: "chain", sharedContext: "we were in the same lab",
    b: { name: "Victoria Beal" }, c: { name: "Gavin Ballard" }, d: { name: "Paul Neuhart", headline: "Product Manager", org: "Shopify" },
    edges: [], hooks: [{ hook: "Wrote about the Shopify Foundations role", url: "https://example.com/paul/foundations", date: "2026-11-20" }],
    ...over,
  });
  const live = "Kenny wrote about your Shopify Foundations role and would value 20 minutes on how you broke into PM.";

  it("catches the live sentence in C's note to D, in every field and person", () => {
    const i = kenny();
    expect(inventedDeeds(live, "forwardableToD", i)).toEqual([live]);
    expect(inventedDeeds(live, "forwardable", i)).toEqual([live]);
    expect(inventedDeeds("I wrote about your Shopify Foundations role last month.", "toD", i)).toHaveLength(1);
    expect(inventedDeeds("I've commented on your posts about PM careers.", "toD", i)).toHaveLength(1);
    expect(inventedDeeds("We met at Shopify Editions last spring.", "toB", i)).toHaveLength(1);
    expect(inventedDeeds("Kenny Lin has also posted about your product-careers piece.", "forwardable", i)).toHaveLength(1);
    expect(inventedDeeds("Kenny, who reached out to Gavin last week, is a CS student.", "forwardableToD", i)).toHaveLength(1);
    expect(inventedDeeds("Kenny Lin is a CS student at Waterloo. He's written about your Foundations role.", "forwardableToD", i))
      .toEqual(["He's written about your Foundations role."]);
    expect(inventedDeeds("Kenny attended your talk at Shopify Editions.", "withD", i)).toHaveLength(1);
  });

  it("leaves D's own deeds, this message and A's own words alone", () => {
    const i = kenny();
    expect(inventedDeeds("You wrote about the Shopify Foundations role.", "toD", i)).toEqual([]);
    expect(inventedDeeds("I'm writing because your Foundations post is the clearest map of PM I've found.", "toD", i)).toEqual([]);
    expect(inventedDeeds("I wrote a short note below you can forward.", "toB", i)).toEqual([]);
    // "he" after Paul is Paul, not Kenny.
    expect(inventedDeeds("Kenny Lin is breaking into PM. Paul Neuhart is a PM at Shopify, and he wrote about the Foundations role.", "forwardableToD", i)).toEqual([]);
    // "I" in B's forward is B.
    expect(inventedDeeds("I met Gavin at a Disco Labs offsite.", "forwardable", i)).toEqual([]);
    expect(inventedDeeds(live, "forwardableToD", kenny({ aOwn: "I write a weekly newsletter on PM careers" }))).toEqual([]);
    expect(inventedDeeds("We met at Shopify Editions last spring.", "toB", kenny({ sharedContext: "we met at Shopify Editions" }))).toEqual([]);
  });

  it("blocks with invented_fact, and the repair drops the sentence", () => {
    const i = kenny();
    const m: Messages = {
      toD: "Hi Paul, your post on the Shopify Foundations role is why I'm writing. Could we do a 20-minute chat?",
      forwardableToD: `Victoria asked me to pass this along. ${live} Would you be open to a short chat with Kenny?`,
      talkingPoints: { withB: [], withD: [] }, style: "generic",
    };
    expect(lintMessages(m, i).issues.filter(x => x.rule === "invented_fact").map(x => x.field)).toEqual(["forwardableToD"]);
    const fixed = repairMessages(m, i);
    expect(fixed.forwardableToD).toBe("Victoria asked me to pass this along. Would you be open to a short chat with Kenny?");
    const pron = repairMessages({ ...m, forwardableToD: "Kenny Lin is a CS student at Waterloo. He's written about your Foundations role. Would you be open to a chat?" }, i);
    expect(pron.forwardableToD).toBe("Kenny Lin is a CS student at Waterloo. Would you be open to a chat?");
  });
});
