// Voice-note prompt (dev/docs/05-pipeline.md § Know taps and voice notes), fast model.
import { z } from "zod";

export type NoteInput = { name: string; headline?: string; voiceNote: string };

export const schema = z.object({
  closenessAdjust: z.union([z.literal(-1), z.literal(0), z.literal(1)]),
  sharedContext: z.string(),
  lastContact: z.enum(["recent", "this_year", "years_ago", "unknown"]),
  willingToAsk: z.boolean(),
});

export type NoteOut = z.infer<typeof schema>;

export function build(i: NoteInput): string {
  return `The user described their relationship with ${i.name} (${i.headline || "no headline"}).
Transcript: "${i.voiceNote}"
Return JSON:
{"closenessAdjust": -1|0|1,
 "sharedContext": "<= 12 words, e.g. 'did 2 collabs, met at VidCon 2025'",
 "lastContact": "recent|this_year|years_ago|unknown",
 "willingToAsk": true|false}
closenessAdjust is about how close they are, NOT how recently they talked:
do not lower it just because it has been a long time.
willingToAsk is false only if the user sounds hesitant to ask this person.`;
}

export const notePrompt = { build, schema };
