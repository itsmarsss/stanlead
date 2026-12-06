// Writing prompt (dev/docs/05-pipeline.md § Step 7 → Writing prompt, D27, D38), strong model,
// temperature 0.4. Variants: known / direct / company path, style mine / generic, tone.
// The rubric here is the one lib/messages.lint.ts checks; keep them in step.
import { z } from "zod";
import { hookWhen } from "../messages.lint";
import type { Hook, Offer, StyleCard } from "../types";

export type MessagesInput = {
  aName: string; aboutA: string; intent: string;
  domain?: string;                                     // goal.domain: picks the kind of ask
  today?: string;                                      // YYYY-MM-DD: hooks before it are past tense
  kind: "known" | "direct" | "company";
  b?: { name: string; headline?: string };
  d: { name: string; headline?: string; org?: string };
  sharedContext: string | null;                        // how A knows B (or D, on a known path), from A
  closeness?: 1 | 2 | 3;                               // from A's tap (and voice note): 3 = know well
  edges: { relation: string; quote: string; url: string }[];   // B–D evidence, or A–D on a known path
  org?: { name: string; quote: string; url: string };  // company path: B's org evidence
  hooks: Hook[];
  styleSamples: string[];                              // empty for style "generic"
  styleCard?: StyleCard;                               // style "mine" only (D38)
  style: "mine" | "generic";
  offers?: Pick<Offer, "title" | "kind" | "price">[];  // A's Stan Store offers, at most 3 (D44)
  audience?: string;                                   // who A's offers are for (D44)
  tone?: "casual" | "formal";
  avoid?: string[];                                    // the one regeneration: proper nouns not in the inputs
  fix?: string[];                                      // the one regeneration: rubric lines the draft broke
};

export const schema = z.object({
  toB: z.string().nullish(),
  forwardable: z.string().nullish(),
  toD: z.string().min(1),
  subjectLine: z.string().nullish(),
  talkingPoints: z.object({
    withB: z.array(z.string()).nullish(),
    withD: z.array(z.object({ point: z.string(), url: z.string().nullish() })).nullish(),
  }),
});

export type MessagesOut = z.infer<typeof schema>;

export const VOICE_SAMPLES = 3;

const BANNED = `"I hope this finds you well", "reaching out", "touch base", "synergy", "passionate", "huge fan", ` +
  `"pick your brain", "circle back", "leverage", "excited to connect", "quick question"`;

// Every toD asked for "a 15-minute call" and every toB ended "if it's not a fit, no worries" (5 of 5,
// live): the ask follows the goal, and the easy out is one of several, used once.
const ASKS = [
  "podcast or show: a guest slot, or a 10-minute pre-call",
  "agency, contractor or service: a scoping call, or a reply with how they work",
  "investor: a 20-minute intro",
  "mentor or advice: a short meeting, or one thing they'd suggest reading",
  "brand deal or partnership: their creator brief, or a sample A can send",
  "job or hiring: a referral, or 20 minutes on the team",
  "otherwise: the smallest concrete next step that fits the goal",
];
const EASY_OUTS = `"If now's a bad time, no worries."; "Happy to hear a no."; "If it's not a fit, all good."; "Totally fine to pass."`;

const hl = (p: { name: string; headline?: string }) => `${p.name} (${p.headline || "no headline"})`;

function card(c: StyleCard): string {
  return [
    `A'S VOICE (from A's own writing): ${c.sentenceLength} sentences, ${c.formality}`,
    c.greeting ? `opens with "${c.greeting}"` : "no set greeting",
    c.signOff ? `signs off "${c.signOff}"` : "no sign-off",
    `emoji: ${c.emoji}`,
    `punctuation: ${c.punctuation}`,
    ...(c.phrases.length ? [`phrases A uses: ${c.phrases.map(p => `"${p}"`).join(", ")}`] : []),
  ].join("; ");
}

function voice(i: MessagesInput): string[] {
  if (i.style !== "mine" || !i.styleSamples.length) return [];
  const samples = `A'S WRITING SAMPLES (match the voice, never copy the content): ${i.styleSamples.slice(0, VOICE_SAMPLES).map(s => `"${s}"`).join(" ")}`;
  return [
    ...(i.styleCard ? [card(i.styleCard)] : []),
    samples,
    "Write toB, toD and the talking points the way A writes: match the sentence length, formality,",
    "greeting, sign-off and punctuation. Use at most one of A's phrases, only where it fits.",
  ];
}

