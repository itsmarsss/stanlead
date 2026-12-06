// Round seven (D38 follow-up 6), on the demo run's real inputs (r_dbbaeb5f713f): the hook that
// fits the goal leads, Your voice follows the style card, stale targets wait, the ask is the ask.
import { describe, expect, it } from "vitest";
import { hooksWithPlaces, isOwnPost, linkedinPostDate, ownPostHooks } from "./hooks";
import { voiceStrength } from "./messages";
import { askToAsk, dropSignOff, goalTerms, leadHook, lintMessages, rankHooks, realAsk, repairMessages } from "./messages.lint";
import { messagesPrompt, type MessagesInput } from "./prompts/messages";
import { pathsToWrite } from "./steps/7-messages";
import type { Hook, Messages, Path, RunSnapshot, StyleCard } from "./types";

const TODAY = "2026-12-06";
const INTENT = "Get a 20-minute chat with a product manager at Shopify about breaking into PM.";
const ROLES = ["Product Manager", "Senior Product Manager", "Associate Product Manager", "Product Lead", "Group Product Manager"];
const CAREERS = "https://www.linkedin.com/posts/paul-neuhart-11a6a34_product-careers-internships-and-jobs-activity-7387914975073431552-kFMd";
const LI = "https://www.linkedin.com/posts/";

const PAUL: Hook[] = [
  { hook: "Announced that Shopify Flow is now on API version 2026-10, for users waiting on the bump.", url: `${LI}paul-neuhart-11a6a34_not-earth-shattering-but-if-you-are-using-activity-7522017949268975616-Gdlo`, date: "2026-10-30" },
  { hook: "Shared Shopify Flow updates, including a product update trigger and Flow respecting Admin permissions.", url: `${LI}paul-neuhart-11a6a34_shopify-flow-updates-product-update-trigger-activity-7521247031445704704-5UdD`, date: "2026-10-28" },
  { hook: "Announced Shopify Flow can now view, diff, and restore past active workflow versions.", url: `${LI}paul-neuhart-11a6a34_in-shopify-flow-you-can-now-view-compare-activity-7503169394940788737-NHk3`, date: "2026-09-08" },
];
const LORINDA: Hook[] = [
  { hook: "Reshared Shopify's launch of the 'Life at Shopify' podcast, first episode featuring Marki Sveen", url: `${LI}lorindachaney_today-we-launched-a-brand-new-podcast-called-activity-6666362385277812736-Srpt`, date: "2020-05-13" },
  { hook: "Completed the Introduction to Practical Service Blueprinting course with Erik Flowers and Megan Erin Miller", url: `${LI}lorindachaney_servicedesign-activity-6552217630839832576-HELb`, date: "2019-07-03" },
  { hook: "Promoted a Shopify Hack Days cover letter workshop run with Waterloo partners", url: `${LI}lorindachaney_shopify-coverletters-activity-6476851642661769216-jcld`, date: "2018-12-07" },
];
const place = (name: string, quote: string, url: string) => ({ name, type: "org" as const, quote, url });
const snap = (): Pick<RunSnapshot, "hooks" | "places" | "people"> => ({
  hooks: { "paul-neuhart": PAUL, "lorinda-chaney": LORINDA },
  people: {
    "paul-neuhart": { id: "paul-neuhart", name: "Paul Neuhart", aliases: [], handles: [], urls: [], headline: "Senior Product Lead", org: "Shopify" },
    "lorinda-chaney": { id: "lorinda-chaney", name: "Lorinda Chaney", aliases: [], handles: [], urls: [], headline: "Product Manager, Talent", org: "Shopify" },
  },
  places: {
    shared: [],
    found: {
      "paul-neuhart": [
        place("Shopify Foundations team", "I am excited to share that I'm now leading the Shopify Foundations team, building the next generation of our developer platform. More soon.", CAREERS),
        // Someone else's words reposted on Paul's post: never Paul's hook.
        place("Shopify Flow", "A while back, I sat down with Paul Neuhart and Rolando P., who head up the Shopify Flow team, to chat about:", `${LI}paul-neuhart-11a6a34_although-i-cant-watch-myself-on-video-without-activity-7315778362143105024-4YOy`),
        place("Kindred Byte", "Under Kindred Byte, I provide purpose-built applications.", "https://linkedin.com/in/paul-neuhart-11a6a34"),
      ],
      "lorinda-chaney": [place("Shopify", "Product Manager, Talent at Shopify.", LORINDA[2].url)],
    },
  },
});
const terms = (d: string) => goalTerms({ intent: INTENT, domain: "product management career", roles: ROLES, aOwn: "Waterloo CS/BBA double degree student", exclude: [d, "Shopify", "Nikolai Garnett", "Kenny Ro"] });

