// Step 3 fit prompt (dev/docs/05-pipeline.md § Step 3 → Fit), strong model, one call for all candidates.
import { z } from "zod";

export type FitPerson = { id: string; name: string; role: string | null; org: string | null; quote: string; named: boolean };
export type FitInput = { aboutA: string; intent: string; people: FitPerson[] };

export const schema = z.object({
  scores: z.array(z.object({ id: z.string(), fit: z.number().min(0).max(1), reason: z.string() })),
});

export type FitOut = z.infer<typeof schema>;

export function build(i: FitInput): string {
  return `User: ${i.aboutA || "unknown"}. Goal: ${i.intent}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Score the person's OWN role: can they themselves say yes to, hire for, buy or
deliver what the goal asks? Someone only mentioned next to such a person (a guest,
customer, fan, interviewee or employee of theirs) scores at most 0.3.
Return JSON {"scores":[{"id","fit","reason"}]}; reason <= 15 words.
PEOPLE: ${JSON.stringify(i.people)}`;
}

export const fitPrompt = { build, schema };
