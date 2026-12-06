// Voice style card (dev/docs/05-pipeline.md § Step 7 → Voice style card, D38), fast model,
// temperature 0, once per run. Raw samples alone gave "Your voice" and "Generic" near-identical
// text (seen live); a short card of A's habits is something the writer can actually follow.
import { z } from "zod";

export type StyleCardInput = { name: string; samples: string[] };

export const schema = z.object({
  sentenceLength: z.enum(["short", "medium", "long"]),
  formality: z.enum(["casual", "neutral", "formal"]),
  greeting: z.string().nullish(),
  signOff: z.string().nullish(),
  emoji: z.enum(["none", "some", "lots"]),
  punctuation: z.string(),
  phrases: z.array(z.string()),
});

export type StyleCardOut = z.infer<typeof schema>;

export function build(i: StyleCardInput): string {
  return `Describe how ${i.name} writes, from these passages they wrote. Describe style only, never content.
Return JSON {"sentenceLength":"short"|"medium"|"long","formality":"casual"|"neutral"|"formal",
"greeting":"how they open (e.g. \\"Hey\\"), or null if the passages show none",
"signOff":"how they close, or null if none shown","emoji":"none"|"some"|"lots",
"punctuation":"<= 12 words on habits: dashes, exclamation marks, lowercase, parentheses...",
"phrases":["3 short phrases (2-6 words) they use, copied verbatim from the passages"]}
PASSAGES:
${i.samples.map((s, n) => `${n + 1}. "${s}"`).join("\n")}`;
}

export const styleCardPrompt = { build, schema };
