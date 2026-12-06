// Writing prompt (dev/docs/05-pipeline.md § Step 7 → Writing prompt, D27, D38), strong model,
// temperature 0.4. Variants: known / direct / company path, style mine / generic, tone.
// The rubric here is the one lib/messages.lint.ts checks; keep them in step.
import { z } from "zod";
import { BIG_ORG, hookWhen } from "../messages.lint";
import type { Hook, Offer, StyleCard } from "../types";

export type MessagesInput = {
  pathId?: string;                                     // seeds the structure patterns (round three)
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
// Round three: 6 of 7 asks became "A, or B?", so each line now names options to pick ONE from.
const ASKS = [
  "podcast or show: a guest slot / a 10-minute pre-call",
  "agency, contractor or service: a scoping call / a reply with how they work",
  "investor: a 20-minute intro",
  "mentor or advice: a short meeting / one thing they'd suggest reading",
  "brand deal or partnership: their creator brief / a sample A can send",
  "job or hiring: a referral / 20 minutes on the team",
  "otherwise: the smallest concrete next step that fits the goal",
];
const EASY_OUTS = `"If now's a bad time, no worries."; "Happy to hear a no."; "If it's not a fit, all good."; "Totally fine to pass."; ` +
  `"Totally your call."; "Either way is fine."; "If the timing's off, just say so."`;

// Round three: every ask to B said "I've written a short blurb you can forward" plus a pass line,
// and 6 of 7 forwards ended "Can I send you her email?". The model writes one path at a time, so
// variety comes from a pattern per message picked by a hash of the path id (patternsFor).
export const TOB_PATTERNS = [
  "open with the shared thing as a short observation, then the ask as a direct yes/no question, then why D in one clause; last, the easy out, and a separate short line saying the note below is ready to forward.",
  "open with what A is working on in one sentence, then the shared thing as the reason A is asking B in particular, then the ask as a statement (\"I'd love an intro to …\") with the forwardable note folded into it (\"… I drafted a note you could pass on as-is\"); end with the easy out.",
  "two or three short sentences only: the shared thing, the ask with why D in the same sentence, and the easy out; then a final \"P.S.\" line about the note for D.",
  "put the ask in the first sentence, joined to the shared thing (\"Since you did the panel with Maya, would you …?\"), then one sentence on why D, then mention the forwardable note in your own words; close on an easy out about timing.",
  "open with A's note on how they know B in a few words, then the shared thing, then ask whether B is comfortable making the intro (the easy out is built into that question, so no separate easy-out line), then say the note for D is below.",
];
export const FORWARD_PATTERNS = [
  "open with who A is in one clause, then why A fits D's work; close by offering to connect them by email (\"Happy to connect you two by email.\").",
  "open with D's own work (the hook or evidence), then how A fits it; close with one question about D's interest in that specific work (\"Worth a chat about …?\").",
  "open with B's own one-line take on A, then why A fits D's work; close by saying A can send a short note or outline first if that's easier.",
  "two sentences of context; close with a yes/no question about looping A in by first name (\"OK if I loop them in?\", with A's first name).",
  "open with why B thought of D for this (the specific work), then A in one clause; close by asking whether D would like A's details.",
];
export const TOD_PATTERNS = [
  "make the ask ONE direct yes/no question (\"Would you be open to …?\").",
  "offer one concrete thing A will send first (an outline, a sample, a one-page summary), then one short question about it.",
  "state the ask as a plain sentence with a condition (\"I'd love to be considered for …, if it fits.\"), no question.",
  "ask what D would need to see to consider it, naming the ask in the same question.",
  "propose one specific small next step with a rough time (\"Could I send a two-line pitch this week?\").",
];

/** FNV-1a: a stable hash, so the same path always gets the same patterns. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

/** Which pattern each message of a path uses: hash(pathId + message) % n. */
export function patternsFor(seed: string): { toB: number; forwardable: number; toD: number } {
  return {
    toB: hash(`${seed}:toB`) % TOB_PATTERNS.length,
    forwardable: hash(`${seed}:forwardable`) % FORWARD_PATTERNS.length,
    toD: hash(`${seed}:toD`) % TOD_PATTERNS.length,
  };
}

const seedOf = (i: MessagesInput) => i.pathId ?? `${i.aName}|${i.b?.name ?? ""}|${i.d.name}`;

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
  "  sentence. Lead with the hook marked NEWEST when there is one; an OLD hook may only be history",
  "  (\"back in 2020 you…\").",
  "  No flattery adjectives (amazing, incredible, inspiring...).",
  "  Never say anyone suggested, recommended or endorsed this contact.",
];
const ASK = [
  "The ask fits the goal; do not default to \"a 15-minute call\". ONE ask per message: pick one option, never",
  "\"X, or Y?\" and never two alternatives:",
  ...ASKS.map(a => `  ${a}`),
];
const SUBJECT = "- subjectLine: for an email to D, <= 8 words, names the specific thing.";
const POINTS_D = [
  "- talkingPoints.withD: 3 topics to talk about with D. Each is a noun phrase (<= 12 words), not an",
  "  instruction, from a hook or the evidence (\"Glow Recipe's creator fund for long-term reviews\"),",
  "  never generic (\"your journey\", \"their work\", \"the industry\"). Use every hook before the evidence;",
  "  the first point is the hook marked NEWEST, if any. An OLD hook is history, never framed as current.",
  `  [{"point","url"}] with the hook's url when it comes from a hook, else url null.`,
];
const RULES = [
  `Rules: use only the facts given; never invent a url. No links or placeholders like "[card link]": the`,
  "Path Card link is sent separately. Plain words only: never \"org evidence\", \"route\", \"path\", \"edge\",",
  "\"orbit\" or letters for people. Offer back only what fits the other person's level and work.",
  `Never use: ${BANNED}, "I'll be direct", "crossed paths", "that's partly why I'm writing",`,
  `"thank you for considering", "what days work for you", "I've written a short blurb you can forward",`,
  `"Can I send you her email?".`,
  `Facts about people: never add a detail to A's numbers, audience or experience that ABOUT A or A's`,
  `offers don't state ("8k followers on Bluesky", never "8k followers, mostly indie developers"), and never`,
  "promise something A didn't offer (sharing, promoting, featuring someone). Never he/she/his/her/him for A, B or D",
  "unless the inputs above use that word for them: use the name, or they/their.",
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

function hookLine(h: Hook, today: string, newest: boolean): string {
  const w = hookWhen(h, today);
  const when = w.when === "past" ? `${w.date}, already happened: past tense`
    : w.when === "upcoming" ? `${w.date}, upcoming`
    : w.when === "old" ? `${w.date}, OLD (over 18 months ago): history only, never the lead or the thing to act on`
    : "date unknown: no tense claims";
  return `${h.hook} (${h.url}, ${when}${newest ? ", NEWEST: lead with this one" : ""})`;
}

/**
 * The hook to lead with: the soonest upcoming one, else the latest past one within 18 months.
 * Round three led with a 2020 post; the prompt marks this one NEWEST instead of reordering, so
 * the hooks keep the order they were found in. null when no hook is dated and recent.
 */
export function newestHook(hooks: Hook[], today: string): Hook | null {
  const w = hooks.map(h => ({ h, ...hookWhen(h, today) }));
  const up = w.filter(x => x.when === "upcoming").sort((x, y) => x.date!.localeCompare(y.date!));
  const past = w.filter(x => x.when === "past").sort((x, y) => y.date!.localeCompare(x.date!));
  return (up[0] ?? past[0])?.h ?? null;
}

export function build(i: MessagesInput): string {
  const today = i.today ?? new Date().toISOString().slice(0, 10);
  const evidence = i.edges.length
    ? i.edges.map(e => `${e.relation}: "${e.quote}" (${e.url})`).join("; ")
    : "none";
  const lead = newestHook(i.hooks, today);
  const hooks = i.hooks.length ? i.hooks.map(h => hookLine(h, today, h === lead)).join("; ") : "none";
  const pat = patternsFor(seedOf(i));
  const askShape = `  The ask's shape for this message: ${TOD_PATTERNS[pat.toD]}`;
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
      askShape,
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
  // Round three: "Hi Ivy, I know you're at University of Toronto, in the same university as Hannes
  // Röst." Sharing a university, hospital or bank with D is not a link worth opening on.
  const big = company && BIG_ORG.test(i.org!.name);
  const sharedRule = big
    ? [`  Do NOT open on ${i.org!.name}: it is a large institution, so being there is not a link. Within the first two`,
      `  sentences, say why A wants to meet ${i.d.name}, from the hook marked NEWEST (else another hook), by name. Mention`,
      `  ${i.org!.name} only later, as context ("since you're both at ${i.org!.name}"), never "you're at ${i.org!.name} with ${i.d.name}".`]
    : [`  Within the first two sentences, name the shared thing: ${company
      ? `that ${b.name} is at ${i.org!.name} with ${i.d.name}`
      : `what the HOW B KNOWS D evidence is about, by name (e.g. "your Creator Week panel with Maya")`}`,
      "  (A's note can come first, in a few words)."];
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
    ...sharedRule,
    "  ONE concrete ask: an intro to D, and why D in one clause. Exactly one easy out, in your own words",
    `  or from these, never two: ${EASY_OUTS}. Let B know there's a note B can forward.`,
    `  Structure for this message: ${TOB_PATTERNS[pat.toB]}`,
    "- forwardable (<= 70 words): the note B forwards to D, written as B would send it (B's plain",
    "  voice, A in the third person, by name). Say why A is relevant to D's actual work, from a hook or",
    "  the evidence, specifically. End with one tiny next step.",
    `  Structure for this message: ${FORWARD_PATTERNS[pat.forwardable]}`,
    ...OPENER.map(l => l.replace("the opener, from A to D.", "the opener A sends D after the intro.")),
    askShape,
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
