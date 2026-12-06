// Path explanations (dev/docs/05-pipeline.md § Step 6 → Explanations, D38), strong model, one call
// for the top 5 paths. Names both people on every link, uses the link's relation as the verb and
// ends on the weakest link, which the UI also shows as "Weakest link".
import { z } from "zod";

export type WhyNode = { name: string; role: string | null; org: string | null };
export type WhyPath = {
  pathId: string; kind: "known" | "direct" | "company";
  nodes: WhyNode[];
  edges: { between: [string, string]; relation: string; verb?: string; quote: string }[];
  orgEvidence: string | null;
  sharedContext: string | null;
  weakest?: string;                 // the path's weakest-link label, e.g. "Jordan → Maya: collaborated (creatorweek.com)"
};

// Plain-English verbs for the edge relations, read as "{between[0]} {verb} {between[1]}".
export const RELATION_VERB: Record<string, string> = {
  cofounded: "co-founded a company with", worked_with: "worked with", same_team: "is on the same team as",
  hosted: "hosted", guest_of: "was a guest of", coauthored: "co-authored with", sponsored: "sponsored",
  collaborated: "collaborated with", invested_in: "invested in", mentored: "mentored", other: "is publicly linked to",
};

export const schema = z.object({
  why: z.array(z.object({ pathId: z.string(), text: z.string() })),
});

export type WhyOut = z.infer<typeof schema>;

export function build(paths: WhyPath[]): string {
  return `For each path, write one or two sentences (<= 40 words in all) explaining why it is a good
way to reach the last person. Use ONLY the facts given (evidence quotes, shared context,
org evidence). Do not add facts.
"You" is the user, who personally knows the second person in "nodes" (they said so): say
"you know {name}" plus the shared context if there is one.
For every edge, name both people in its "between" and use its "verb" ("Jordan Park collaborated
with Maya Lee on a Creator Week panel"). Each edge connects exactly those two people;
never say the user worked or collaborated with anyone unless an edge between "You" and them says so.
For a company path, say both work at the org; never call it a personal link.
End with the weakest link in one clause, from "weakest", in plain words ("; the thinnest link is
Jordan and Maya's single panel").
Plain words only: never write "org evidence", "edge", "route", "direct", "path", "ring", "orbit".
Return JSON {"why":[{"pathId","text"}]}
PATHS: ${JSON.stringify(paths)}`;
}

export const whyPrompt = { build, schema };
