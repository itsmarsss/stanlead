// Step 2 target-spec prompt (dev/docs/05-pipeline.md § Step 2), strong model.
import { z } from "zod";
import type { Goal, Offer } from "../types";

// offers and audience come from A's Stan Store (D43); without them the prompt is unchanged.
export type SpecInput = { aboutA: string; goal: Goal; offers?: Offer[]; audience?: string };

export const system = "You plan who someone should contact to reach a goal.";

export const schema = z.object({
  namedTargets: z.array(z.object({ name: z.string(), org: z.string().nullish(), why: z.string() })),
  roles: z.array(z.string()),
  orgTypes: z.array(z.string()),
  exampleOrgs: z.array(z.string()),
  queries: z.array(z.string()),
  mustHave: z.array(z.string()),
  ties: z.array(z.string()).nullish(),
  prefer: z.array(z.string()).nullish(),
  why: z.string(),
});

export type SpecOut = z.infer<typeof schema>;

export function build(i: SpecInput): string {
  return `About the user: ${i.aboutA || "unknown"}
Goal: ${i.goal.intent} (domain: ${i.goal.domain || "unknown"}; constraints: ${i.goal.constraints.join("; ") || "none"})
${sells(i)}
Return JSON:
{
  "namedTargets": [people the goal names explicitly: {"name","org","why"}],
  "roles": [3-5 job titles of people who can say yes to this goal],
  "orgTypes": [2-4 kinds of organisation],
  "exampleOrgs": [5-10 real organisations that fit, favouring mid-size ones that
                  work with people at the user's level],
  "queries": [6-10 web search queries that surface NAMED people in those roles at
              those orgs: team pages, "head of X at Y", interviews, press releases,
              whatever pages this field uses to name people. Include 2 of the form
              site:linkedin.com/in "<role>" "<org>"],
  "mustHave": [0-3 short hard constraints the goal or the user states or clearly
               implies: location, field, kind of person or org. e.g. "based in
               Canada", "works on indie games", "hosts a podcast". Never the user's
               own audience, customers or clients. [] if none],${i.offers?.length || i.audience ? `
  "prefer": [0-3 short soft signals that make a person a better fit without being
             required, e.g. "customers include women over 40". [] if none],` : ""}
  "ties": [2 short search phrases, words joined with OR, for the public pages in
           this field that show who worked with whom. e.g. for hiring an agency:
           "case study" OR client; for research: coauthor OR lab; for creators:
           podcast OR panel OR collab],
  "why": "one sentence"
}
Rules:
- Prefer the person who makes the decision over an executive far above it.
- If the goal names a person, put them in namedTargets AND add queries for 1-2
  reachable people who decide for them (producer, guest booker, partnerships lead,
  chief of staff).
- Never invent people. Queries must be specific enough to return names.
- Organisation names are bare names, exactly as the org writes it: no notes,
  locations or comments in brackets. Leave out an org rather than annotate it.${i.offers?.length || i.audience ? SELLS_RULE : ""}`;
}

function sells(i: SpecInput): string {
  const offers = (i.offers ?? []).map(o => `${o.title} (${o.kind}${o.price ? `, ${o.price}` : ""})`).join("; ");
  return `${offers ? `What they sell (their Stan Store): ${offers}\n` : ""}${i.audience ? `Who it is for: ${i.audience}\n` : ""}`;
}

// A's audience is a preference, never a must-have (D44 follow-up 2): live, "customers include
// women founders and entrepreneurs" (a coach's own clients) capped every skincare candidate at 0.3.
const SELLS_RULE = `
- Use what they sell and who it is for to shape the plan: for a brand deal, brands
  whose customers match that audience and price point; for a podcast, shows whose
  listeners match; for a collab, creators with the same audience. That audience
  match goes in "prefer" (e.g. "customers include women over 40"), NEVER in
  mustHave: a good target whose customers differ is still a good target.`;

export const specPrompt = { build, schema, system };
