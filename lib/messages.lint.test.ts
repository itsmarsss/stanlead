// The message rubric (D38): every lint rule on hand-written drafts, the hook dating, and the
// recorded demo messages passing the rules that need no inputs.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { citedUrls, dateIn, hookWhen, jargonIn, lintMessages, offersIn, offerTitlesIn, unknownOffers, type LintRule } from "./messages.lint";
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
  toB: "Hey Jordan, since our night routine collab I keep thinking about your brand-creator trust panel with Maya. Could you intro me to her? Her creator fund fits my oily-skin reviews. I wrote a blurb you can forward. If now's a bad time, no worries.",
  forwardable: "Wanted to introduce Kay Brooks, who reviews skincare for oily skin. Maya's creator fund pays for long-term reviews, which is what Kay makes. Can I send you her email?",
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
    m.toD = "Hi Maya, your amazing creator fund is why I'm writing.";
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
    m.forwardable = "Wanted to introduce someone great who makes videos. Can I send you her email?";
    m.toD = "Hi Maya, I make honest videos about oily skin on YouTube every single Sunday and I would really like to talk with your team about a paid series. Your creator fund came up too.";
    expect(rules(m)).toEqual(["forwardable:a_name", "forwardable:d_work", "toD:hook_first"]);
  });

  it("never claims B endorsed the contact in A's own messages; the forward (B's voice) may", () => {
    for (const p of ["Jordan thought we should connect.", "Jordan suggested we connect.", "Jordan told me to reach out.", "Jordan sent me your way.", "Priya pointed me to you."]) {
      const m = good();
      m.toD = `Hi Maya, your creator fund for long-term reviews. ${p}`;
      expect(has(m, "endorsement"), p).toBe(true);
    }
    const m = good();
    m.forwardable = "Wanted to introduce Kay Brooks; I thought you two should connect about the creator fund. Can I send her email?";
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
    m.toD = "Hi Maya, your creator fund for long-term reviews, per the org evidence.";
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
    expect(rules(m)).toEqual(["withB:instruction_point", "withD:generic_point", "withD:instruction_point", "withD:untied_point"]);
  });

  it("every url or domain cited is one of the inputs' receipts", () => {
    const m = good();
    m.toD = "Hi Maya, your creator fund (glowrecipe.example/blog/creator-fund) is why I'm writing. More at kaybeauty.example/rates.";
    m.talkingPoints.withD[1] = { point: "The brand-creator trust panel", url: "https://made-up.example/x" };
    expect(rules(m)).toEqual(["withD:unknown_url", "toD:unknown_url"]);
    expect(lintMessages(m, input()).issues.find(x => x.field === "toD")?.detail).toBe("kaybeauty.example/rates");
    m.toD = "Hi Maya, your creator fund is why I'm writing; see creatorweek.example for the panel.";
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
      m.toD = `${toD} ${p}`;
      expect(rules(m, withOffers()), p).toEqual([]);
    }
  });

  it("an offer A doesn't sell fails, Title Case or quoted; D's own titled things from the hooks don't", () => {
    for (const p of ["I also run the Glass Skin Masterclass.", 'My "Acne Reset Bootcamp" sold out.', "Kay's Dewy Skin Course is for oily skin."]) {
      const m = good();
      m.toD = `${toD} ${p}`;
      expect(rules(m, withOffers()), p).toEqual(["toD:offer_unknown"]);
    }
    const m = good();
    m.toD = `${toD} Your Creator Program sounds like a fit.`;
    expect(rules(m, withOffers({ hooks: [{ hook: "Opened the Glow Creator Program to long-term reviewers", url: "https://glowrecipe.example/blog/creator-fund", date: "2026-01-20" }] }))).toEqual([]);
    expect(unknownOffers("I run the Glass Skin Masterclass and a Routine Call.", OFFERS)).toEqual(["Glass Skin Masterclass"]);
  });

  it("two offers in one message fail", () => {
    const m = good();
    m.toD = `${toD} I run a routine course and a routine call for acne-prone skin.`;
    expect(rules(m, withOffers())).toEqual(["toD:offer_count"]);
    expect(offersIn("my routine course and 1:1 routine calls", OFFERS)).toEqual(["4-week oily-skin routine course"]);
  });

  it("a dollar amount must be an offer's price (or in the evidence)", () => {
    const m = good();
    m.toD = `${toD} My routine course is $49.`;
    expect(rules(m, withOffers())).toEqual([]);
    expect(has(m, "offer_price")).toBe(true);          // no offers given: no price to match
    m.toD = `${toD} My routine course is $99.`;
    expect(rules(m, withOffers())).toEqual(["toD:offer_price"]);
    m.toD = `${toD} Your $50,000 fund fits.`;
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

describe("hook dates", () => {
  it("reads explicit dates from the text", () => {
    expect(dateIn("hosting a workshop on November 25, 2026")).toBe("2026-11-25");
    expect(dateIn("ran the seminar 9 Oct 2026")).toBe("2026-10-09");
    expect(dateIn("posted 2026-03-02")).toBe("2026-03-02");
    expect(dateIn("doubling the budget this year")).toBeNull();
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