function tail(i: MessagesInput): string[] {
  const out: string[] = [];
  if (i.style === "generic" || !i.styleSamples.length) {
    out.push(`Write in a clear, friendly, neutral tone: medium-length sentences, "Hi {name}," to open, "Thanks," to close, no slang, no emoji.`);
  }
  if (i.tone === "casual") out.push("Make the tone more casual: shorter sentences, relaxed wording.");
  if (i.tone === "formal") out.push("Make the tone more formal: polite, professional wording.");
  if (i.avoid?.length) out.push(`Do not mention: ${i.avoid.join(", ")}`);
  if (i.fix?.length) out.push(`Your last draft broke these rules; fix every one: ${i.fix.join("; ")}`);
  return out;
}

const OPENER = [
  "- toD (<= 60 words): the opener, from A to D. The first sentence names D's own recent thing",
  "  from HOOKS ABOUT D, specifically, in the right tense (\"Hi Stefan, you wrote that every serious",
  "  agency will be agentic within 12 months.\"). Then who A is in one clause, the ask in one",
  "  sentence, and one small next step. No flattery adjectives (amazing, incredible, inspiring...).",
  "  Never say anyone suggested, recommended or endorsed this contact.",
];
const ASK = [
  "The ask fits the goal; do not default to \"a 15-minute call\":",
  ...ASKS.map(a => `  ${a}`),
];
const SUBJECT = "- subjectLine: for an email to D, <= 8 words, names the specific thing.";
const POINTS_D = [
  "- talkingPoints.withD: 3 topics to talk about with D. Each is a noun phrase (<= 12 words), not an",
  "  instruction, from a hook or the evidence (\"Glow Recipe's creator fund for long-term reviews\"),",
  "  never generic (\"your journey\", \"their work\", \"the industry\"). Use every hook before the evidence.",
  `  [{"point","url"}] with the hook's url when it comes from a hook, else url null.`,
];
const RULES = [
  `Rules: use only the facts given; never invent a url. No links or placeholders like "[card link]": the`,
  "Path Card link is sent separately. Plain words only: never \"org evidence\", \"route\", \"path\", \"edge\",",
  "\"orbit\" or letters for people. Offer back only what fits the other person's level and work.",
  `Never use: ${BANNED}, "I'll be direct", "crossed paths", "that's partly why I'm writing",`,
  `"thank you for considering", "what days work for you".`,
];

// A goal about pricing is the only time a price belongs in a message.
export const PRICING_GOAL = /\b(pric(e|es|ing)|charg(e|es|ing)|rates?|fees?|how much)\b/i;

function offerHead(i: MessagesInput): string[] {
  if (!i.offers?.length) return [];
  const priced = PRICING_GOAL.test(i.intent);
  const list = i.offers.map(o => `"${o.title}" (${o.kind}${priced && o.price ? `, ${o.price}` : ""})`).join("; ");
  return [`WHAT A SELLS (A's Stan Store, titles as written): ${list}${i.audience ? `. FOR: ${i.audience}` : ""}`];
}

// The creator's own offer is the most concrete credential they have, but it is a credential, not
// a pitch: one offer, only where it fits D's work, and the ask to B skips it when B knows A well.
function offerRules(i: MessagesInput): string[] {
  if (!i.offers?.length) return [];
  const where = i.kind === "known" ? "In toD" : "In toD and the forward";
  const priced = PRICING_GOAL.test(i.intent);
  return [
    `What A sells: ${where}, A may be introduced with ONE thing A sells or teaches${i.audience ? " and who it is for" : ""}`,
    `  (e.g. "Kay runs a routine course for people with acne-prone skin"), only when it is relevant to D's work`,
    "  (a brand deal, a podcast, a collab); otherwise leave it out. It is a credential, never a product pitch or a link.",
    "  Never more than one offer in a message; never an offer not listed; use the title as written or a shorter piece of it.",
    priced ? "  A price only if it helps the pricing question in the goal, and only the listed one." : "  Never a price.",
    ...(i.kind === "known" ? [] : [i.closeness === 3
      ? "  toB: leave A's offers out; B knows A well and already knows what A sells."
      : "  toB: may mention that one offer in a few words, since B may not know it."]),
  ];
}

