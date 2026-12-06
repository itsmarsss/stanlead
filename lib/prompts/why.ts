// Path explanations (dev/docs/05-pipeline.md § Step 6 → Explanations, D38), strong model, one call
// for the top 5 paths. Names both people on every link, uses the link's relation as the verb and
// ends on the weakest link, which the UI also shows as "Weakest link". Each link is given as one
// sentence in the right direction (orientLinks); lib/messages.lint.ts whyInverted checks the text.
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

// Round three: the why read "Ale … was a guest of Glen Schofield" for "Ale with Glen Schofield",
// where Ale hosts the show. The extracted relation's direction isn't reliable for hosted /
// guest_of, so the person whose role says host is the host when only one of the two is; each link
// then goes to the model as one sentence, "{from} {verb} {to}", never as a pair to reorder.
const HOST_ROLE = /\b(host|hosts|co-?host|interviewer|presenter)\b/i;
const INVERSE: Record<string, string> = { hosted: "guest_of", guest_of: "hosted" };

export type WhyLink = { from: string; relation: string; to: string; verb: string; says: string; quote: string };

/** The phrase a link must be told with: "{from} {verb} {to}". */
export const linkPhrase = (from: string, relation: string, to: string) =>
  `${from} ${RELATION_VERB[relation] ?? RELATION_VERB.other} ${to}`;

/** A path's links, each the right way round, with the phrase to use; a link stated twice (hosted + guest_of) once. */
export function orientLinks(p: Pick<WhyPath, "nodes" | "edges">): WhyLink[] {
  const role = (name: string) => p.nodes.find(n => n.name === name)?.role ?? "";
  const out: WhyLink[] = [];
  const seen = new Set<string>();
  for (const e of p.edges) {
    let [from, to] = e.between;
    if (INVERSE[e.relation]) {
      const fromHost = HOST_ROLE.test(role(from)), toHost = HOST_ROLE.test(role(to));
      const wantFromHost = e.relation === "hosted";
      if (fromHost !== toHost && fromHost !== wantFromHost) [from, to] = [to, from];
    }
    // guest_of(F, T) is hosted(T, F): the same fact.
    const key = e.relation === "guest_of" ? `hosted|${to}|${from}` : `${e.relation}|${from}|${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, relation: e.relation, to, verb: RELATION_VERB[e.relation] ?? RELATION_VERB.other, says: linkPhrase(from, e.relation, to), quote: e.quote });
  }
  return out;
}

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
Each edge reads from -> relation -> to: "between" is [from, to], and "says" is that fact as a
sentence ("Glen Schofield was a guest of Ale Penno"). Tell every edge the way its "says" puts it, with both names: keep who
did what to whom (who hosted, who was the guest) and never swap them. You may add the detail
from its quote ("Jordan Park collaborated with Maya Lee on a Creator Week panel"). Each edge
connects exactly those two people; never say the user worked or collaborated with anyone unless
an edge between "You" and them says so. State each edge once.
For a company path, say both work at the org; never call it a personal link.
Never write he, she, his, her, him or hers for anyone unless an evidence quote or the shared
context uses that word for that person: repeat the name instead ("both Jennifer and Aleksandrina
work at…", never "both she and Aleksandrina").
End with the weakest link in one clause, from "weakest", in plain words ("; the thinnest link is
Jordan and Maya's single panel").
Plain words only: never write "org evidence", "edge", "route", "direct", "path", "ring", "orbit".
Return JSON {"why":[{"pathId","text"}]}
PATHS: ${JSON.stringify(paths.map(p => ({
    ...p,
    edges: orientLinks(p).map(l => ({ between: [l.from, l.to], relation: l.relation, verb: l.verb, says: l.says, quote: l.quote })),
  })))}`;
}

export const whyPrompt = { build, schema };
