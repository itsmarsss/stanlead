// Writing prompt (dev/docs/05-pipeline.md § Step 7 → Writing prompt, D27, D38), strong model,
// temperature 0.4. Variants: known / direct / company path, style mine / generic, tone.
// The rubric here is the one lib/messages.lint.ts checks; keep them in step.
import { z } from "zod";
import { BIG_ORG, bWorksAt, hookRelevance, hookWhen, isHiringHook, leadHook, MENTION_HOOK, REACTION_HOOK, RECENT_DAYS, stalePast, YEAR_MONTHS } from "../messages.lint";
import type { Hook, Offer, StyleCard } from "../types";

export type MessagesInput = {
  pathId?: string;                                     // seeds the structure patterns (round three)
  aName: string; aboutA: string; intent: string;
  aOwn?: string;                                       // A's own words (about + goal as typed): the only source of a pronoun for A (round six)
  domain?: string;                                     // goal.domain: picks the kind of ask
  goalTerms?: string[];                                // what the goal is about (goalTerms): ranks the hooks to lead with (round seven)
  today?: string;                                      // YYYY-MM-DD: hooks before it are past tense
  kind: "known" | "direct" | "company" | "chain";
  b?: { name: string; headline?: string; org?: string };   // org: where B works, the only one the messages may name (round six)
  c?: { name: string; headline?: string; org?: string };   // chain only (D50): the person B introduces A to, who is linked to D
  cEdges?: { relation: string; quote: string; url: string; says?: string }[];   // chain: C–D evidence (edges is B–C there)
  cOrg?: { name: string; quote: string; url: string }; // chain: C works at D's org (the C–D hop is a shared org)
  d: { name: string; headline?: string; org?: string; stale?: { kind: string; reason: string } };   // stale: Target.stale (D47)
  sharedContext: string | null;                        // how A knows B (or D, on a known path), from A
  closeness?: 1 | 2 | 3;                               // from A's tap (and voice note): 3 = know well
  edges: { relation: string; quote: string; url: string; says?: string }[];   // B–D evidence, or A–D on a known path; says: "Janice Figov hosted Graydon Moffat" (round five)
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
  forwardableToD: z.string().nullish(),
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
// Round four: "If the timing's off, just say so." x4 and "Totally your call." x3 in 9 sets. The
// model writes one path at a time, so each path is handed ONE line from the pool (patternsFor).
// Round eight (Tim, live demo): "Either way is fine." and "Happy to hear a no." read as curt; the
// easy out is said the way a friend would, softly.
export const EASY_OUTS = [
  "No worries at all if now's not a good time.",
  "Totally fine if it's not something you're up for.",
  "No pressure at all.",
  "If it's awkward to ask, no worries.",
  "And no stress if it doesn't work out.",
  "Totally understand if the timing isn't right.",
]

// Round three: every ask to B said "I've written a short blurb you can forward" plus a pass line,
// and 6 of 7 forwards ended "Can I send you her email?". The model writes one path at a time, so
// variety comes from a pattern per message picked by a hash of the path id (patternsFor).
// Round four: 9 of 9 asks still said "I've written / drafted a note you can forward", so the note
// is its own line, worded one of five ways or left out (the app shows B the note anyway).
// Round eight: "Ricky, you're at Stan with John Hu. … Are you comfortable making the intro?" read
// as robotic and a little rude: it told B their own job like a dossier and asked like a form.
// Every shape now sounds like a friendly message to someone A knows: hello, what A is into and
// why, then a plain ask ("Would you be up for introducing me to John?").
export const TOB_PATTERNS = [
  "a friendly hello line, then what A is interested in and why in a sentence or two, then the ask in plain words (\"Would you be up for introducing me?\"), with the shared thing as the reason (\"since you're …\"); last, the easy out.",
  "open with what A has been working on or excited about in one sentence, then why D is the person A would love to talk to, then the ask (\"Could you introduce me to …?\"); end with the easy out.",
  "short and warm, three or four sentences: hello, what caught A's interest about D's work, the ask with the shared thing as the reason, and the easy out.",
  "open with a light personal line that fits how A knows B (never invented history), then \"I've been really interested in …\", then the ask as a simple question; close on the easy out.",
  "open with the ask's context as genuine interest (\"I've been following what … is doing with …\"), then \"since you're …, I wondered if you'd be up for introducing me to …\"; end with the easy out.",
]
export const TOB_NOTES = [
  "say, in about these words, \"The note for {D} is below if it helps.\"",
  "end with a P.S.: \"Below are a few lines you can send {D} as they are.\"",
  "say, in about these words, \"I put two lines about me below so this takes you a minute.\"",
  "say, in about these words, \"I wrote a couple of lines below you can pass along if that's easier.\"",
  "say, in about these words, \"The short version for {D} is underneath.\"",
  "don't mention the forwardable note at all; B sees it anyway.",
];
// Round four: "Happy to connect you two by email." ended 4 of 9 forwards.
export const FORWARD_PATTERNS = [
  "open with who A is in one clause, then why A fits D's work.",
  "open with D's own work (the hook or evidence), then how A fits it.",
  "open with B's own one-line take on A, then why A fits D's work.",
  "two sentences of context: A, then the specific work of D's that A fits.",
  "open with why B thought of D for this (the specific work), then A in one clause.",
];
export const FORWARD_ENDINGS = [
  "Happy to connect you two by email.",
  "OK if I loop {A} in?",
  "Would a short note from {A} be useful?",
  "Shall I pass along {A}'s details?",
  "If it sounds relevant, I'll introduce you properly.",
  "Let me know and I'll put you two in touch.",
  "Worth a quick chat with {A} about it?",
];
// Round four: 3 of 9 asks were "I can send a one-page X first. Would that…?" and 2 of 9 "I'd love
// to be considered for …, if it fits." (not a question). Every shape now ends on a question.
export const TOD_PATTERNS = [
  "make the ask ONE direct yes/no question (\"Would you be open to …?\").",
  "name one concrete thing A can share that fits this ask (a sample, a short clip, a project link; not always \"a one-page summary\") in a statement, then the ask itself as the question.",
  "ask whether D takes this kind of request at all, naming the ask, as one question (\"Do you take on … ?\").",
  "say in one plain sentence why A would genuinely like to hear from D, then the ask as one warm question (\"Would you be up for a quick chat sometime?\").",
  "propose the ask itself with a rough time, as a question (\"Would you have 20 minutes next week for …?\").",
];

/** FNV-1a: a stable hash, so the same path always gets the same patterns. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

export type Patterns = { toB: number; forwardable: number; toD: number; easyOut: number; note: number; ending: number };

/** Which pattern and pool line each message of a path uses: hash(pathId + field) % n. */
export function patternsFor(seed: string): Patterns {
  const pick = (field: string, n: number) => hash(`${seed}:${field}`) % n;
  return {
    toB: pick("toB", TOB_PATTERNS.length),
    forwardable: pick("forwardable", FORWARD_PATTERNS.length),
    toD: pick("toD", TOD_PATTERNS.length),
    easyOut: pick("easyOut", EASY_OUTS.length),
    note: pick("note", TOB_NOTES.length),
    ending: pick("ending", FORWARD_ENDINGS.length),
  };
}

const seedOf = (i: MessagesInput) => i.pathId ?? `${i.aName}|${i.b?.name ?? ""}|${i.d.name}`;

const firstOf = (name: string) => name.replace(/["“”][^"“”]*["“”]/g, " ").split(/\s+/)
  .find(p => p && !/^(dr|prof|mr|mrs|ms|mx|sir)\.?$/i.test(p)) ?? name;

const hl = (p: { name: string; headline?: string; org?: string }) =>
  `${p.name} (${p.headline || "no headline"}${p.org && !(p.headline ?? "").toLowerCase().includes(p.org.toLowerCase()) ? `, at ${p.org}` : ""})`;

// Round six: Dina was flagged stale ("Brand Manager at Province Apothecary until November 2025"),
// yet the ask said "You're at Province Apothecary with Dina Lipton". A stale D is told in the past tense.
function staleLines(i: MessagesInput): string[] {
  const s = i.d.stale;
  if (!s) return [];
  const first = firstOf(i.d.name);
  const at = i.d.org ? ` at ${i.d.org}` : "";
  return [
    `D MAY HAVE MOVED ON (from ${first}'s own latest post): ${s.reason}`,
    stalePast(i)
      ? `  Tell ${first}'s role${at} only in the past tense, with that reason ("${first} was ${i.d.headline || "there"}${at} until …"); never say ${first} works there now, never "you're at ${i.d.org ?? "the company"} with ${first}" or "you both work at ${i.d.org ?? "the company"}".`
      : `  Never say ${first} still does what that reason says ${first} stopped; tell it in the past tense, with the reason.`,
  ];
}

function card(c: StyleCard): string {
  return [
    `A'S VOICE (from A's own writing): ${c.sentenceLength} sentences, ${c.formality}`,
    c.greeting ? `opens with "${c.greeting}"` : "opens with \"Hey {name},\" to someone A knows and \"Hi {name},\" to D (the bare name reads curt)",
    c.signOff ? `signs off "${c.signOff}"` : "no sign-off: end on the ask",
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
  "- toD (<= 60 words): the opener, from A to D. After the greeting, the first sentence names D's own recent thing",
  "  from HOOKS ABOUT D, specifically, in the right tense (\"Hi Maya, you wrote that every serious",
  "  skincare brand will run creator deals in-house within 12 months.\"). Then who A is in one clause, the ask in one",
  "  sentence. Lead with the hook marked LEAD (it fits the goal best); if it is OLD, tell it as history",
  "  (\"back in 2020 you…\"). Any other OLD hook may only be history.",
  "  Never open on a job ad or a hiring post (marked JOB AD), or on a hook marked REACTION (D only liked or commented on",
  "  someone else's post). A hook marked TAGGED is someone else's post:",
  "  never say D made, led or did what it is about. Put words in D's mouth (\"you said…\") only when the hook",
  "  says D said them; in an episode D hosted, the words may be the guest's.",
  "  No flattery adjectives (amazing, incredible, inspiring...).",
  "  Never say anyone suggested, recommended or endorsed this contact.",
];
const ASK = [
  "The ask fits the goal; do not default to \"a 15-minute call\". ONE ask per message: pick one option, never",
  "\"X, or Y?\" and never two alternatives, and never a second request joined on (\"…, and would you share…?\",",
  "\"in return\"): one question mark in the ask. The ask is a question ending in \"?\", never a statement and never",
  "\"if it fits\". Never ask permission to ask (\"Could I send a pitch to ask for a chat?\", \"Can I ask if you'd…?\"):",
  "the question IS the ask (\"Would you have 20 minutes for a chat about …?\"):",
  ...ASKS.map(a => `  ${a}`),
];
const SUBJECT = "- subjectLine: for an email to D, <= 8 words, names the specific thing.";
const POINTS_D = [
  "- talkingPoints.withD: 3 topics to talk about with D. Each is a noun phrase (<= 12 words), not an",
  "  instruction, from a hook or the evidence (\"Glow Recipe's creator fund for long-term reviews\"),",
  "  never generic (\"your journey\", \"their work\", \"the industry\"). Use every hook before the evidence;",
  "  the first point is the hook marked LEAD, if any. An OLD hook is history, never framed as current.",
  "  A hook marked REACTION (D liked or commented on a post) is never a point: liking something is not a topic.",
  `  [{"point","url"}] with the hook's url when it comes from a hook, url null when it comes from the evidence or`,
  "  HOW A KNOWS. A point you can't source, leave out:",
  "  two sourced points beat three with a generic one (\"How the agency works with a 12-person startup\" is generic).",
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
  "Never claim A (or B) watched, read, listened to, saw, loved, follows or keeps thinking about anything",
  "(\"I watched your interview\", \"Kay also read your interview\") unless ABOUT A or HOW A KNOWS says so: a hook is",
  "evidence of what D did, not of what A consumed. Say what they did: \"you released…\", \"your episode with…\",",
  "\"you wrote that…\". Never claim history between A and B or D (\"recent conversations\", \"our existing",
  "connection\", \"when we spoke\") beyond what HOW A KNOWS says. Not as an opinion either (\"your episode stuck with me\").",
  "Never say A wrote, posted, commented on, shared, reached out to, messaged, met, spoke with or attended anything",
  "(\"Kay wrote about your role\", \"I commented on your post\", \"she met Jordan at…\") unless ABOUT A or HOW A KNOWS",
  "says so: a hook is what D did, so say \"you wrote about…\", never that A did.",
  "toB and toD are in A's own voice (\"I\"): never A's own name in the third person there. A sign-off, if any,",
  "carries A's first name (\"Thanks,\\nKay\"). The forwardable is in B's voice: never B's own name in it (\"like me\", not \"like Sam\").",
  "Links between people: say only what LINKS says, with its verb (hosted, was a guest of, sponsored…). Never upgrade a",
  "link to \"collaborated\", \"collaboration\", \"partnership\", \"worked together\" or \"working relationship\" unless its",
  "verb is that; a tag or a mention in someone's post is not a collaboration, a shared employer is not working together,",
  "and between A and B there is only what HOW A KNOWS B says.",
  `Time: "recently", "just", "lately", "last week" and "this month" only for a hook marked RECENT (${RECENT_DAYS} days or less).`,
  "Courtesy, whatever A's style: toB and toD open with a greeting that names the person (\"Hi Sam,\" or \"Hey Sam,\";",
  "never the bare name, which reads curt), and at most one exclamation mark per message. toB may follow it with one",
  "  short warm line (\"Hope things are good at …!\", \"Hope you're doing well.\").",
  "Sentences sound spoken, never like a report: \"I saw Stan picked up Typefully\", not \"you announced that Stan acquired its first company\".",
  "Don't start two sentences in a row with the same word (\"Since …, since …\").",
  "Say a person's name once, then \"him\", \"her\", \"them\" or nothing; never the same name three times in a message.",
  "How well A knows B sets the tone only: never state it (\"I know you well\", \"since we're close\", \"I know you a bit\").",
  "toB reads like a friendly message from someone B knows: everyday words, contractions, a real reason A is interested,",
  "  and a plain ask (\"Would you be up for introducing me to John?\", \"Could you introduce us?\"). Never robotic or",
  "  form-like: no \"Are you comfortable making the intro?\", \"make the intro\", \"Either way is fine.\" or a list of facts.",
  "Nobody speaks as D's company: never \"like ours\", \"our brand\" or \"we\" for D's organisation; name it (\"a brand like Glow Recipe\").",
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

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function daysBefore(today: string, n: number): string {
  return new Date(Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
}

function monthsBefore(today: string, n: number): string {
  const t = new Date(`${today.slice(0, 10)}T00:00:00Z`);
  t.setUTCMonth(t.getUTCMonth() - n);
  return t.toISOString().slice(0, 10);
}

function hookLine(h: Hook, today: string, lead: boolean, intent: string): string {
  const w = hookWhen(h, today);
  const when = w.when === "past" ? `${w.date}, already happened: past tense`
    : w.when === "upcoming" ? `${w.date}, upcoming`
    : w.when === "old" ? `${w.date}, OLD (over 18 months ago): history only, ${lead ? "told as history" : "never the lead or the thing to act on"}`
    : "date unknown: no tense claims";
  // Round four: "the workshop in August" for an August 2025 panel, 16 months back. Round five:
  // "December 19" for Dec 2025 and "recently" for a 10-month-old post: the year from 6 months,
  // and "recent" only within 90 days.
  const dated = w.date && /^\d{4}-\d\d/.test(w.date) ? w.date : null;
  const year = dated && dated < monthsBefore(today, YEAR_MONTHS)
    ? `; over ${YEAR_MONTHS} months ago: say the year with its month ("in ${MONTHS[Number(dated.slice(5, 7)) - 1]} ${dated.slice(0, 4)}")` : "";
  const recent = dated && w.when === "past" && dated >= daysBefore(today, RECENT_DAYS) ? ", RECENT" : "";
  const kind = isHiringHook(h, intent) ? ", JOB AD: never the opener"
    : MENTION_HOOK.test(h.hook) ? ", TAGGED: someone else's post, not D's work"
    : REACTION_HOOK.test(h.hook) ? ", REACTION: D only liked or commented on it; never the opener or a talking point" : "";
  return `${h.hook} (${h.url}, ${when}${year}${recent}${kind}${lead ? ", LEAD: open with this one" : ""})`;
}

/**
 * The hook to lead with: the soonest upcoming one, else the latest past one within 18 months.
 * Round three led with a 2020 post; the prompt marks this one NEWEST instead of reordering, so
 * the hooks keep the order they were found in. null when no hook is dated and recent. Round five:
 * a job ad (unless the goal is a job) or a post D was only tagged in leads only when nothing else can.
 */
export function newestHook(hooks: Hook[], today: string, intent = ""): Hook | null {
  const weak = (h: Hook) => isHiringHook(h, intent) || MENTION_HOOK.test(h.hook) || REACTION_HOOK.test(h.hook);
  const strong = hooks.filter(h => !weak(h));
  const w = (strong.some(h => ["upcoming", "past"].includes(hookWhen(h, today).when)) ? strong : hooks)
    .map(h => ({ h, ...hookWhen(h, today) }));
  const up = w.filter(x => x.when === "upcoming").sort((x, y) => x.date!.localeCompare(y.date!));
  const past = w.filter(x => x.when === "past").sort((x, y) => y.date!.localeCompare(x.date!));
  return (up[0] ?? past[0])?.h ?? null;
}

export function build(i: MessagesInput): string {
  const today = i.today ?? new Date().toISOString().slice(0, 10);
  const evidence = i.edges.length
    ? i.edges.map(e => `${e.says ?? e.relation}: "${e.quote}" (${e.url})`).join("; ")
    : "none";
  // Round five: the only words for each link (a tag became "the OLIPOP collaboration").
  const links = i.edges.length
    ? `LINKS (the only way to describe how these people are connected; use these verbs, never stronger ones): ${[...new Set(i.edges.map(e => e.says ?? e.relation))].join("; ")}`
    : null;
  // Round seven: the lead is the hook that fits the goal (then the latest), not just the newest.
  const lead = leadHook(i.hooks, today, i.intent, i.goalTerms ?? []);
  const hooks = i.hooks.length ? i.hooks.map(h => hookLine(h, today, h === lead, i.intent)).join("; ") : "none";
  const leadLine = lead ? [`LEAD WITH: ${lead.hook} (${lead.url})${i.goalTerms?.length && hookRelevance(lead, i.goalTerms) ? ": the hook closest to the goal; the opener's first sentence and the first talking point" : ""}`] : [];
  const pat = patternsFor(seedOf(i));
  const askShape = `  The ask's shape for this message: ${TOD_PATTERNS[pat.toD]}`;
  // Without this, a tap with no note read as "a stranger" and the ask opened like fan mail (seen live).
  const how = i.closeness === 3 ? "A knows them well" : i.closeness === 1 ? "A knows them slightly" : "A knows them a bit";
  const shared = i.sharedContext
    ? `"${i.sharedContext}" (${how})`
    : `(no note; ${how}. Write as to someone A knows; do not invent shared history.)`;
  const head = [
    `You write warm-introduction messages for ${i.aName}, the way a real person writes to people they know: warm, plain, genuine, short, specific and easy to say yes to.`,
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
      ...staleLines(i),
      `A and D have a public connection: ${evidence}. Write as a re-connection; no intro is needed.`,
      ...(links ? [links] : []),
      `HOOKS ABOUT D: ${hooks}`,
      ...leadLine,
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

  if (i.kind === "chain") return buildChain(i, { head, hooks, leadLine, askShape, shared, evidence, pat });

  const b = i.b!;
  const company = i.kind === "company" && i.org;
  const past = company && stalePast(i);
  // Round six: "You're at Province Apothecary" to a B whose own headline says another company.
  const bAt = company && bWorksAt(i, i.org!.name);
  const bd = company
    ? past
      ? `${b.name} is at ${i.org!.name} ("${i.org!.quote}", ${i.org!.url}); ${i.d.name} was there too: ${i.d.stale!.reason}. This is NOT a personal relationship.`
      : `${b.name} and ${i.d.name} both work at ${i.org!.name}: "${i.org!.quote}" (${i.org!.url}). This is NOT a personal relationship.`
    : evidence;
  const where = b.org || b.headline
    ? `WHERE B WORKS (the only employer the messages may give ${firstOf(b.name)}): ${[b.org, b.headline].filter(Boolean).join("; ")}`
    : `WHERE B WORKS: not given; never say where ${firstOf(b.name)} works.`;
  // Round three: "Hi Ivy, I know you're at University of Toronto, in the same university as Hannes
  // Röst." Sharing a university, hospital or bank with D is not a link worth opening on.
  const big = company && BIG_ORG.test(i.org!.name);
  const sharedRule = big
    ? [`  Do NOT open on ${i.org!.name}: it is a large institution, so being there is not a link. Within the first two`,
      `  sentences, say why A wants to meet ${i.d.name}, from the hook marked LEAD (else another hook), by name. Mention`,
      `  ${i.org!.name} only later, as context ("since you're both at ${i.org!.name}"), never "you're at ${i.org!.name} with ${i.d.name}".`]
    : company && !bAt
      ? [`  ${b.name}'s own profile doesn't say ${firstOf(b.name)} works at ${i.org!.name}: never "you're at ${i.org!.name}" or "you're both at`,
        `  ${i.org!.name}". Within the first two sentences, say only what the evidence shows ("${i.org!.quote.slice(0, 120)}"), in plain words.`]
      : [`  Within the first 40 words, work in the shared thing as the reason A is asking B: ${company
        ? past ? `that ${b.name} is at ${i.org!.name}, where ${i.d.name} used to work` : `that ${b.name} is at ${i.org!.name} with ${i.d.name}`
        : `what the HOW B KNOWS D evidence is about, by name (e.g. "your Creator Week panel with Maya")`}`,
        "  (A's note can come first, in a few words). Say it the way a friend would (\"since you're at …\"), never",
        "  as a statement of B's own job or colleagues back to them (\"Ricky, you're at Stan with John Hu.\", \"since you're at",
        "  Stan with John\"): \"since you're at Stan\" is enough."];
  return [
    ...head,
    `PATH: ${i.aName} -> ${hl(b)} -> ${hl(i.d)}`,
    `HOW A KNOWS B (from A, verbatim): ${shared}`,
    `HOW B KNOWS D (evidence): ${bd}`,
    where,
    ...staleLines(i),
    ...(links && !company ? [links] : []),
    `HOOKS ABOUT D: ${hooks}`,
    ...leadLine,
    ...voice(i),
    "",
    `Write JSON {"toB","forwardable","toD","subjectLine","talkingPoints"}:`,
    "- toB (<= 90 words): the ask, to B from A, who already knows B: never a stranger or a fan.",
    ...sharedRule,
    "  ONE concrete ask: an intro to D, and why D in one clause. Exactly one easy out, never two; for this",
    `  message use: "${EASY_OUTS[pat.easyOut]}" (as written or the same idea in a few words).`,
    `  Structure for this message: ${TOB_PATTERNS[pat.toB]}`,
    `  The forwardable note: ${TOB_NOTES[pat.note].replaceAll("{D}", firstOf(i.d.name))}`,
    "- forwardable (<= 70 words): the note B forwards to D, written as B would send it (B's plain",
    "  voice, A in the third person, by name). Say why A is relevant to D's actual work, from a hook or",
    "  the evidence, specifically.",
    `  Structure for this message: ${FORWARD_PATTERNS[pat.forwardable]} End with: "${FORWARD_ENDINGS[pat.ending].replaceAll("{A}", firstOf(i.aName))}" (or the same idea in a few words).`,
    ...OPENER.map(l => l.replace("the opener, from A to D.", "the opener A sends D after the intro.")),
    askShape,
    ...ASK,
    SUBJECT,
    "- talkingPoints.withB: 3 topics to talk about with B, noun phrases (<= 12 words), not instructions:",
    "  from the A–B relationship only (HOW A KNOWS B, or the B–D link B was part of), then the exact ask, then",
    "  what's in it for B. Never invent shared history or conversations.",
    ...POINTS_D,
    ...(i.kind === "company"
      ? ["- toB asks B for an introduction to a colleague. It must NOT claim or imply that B knows D personally."]
      : []),
    ...offerRules(i),
    ...RULES,
    ...tail(i),
  ].join("\n");
}

type Parts = { head: string[]; hooks: string; leadLine: string[]; askShape: string; shared: string; evidence: string; pat: Patterns };

/**
 * A chain A → B → C → D (D50): A asks B for an intro to C, who is linked to D; B forwards a note
 * to C; C passes a shorter one to D; then A's opener to D. B has no public link to D, so nothing
 * may say or imply B knows D. Same rubric otherwise (one ask, sourced facts, pronouns, greetings).
 */
function buildChain(i: MessagesInput, x: Parts): string {
  const b = i.b!, c = i.c!, cf = firstOf(c.name), bf = firstOf(b.name), df = firstOf(i.d.name);
  const bc = i.org && !i.edges.length
    ? `${b.name} and ${c.name} both work at ${i.org.name}: "${i.org.quote}" (${i.org.url}). This is NOT a personal relationship.`
    : x.evidence;
  const cdEdges = i.cEdges ?? [];
  const cd = i.cOrg && !cdEdges.length
    ? `${c.name} and ${i.d.name} both work at ${i.cOrg.name}: "${i.cOrg.quote}" (${i.cOrg.url}). This is NOT a personal relationship.`
    : cdEdges.length ? cdEdges.map(e => `${e.says ?? e.relation}: "${e.quote}" (${e.url})`).join("; ") : "none";
  const allLinks = [...i.edges, ...cdEdges].map(e => e.says ?? e.relation);
  const where = b.org || b.headline
    ? `WHERE B WORKS (the only employer the messages may give ${bf}): ${[b.org, b.headline].filter(Boolean).join("; ")}`
    : `WHERE B WORKS: not given; never say where ${bf} works.`;
  return [
    ...x.head,
    `PATH: ${i.aName} -> ${hl(b)} -> ${hl(c)} -> ${hl(i.d)}`,
    `HOW A KNOWS B (from A, verbatim): ${x.shared}`,
    `HOW B KNOWS C (evidence): ${bc}`,
    `HOW C KNOWS D (evidence): ${cd}`,
    `B AND D: no public link. ${bf} does not know ${df} as far as anyone can show: never say or imply that ${bf} knows,`,
    `  met or worked with ${df}, and never ask ${bf} for an intro to ${df}. ${cf} is the one linked to ${df}.`,
    where,
    ...staleLines(i),
    ...(allLinks.length ? [`LINKS (the only way to describe how these people are connected; use these verbs, never stronger ones): ${[...new Set(allLinks)].join("; ")}`] : []),
    `HOOKS ABOUT D: ${x.hooks}`,
    ...x.leadLine,
    ...voice(i),
    "",
    `Write JSON {"toB","forwardable","forwardableToD","toD","subjectLine","talkingPoints"}:`,
    "- toB (<= 90 words): the ask, to B from A, who already knows B: never a stranger or a fan.",
    `  Within the first two sentences, name what HOW B KNOWS C is about, with ${cf}'s name.`,
    `  ONE concrete ask: would ${bf} introduce A to ${cf} (by name), who ${cdEdges.length ? `is linked to ${df} (say how, with the LINKS verb)` : `works at ${i.cOrg?.name ?? "the same org"} with ${df}`},`,
    `  so ${cf} might pass A on to ${df}. Why ${df} in one clause. Exactly one easy out, never two; for this`,
    `  message use: "${EASY_OUTS[x.pat.easyOut]}" (as written or the same idea in a few words).`,
    `  Structure for this message (here the intro is to ${cf}, not ${df}): ${TOB_PATTERNS[x.pat.toB]}`,
    `- forwardable (<= 70 words): the note B sends ${cf}, written as B would send it (B's plain voice, A in the`,
    `  third person, by name): who A is, that A hopes to reach ${i.d.name} about the goal, and why ${cf} (${cf}'s link to ${df}).`,
    `  End with one tiny next step for ${cf}, e.g. "Would you be open to passing ${firstOf(i.aName)}'s note to ${df}?".`,
    `- forwardableToD (<= 50 words): the short note ${cf} sends ${df}, in ${cf}'s plain voice, A in the third person, by name:`,
    `  who A is and why A fits ${df}'s actual work (a hook or the evidence), specifically. ${cf} does not know A personally:`,
    `  "${bf} asked me to pass this along" is fine; never "I know ${firstOf(i.aName)}" or any history with A, and never that A`,
    `  wrote, posted or did anything about ${df}'s work (the hooks are what ${df} did). One tiny next step.`,
    ...OPENER.map(l => l.replace("the opener, from A to D.", "the opener A sends D after the intro.")),
    x.askShape,
    ...ASK,
    SUBJECT,
    "- talkingPoints.withB: 3 topics to talk about with B, noun phrases (<= 12 words), not instructions:",
    `  from HOW A KNOWS B or the B–C link, then the exact ask (the intro to ${cf}), then what's in it for B.`,
    "  Never invent shared history or conversations.",
    ...POINTS_D,
    ...offerRules(i),
    ...RULES,
    ...tail(i),
  ].join("\n");
}

export const messagesPrompt = { build, schema };