function hookLine(h: Hook, today: string): string {
  const w = hookWhen(h, today);
  const when = w.when === "past" ? `${w.date}, already happened: past tense`
    : w.when === "upcoming" ? `${w.date}, upcoming` : "date unknown: no tense claims";
  return `${h.hook} (${h.url}, ${when})`;
}

export function build(i: MessagesInput): string {
  const today = i.today ?? new Date().toISOString().slice(0, 10);
  const evidence = i.edges.length
    ? i.edges.map(e => `${e.relation}: "${e.quote}" (${e.url})`).join("; ")
    : "none";
  const hooks = i.hooks.length ? i.hooks.map(h => hookLine(h, today)).join("; ") : "none";
  // Without this, a tap with no note read as "a stranger" and the ask opened like fan mail (seen live).
  const how = i.closeness === 3 ? "A knows them well" : i.closeness === 1 ? "A knows them slightly" : "A knows them a bit";
  const shared = i.sharedContext
    ? `"${i.sharedContext}" (${how})`
    : `(no note; ${how}. Write as to someone A knows; do not invent shared history.)`;
  const head = [
    `You write warm-introduction messages for ${i.aName}, like a founder who has sent a thousand of them: short, specific, easy to say yes to.`,
    `TODAY: ${today}`,
    `GOAL: ${i.intent}${i.domain ? ` (${i.domain})` : ""}`,
    `ABOUT A: ${i.aboutA || "unknown"}`,
    ...offerHead(i),
  ];

  if (i.kind === "known") {
    return [
      ...head,
      `PATH: ${i.aName} -> ${hl(i.d)}`,
      `HOW A KNOWS D (from A, verbatim): ${shared}`,
      `A and D have a public connection: ${evidence}. Write as a re-connection; no intro is needed.`,
      `HOOKS ABOUT D: ${hooks}`,
      ...voice(i),
      "",
      `Write JSON {"toD","subjectLine","talkingPoints"}:`,
      ...OPENER,
      ...ASK,
      SUBJECT,
      ...POINTS_D,
      "  talkingPoints.withB: [].",
      ...offerRules(i),
      ...RULES,
      ...tail(i),
    ].join("\n");
  }

  const b = i.b!;
  const company = i.kind === "company" && i.org;
  const bd = company
    ? `${b.name} and ${i.d.name} both work at ${i.org!.name}: "${i.org!.quote}" (${i.org!.url}). This is NOT a personal relationship.`
    : evidence;
  const sharedThing = company
    ? `that ${b.name} is at ${i.org!.name} with ${i.d.name}`
    : `what the HOW B KNOWS D evidence is about, by name (e.g. "your Creator Week panel with Maya")`;
  return [
    ...head,
    `PATH: ${i.aName} -> ${hl(b)} -> ${hl(i.d)}`,
    `HOW A KNOWS B (from A, verbatim): ${shared}`,
    `HOW B KNOWS D (evidence): ${bd}`,
    `HOOKS ABOUT D: ${hooks}`,
    ...voice(i),
    "",
    `Write JSON {"toB","forwardable","toD","subjectLine","talkingPoints"}:`,
    "- toB (<= 90 words): the ask, to B from A, who already knows B: never a stranger or a fan.",
    `  Within the first two sentences, name the shared thing: ${sharedThing}`,
    "  (A's note can come first, in a few words). Then ONE concrete ask: an intro to D, and why D in one",
    `  clause. Exactly one easy out, picked to fit the tone, never two: ${EASY_OUTS}`,
    "  Say there's a short blurb B can forward.",
    "- forwardable (<= 70 words): the blurb B forwards to D, written as B would send it (B's plain",
    "  voice, A in the third person, by name). Say why A is relevant to D's actual work, from a hook or",
    "  the evidence, specifically. End with one tiny next step (\"Can I send you her email?\").",
    ...OPENER.map(l => l.replace("the opener, from A to D.", "the opener A sends D after the intro.")),
    ...ASK,
    SUBJECT,
    "- talkingPoints.withB: 3 topics to talk about with B, noun phrases (<= 12 words), not instructions:",
    "  from how A knows B or the shared thing, then the exact ask, then what's in it for B.",
    ...POINTS_D,
    ...(i.kind === "company"
      ? ["- toB asks B for an introduction to a colleague. It must NOT claim or imply that B knows D personally."]
      : []),
    ...offerRules(i),
    ...RULES,
    ...tail(i),
  ].join("\n");
}

export const messagesPrompt = { build, schema };