describe("the hook that fits the goal leads (round seven)", () => {
  it("D's own LinkedIn post with a checked quote is a hook, dated from its activity id", () => {
    expect(linkedinPostDate(CAREERS)).toBe("2025-10-25");
    expect(isOwnPost(CAREERS, "Paul Neuhart")).toBe(true);
    expect(isOwnPost(CAREERS, "Lorinda Chaney")).toBe(false);
    expect(ownPostHooks(snap(), "paul-neuhart")).toEqual([{
      hook: `Posted about product careers internships and jobs: "I am excited to share that I'm now leading the Shopify Foundations team, building the next generation of our developer platform."`,
      url: CAREERS, date: "2025-10-25",
    }]);
    expect(ownPostHooks(snap(), "lorinda-chaney")).toEqual([]);     // already a hook
    expect(hooksWithPlaces(snap(), "paul-neuhart")).toHaveLength(4);
  });

  it("Paul: the careers and internships post leads, not the Flow API bump", () => {
    const hooks = hooksWithPlaces(snap(), "paul-neuhart");
    expect(leadHook(hooks, TODAY, INTENT, terms("Paul Neuhart"))?.url).toBe(CAREERS);
    expect(leadHook(PAUL, TODAY, INTENT, [])?.url).toBe(PAUL[0].url);   // no goal terms: the latest
  });

  it("Lorinda: nothing within 24 months, so the one relevant hook (the 2018 Waterloo cover-letter workshop) leads", () => {
    const ranked = rankHooks(LORINDA, TODAY, INTENT, terms("Lorinda Chaney"));
    expect(ranked[0].url).toBe(LORINDA[2].url);
    expect(ranked[1].url).toBe(LORINDA[0].url);   // then the latest
  });

  it("a hook over 24 months old never leads while a newer one exists, however relevant", () => {
    const fresh = { hook: "Shipped a new admin search", url: "https://x.example/search", date: "2026-08-01" };
    const ranked = rankHooks([LORINDA[2], fresh], TODAY, INTENT, terms("Lorinda Chaney"));
    expect(ranked.map(h => h.url)).toEqual([fresh.url, LORINDA[2].url]);
  });

  it("the prompt says LEAD WITH the careers post; the repair puts its point first", () => {
    const i = input({ hooks: hooksWithPlaces(snap(), "paul-neuhart") });
    const p = messagesPrompt.build(i);
    expect(p).toContain(`LEAD WITH: Posted about product careers internships and jobs`);
    expect(p).toContain(`${CAREERS}, 2025-10-25, already happened: past tense; over 6 months ago: say the year with its month ("in October 2025"), LEAD: open with this one)`);
    const m = draft({ talkingPoints: { withB: [], withD: [
      { point: "Shopify Flow moving to API version 2026-10", url: PAUL[0].url },
      { point: "Paul's post on product careers and internships", url: CAREERS },
    ] } });
    expect(repairMessages(m, i).talkingPoints.withD[0].url).toBe(CAREERS);
    expect(lintMessages(m, i).issues.map(x => x.rule)).toContain("hook_lead");
    expect(lintMessages({ ...m, toD: "Paul, in October 2025 you posted about product careers and internships at Shopify. Would you have 20 minutes for a chat about breaking into PM?" }, i)
      .issues.map(x => x.rule)).not.toContain("hook_lead");
  });
});

