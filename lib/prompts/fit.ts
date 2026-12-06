// Step 3 fit prompt (dev/docs/05-pipeline.md § Step 3 → Fit), strong model, one call per stable
// chunk of candidates (D41). The model only scores; code makes the pick.
import { z } from "zod";

export type FitPerson = { id: string; name: string; role: string | null; org: string | null; quote: string; named: boolean; date?: string };
export type FitInput = { aboutA: string; intent: string; people: FitPerson[]; mustHave?: string[]; year?: number };

export const schema = z.object({
  scores: z.array(z.object({ id: z.string(), fit: z.number().min(0).max(1), reason: z.string(), violates: z.string().nullish() })),
});

export type FitOut = z.infer<typeof schema>;

export function build(i: FitInput): string {
  const must = i.mustHave?.length ? i.mustHave.map(m => `"${m}"`).join("; ") : "";
  return `User: ${i.aboutA || "unknown"}. Goal: ${i.intent}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Score the person's OWN role: can they themselves say yes to, hire for, buy or
deliver what the goal asks? Someone only mentioned next to such a person (a guest,
customer, fan, interviewee or employee of theirs) scores at most 0.3.${must ? `
MUST-HAVES (hard constraints): ${must}.
A person who violates a must-have (by their role, org, quote or what is widely known
about their org) scores at most 0.3, and "violates" is that must-have, word for word,
named in the reason too. Otherwise "violates" is null. If you can't tell whether
they meet one, score at most 0.6.` : ""}
"date" is when the source was published, when known${i.year ? `; it is ${i.year} now` : ""}. A source
several years old may describe a past role: prefer people whose role is current, and
someone known only from old news scores at most 0.5.
If your reason names a mismatch (they serve much bigger clients, a different field
or level), the score reflects it: at most 0.5.
Return JSON {"scores":[{"id","fit","reason","violates"}]}; reason <= 15 words.
PEOPLE: ${JSON.stringify(i.people)}`;
}

export const fitPrompt = { build, schema };
