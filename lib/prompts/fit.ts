// Step 3 fit prompt (dev/docs/05-pipeline.md § Step 3 → Fit), strong model, one call per stable
// chunk of candidates (D41). The model only scores; code makes the pick.
import { z } from "zod";

export type FitPerson = { id: string; name: string; role: string | null; org: string | null; quote: string; named: boolean; date?: string };
// prefer: the spec's soft signals (D44 follow-up 2), A's audience among them: a small bonus, never a cap.
export type FitInput = { aboutA: string; intent: string; people: FitPerson[]; mustHave?: string[]; prefer?: string[]; year?: number };

// A source over 3 years old, or one saying the person left the org, caps fit here (D47), in code
// like a must-have: the model names it in `outdated`, the cap and the reason follow from that.
export const OUTDATED_CAP = 0.5;

/** Caps an outdated score and makes the reason name why. */
export function applyOutdated<S extends { fit: number; reason: string; outdated?: string | null }>(s: S): S {
  const o = s.outdated?.trim();
  if (!o) return s;
  const reason = s.reason.toLowerCase().includes(o.toLowerCase()) ? s.reason : `${s.reason} (outdated: ${o})`;
  return { ...s, fit: Math.min(s.fit, OUTDATED_CAP), reason };
}

export const schema = z.object({
  scores: z.array(z.object({
    id: z.string(), fit: z.number().min(0).max(1), reason: z.string(), violates: z.string().nullish(), outdated: z.string().nullish(),
  }).transform(applyOutdated)),
});

export type FitOut = z.infer<typeof schema>;

export function build(i: FitInput): string {
  const must = i.mustHave?.length ? i.mustHave.map(m => `"${m}"`).join("; ") : "";
  const prefer = i.prefer?.length ? i.prefer.map(m => `"${m}"`).join("; ") : "";
  return `User: ${i.aboutA || "unknown"}. Goal: ${i.intent}.
Score each person 0-1 on how well contacting them advances the goal.
Consider: decision power for this goal, fit with the user's level,
likelihood they respond to someone like the user.
Score the person's OWN role: can they themselves say yes to, hire for, buy or
deliver what the goal asks? Someone only mentioned next to such a person (a guest,
customer, fan, interviewee or employee of theirs) scores at most 0.3.
A person with "named": true is the one the goal asks for by name: they ARE the goal,
not a way to someone else. Score whether this is that person, in that role, now;
if so, score at least 0.85, however senior or busy they are.${must ? `
MUST-HAVES (hard constraints): ${must}.
A person who violates a must-have (by their role, org, quote or what is widely known
about their org) scores at most 0.3, and "violates" is that must-have, word for word,
named in the reason too. Otherwise "violates" is null. If you can't tell whether
they meet one, score at most 0.6.` : ""}${prefer ? `
PREFERENCES (soft signals, not requirements): ${prefer}.
A person who clearly matches one scores 0.1 to 0.2 higher. Not matching one, or
not being able to tell, never lowers the score, never caps it and is never a "violates".` : ""}
"date" is when the source was published, when known${i.year ? `; it is ${i.year} now` : ""}. Prefer
people whose role is current. When the source is dated more than 3 years ago, or it says
the person left the org (a former role, "previously at", "before moving on"), "outdated"
names it in a few words ("source from 2019", "left Acme in 2023") and the score is at most
0.5. Otherwise "outdated" is null.
If your reason names a mismatch (they serve much bigger clients, a different field
or level), the score reflects it: at most 0.5.
Return JSON {"scores":[{"id","fit","reason","violates","outdated"}]}; reason <= 15 words.
PEOPLE: ${JSON.stringify(i.people)}`;
}

export const fitPrompt = { build, schema };