const CARD: StyleCard = { sentenceLength: "medium", formality: "neutral", greeting: null, signOff: null, emoji: "none", punctuation: "Short declarative sentences.", phrases: [] };
const SAMPLES = [
  "KahootGPT is a Chrome extension that enhances the Kahoot game experience with OpenAI's GPT 3.5 model to answer questions. It's an essential tool for anyone looking to improve their Kahoot game perf…",
  "Go socialize. Discord bot written in Java. Promotes communication between strangers from different servers.",
];
function input(over: Partial<MessagesInput> = {}): MessagesInput {
  return {
    pathId: "p_nikolai-garnett_paul-neuhart", aName: "Kenny Ro", aboutA: "Kenny Ro is a Waterloo CS/BBA double degree student who wants to break into product management.",
    aOwn: "Waterloo CS/BBA double degree student", intent: INTENT, domain: "product management career", today: TODAY, kind: "company",
    goalTerms: terms("Paul Neuhart"),
    b: { name: "Nikolai Garnett", org: "Shopify" }, d: { name: "Paul Neuhart", headline: "Senior Product Lead", org: "Shopify" },
    sharedContext: null, edges: [], org: { name: "Shopify", quote: "Work with Nikolai Garnett on our analytics product.", url: CAREERS },
    hooks: PAUL, styleSamples: SAMPLES, styleCard: CARD, style: "mine", ...over,
  };
}
function draft(over: Partial<Messages> = {}): Messages {
  return {
    toB: "Hi Nikolai, you're at Shopify with Paul Neuhart. Would you introduce me to Paul? Fine to pass if it's not the right moment.\n\nThanks,\nKenny",
    forwardable: "Kenny is a Waterloo student who wants to move into product. Paul, your Flow work came to mind. OK if I loop Kenny in?",
    toD: "Hi Paul, you announced that Shopify Flow is now on API version 2026-10. I'm Kenny, a Waterloo student. Would you have 20 minutes for a chat about breaking into PM?\n\nThanks,\nKenny",
    talkingPoints: { withB: ["The intro to Paul"], withD: [{ point: "Shopify Flow moving to API version 2026-10", url: PAUL[0].url }] },
    style: "mine", ...over,
  };
}

describe("Your voice follows the style card (round seven)", () => {
  it("no greeting and no sign-off in A's writing: a greeting still (round eight), no 'Thanks'; Generic keeps both", () => {
    const mine = repairMessages(draft(), input());
    expect(mine.toD).toBe("Hi Paul, you announced that Shopify Flow is now on API version 2026-10. I'm Kenny, a Waterloo student. Would you have 20 minutes for a chat about breaking into PM?");
    expect(mine.toB!.startsWith("Hi Nikolai, you're at Shopify")).toBe(true);
    // Round eight: a bare name reads curt, so the ask to B gets "Hey" and the opener to D "Hi".
    const bareName = repairMessages(draft({ toB: "Nikolai,\n\nWould you introduce me to Paul?", toD: "Paul, you announced Flow. Would you be open to a chat?" }), input());
    expect(bareName.toB!.startsWith("Hey Nikolai,\n\nWould you")).toBe(true);
    expect(bareName.toD.startsWith("Hi Paul, you announced")).toBe(true);
    expect(mine.toB).not.toMatch(/Thanks/);
    const generic = repairMessages({ ...draft(), style: "generic" }, input({ style: "generic", styleSamples: [], styleCard: undefined }));
    expect(generic.toD.split("\n")[0]).toMatch(/^Hi Paul, /);
    expect(generic.toD.endsWith("Thanks,\nKenny")).toBe(true);
    // A greeting the model left out entirely comes back with the name; the courtesy rule holds.
    const bare = repairMessages(draft({ toD: "You announced that Flow is on API version 2026-10. Would you have 20 minutes for a chat?" }), input());
    expect(bare.toD.startsWith("Hi Paul,\n\nYou announced")).toBe(true);
    expect(lintMessages(mine, input()).issues.map(x => x.rule)).not.toContain("greeting");
    // A card with a greeting and sign-off keeps them.
    const hey = repairMessages(draft(), input({ styleCard: { ...CARD, greeting: "Hey", signOff: "Cheers" } }), "Hey");
    expect(hey.toD).toMatch(/^Hi Paul,[\s\S]*Thanks,\nKenny$/);
  });

  it("dropSignOff takes 'Thanks,\\nKenny', 'Best, Kenny', '— Kenny' and a bare 'Thanks,'", () => {
    expect(dropSignOff("Would you?\n\nThanks,\nKenny", "Kenny Ro")).toBe("Would you?");
    expect(dropSignOff("Would you?\n\nBest, Kenny", "Kenny Ro")).toBe("Would you?");
    expect(dropSignOff("Would you?\n— Kenny", "Kenny Ro")).toBe("Would you?");
    expect(dropSignOff("Would you? Thanks,", "Kenny Ro")).toBe("Would you?");
    expect(dropSignOff("Would you?", "Kenny Ro")).toBe("Would you?");
  });

  it("two GitHub blurbs (305 characters) are a weak voice", () => {
    const s = { normalized: { styleSamples: SAMPLES } } as unknown as RunSnapshot;
    expect(voiceStrength(s)).toEqual({ strength: "weak", samples: 2, chars: SAMPLES.join("").length });
    const rich = { normalized: { styleSamples: [SAMPLES[0], SAMPLES[0], SAMPLES[1]] } } as unknown as RunSnapshot;
    expect(voiceStrength(rich)?.strength).toBe("ok");
    expect(voiceStrength({ normalized: { styleSamples: [] } } as unknown as RunSnapshot)).toBeNull();
  });
});

