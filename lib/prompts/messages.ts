// Writing prompt (dev/docs/05-pipeline.md § Step 7 → Writing prompt, D27), strong model,
// temperature 0.4. Variants: known / direct / company path, style mine / generic, tone.
import { z } from "zod";
import type { Hook } from "../types";

export type MessagesInput = {
  aName: string; aboutA: string; intent: string;
  kind: "known" | "direct" | "company";
  b?: { name: string; headline?: string };
  d: { name: string; headline?: string };
  sharedContext: string | null;                        // how A knows B (or D, on a known path), from A
  closeness?: 1 | 2 | 3;                               // from A's tap (and voice note): 3 = know well
  edges: { relation: string; quote: string; url: string }[];   // B–D evidence, or A–D on a known path
  org?: { name: string; quote: string; url: string };  // company path: B's org evidence
  hooks: Hook[];
  styleSamples: string[];                              // empty for style "generic"
  style: "mine" | "generic";
  tone?: "casual" | "formal";
  avoid?: string[];                                    // the one regeneration after the proper-noun check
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

const hl = (p: { name: string; headline?: string }) => `${p.name} (${p.headline || "no headline"})`;

function tail(i: MessagesInput): string[] {
  const out: string[] = [];
  if (i.style === "generic") out.push("Write in a clear, friendly, neutral tone.");
  if (i.tone === "casual") out.push("Make the tone more casual: shorter sentences, relaxed wording.");
  if (i.tone === "formal") out.push("Make the tone more formal: polite, professional wording.");
  if (i.avoid?.length) out.push(`Do not mention: ${i.avoid.join(", ")}`);
  return out;
}

export function build(i: MessagesInput): string {
  const evidence = i.edges.length
    ? i.edges.map(e => `${e.relation}: "${e.quote}" (${e.url})`).join("; ")
    : "none";
  const hooks = i.hooks.length ? i.hooks.map(h => `${h.hook} (${h.url}, ${h.date})`).join("; ") : "none";
  const samples = i.style === "mine" && i.styleSamples.length
    ? `A'S WRITING SAMPLES (copy tone and length, not content): ${i.styleSamples.map(s => `"${s}"`).join(" ")}`
    : "";
  // Without this, a tap with no note read as "a stranger" and the ask opened like fan mail (seen live).
  const how = i.closeness === 3 ? "A knows them well" : i.closeness === 1 ? "A knows them slightly" : "A knows them a bit";
  const shared = i.sharedContext
    ? `"${i.sharedContext}" (${how})`
    : `(no note; ${how}. Write as to someone A knows; do not invent shared history.)`;
  const head = [
    `You write warm-introduction messages for ${i.aName}.`,
    `GOAL: ${i.intent}`,
    `ABOUT A: ${i.aboutA || "unknown"}`,
  ];

  if (i.kind === "known") {
    return [
      ...head,
      `PATH: ${i.aName} -> ${hl(i.d)}`,
      `HOW A KNOWS D (from A, verbatim): ${shared}`,
      `A and D have a public connection: ${evidence}. Write as a re-connection; no intro is needed.`,
      `HOOKS ABOUT D: ${hooks}`,
      ...(samples ? [samples] : []),
      "",
      `Write JSON {"toD","subjectLine","talkingPoints"}:`,
      "- toD (<= 120 words): to D, from A. Open with a hook, state the ask in",
      "  one sentence, give a concrete next step (15-minute call, a deck, a sample).",
      "- subjectLine: for an email to D, <= 8 words.",
      "- talkingPoints.withD: 3 points (<= 20 words each) for A's conversation",
      "  with D, each tied to the goal and, where possible, to a hook:",
      `  [{"point","url"}] with the hook's url, or url null. talkingPoints.withB: [].`,
      `Rules: use only the facts given. No flattery, no "I hope this finds you well".`,
      "Write like A writes.",
      ...tail(i),
    ].join("\n");
  }

  const b = i.b!;
  const bd = i.kind === "company" && i.org
    ? `${b.name} and ${i.d.name} both work at ${i.org.name}: "${i.org.quote}" (${i.org.url}). This is NOT a personal relationship.`
    : evidence;
  return [
    ...head,
    `PATH: ${i.aName} -> ${hl(b)} -> ${hl(i.d)}`,
    `HOW A KNOWS B (from A, verbatim): ${shared}`,
    `HOW B KNOWS D (evidence): ${bd}`,
    `HOOKS ABOUT D: ${hooks}`,
    ...(samples ? [samples] : []),
    "",
    `Write JSON {"toB","forwardable","toD","subjectLine","talkingPoints"}:`,
    "- toB (<= 90 words): to B, from A, who already knows B: never write it as a",
    "  stranger or a fan. Open with the shared context if there is one. Say exactly",
    "  what A wants (an intro to D) and why D. Offer something back to B that fits",
    "  A's profile. Give B an easy way to say no. Mention the card link below.",
    "- forwardable (<= 70 words): written by A in the third person, so B can paste it",
    "  as-is: who A is, the one-line ask, why it's worth D's time. No mention of B.",
    "- toD (<= 120 words): to D after the intro. Open with a hook, state the ask in",
    "  one sentence, give a concrete next step (15-minute call, a deck, a sample).",
    "- subjectLine: for an email to D, <= 8 words.",
    "- talkingPoints.withB: 3 points (<= 15 words each) for A's chat with B: the",
    "  shared context, the exact ask, what's in it for B.",
    "- talkingPoints.withD: 3 points (<= 20 words each) for A's first conversation",
    "  with D, each tied to the goal and, where possible, to a hook:",
    `  [{"point","url"}] with the hook's url, or url null.`,
    ...(i.kind === "company"
      ? ["- toB asks B for an introduction to a colleague. It must NOT claim or imply that B knows D personally."]
      : []),
    `Rules: use only the facts given. No flattery, no "I hope this finds you well".`,
    "Write like A writes.",
    ...tail(i),
  ].join("\n");
}

export const messagesPrompt = { build, schema };