describe("the ask is the ask (round seven)", () => {
  const live = "Hi Paul, you announced that Shopify Flow is now on API version 2026-10. I'm Kenny, a Waterloo student. Could I send a two-line pitch this week to ask for a 20-minute chat?";
  it("ask_to_ask: permission to ask is flagged and rewritten as the real ask", () => {
    expect(askToAsk(live)).toBe("Could I send a two-line pitch this week to ask for a 20-minute chat?");
    expect(lintMessages(draft({ toD: live }), input()).issues.map(x => x.rule)).toContain("ask_to_ask");
    expect(realAsk(live)).toMatch(/Would you be open to a 20-minute chat\?$/);
    expect(askToAsk("Hi Paul, … Can I ask if you'd have 20 minutes for a chat?")).toBeTruthy();
    expect(realAsk("Hi Paul, Flow. Can I ask if you'd have 20 minutes for a chat?")).toBe("Hi Paul, Flow. Would you have 20 minutes for a chat?");
    expect(askToAsk("Hi Paul, Flow. Would you have 20 minutes for a chat about breaking into PM?")).toBeNull();
    expect(repairMessages(draft({ toD: live }), input()).toD).toBe("Hi Paul, you announced that Shopify Flow is now on API version 2026-10. I'm Kenny, a Waterloo student. Would you be open to a 20-minute chat?");
  });
});

describe("a stale target waits (round seven)", () => {
  const p = (d: string): Path => ({ id: `p_n_${d}`, kind: "company", nodes: ["a", "n", d], edges: [], fit: 0.5, linkStrengths: [], score: 0.1 } as unknown as Path);
  const target = (id: string, stale?: boolean) => ({ person: { id }, ...(stale ? { stale: { kind: "left_org", reason: "Farewell post" } } : {}) });
  it("skips a path to a stale D while another path is written; writes it when it is the only one", () => {
    const s = { paths: [p("lorinda"), p("paul"), p("cole")], targets: [target("cole", true), target("lorinda"), target("paul")] } as unknown as RunSnapshot;
    const got = pathsToWrite(s);
    expect(got.write.map(x => x.id)).toEqual(["p_n_lorinda", "p_n_paul"]);
    expect(got.skipped.map(x => x.id)).toEqual(["p_n_cole"]);
    const only = { paths: [p("cole")], targets: [target("cole", true)] } as unknown as RunSnapshot;
    expect(pathsToWrite(only).write.map(x => x.id)).toEqual(["p_n_cole"]);
  });
});
