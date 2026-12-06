// Path explanations (dev/docs/05-pipeline.md § Step 6 → Explanations, D38), strong model, one call
// for the top 5 paths. Names both people on every link, uses the link's relation as the verb and
// ends on the weakest link (the UI also shows it as "Weakest link"), in one of three phrasings or
// not at all (round five, weakEnding). Each link is given as one
// sentence in the right direction (orientLinks); lib/messages.lint.ts whyInverted checks the text.
import { z } from "zod";
import { BIG_ORG } from "../messages.lint";

export type WhyNode = { name: string; role: string | null; org: string | null };
export type WhyPath = {
  pathId: string; kind: "known" | "direct" | "company" | "chain";
  nodes: WhyNode[];
  edges: { between: [string, string]; relation: string; verb?: string; quote: string }[];
  orgEvidence: string | null;
  sharedContext: string | null;
  weakest?: string;                 // the path's weakest-link label, e.g. "Jordan → Maya: collaborated (creatorweek.com)"
  weakOrg?: true;                   // D46: a company path through a very large org (step 6 sets it)
  stale?: { kind: string; reason: string };   // D47: the last person's own latest post says they may have moved on
};

// Round five: "the thinnest link is …" closed 10 of 10 whys. Each path gets one of these, picked
// by a hash of its id, or none: a one-hop path has no link to call weak, and a plain company
// path's why already says the two only share an employer.
export const WEAK_ENDINGS = [
  `"; the weak spot is …" (e.g. "; the weak spot is that Jordan and Maya share a single panel")`,
  `"; it rests most on …" (e.g. "; it rests most on one panel Jordan and Maya shared")`,
  `"; the least certain part is …" (e.g. "; the least certain part is how well Jordan knows Maya")`,
];

/** FNV-1a: the same path always gets the same ending. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

/** How a path's why ends: one of WEAK_ENDINGS, or null for no weakest-link clause. */
export function weakEnding(p: Pick<WhyPath, "pathId" | "kind" | "nodes" | "weakest" | "weakOrg">): string | null {
  if (p.kind === "known" || p.nodes.length <= 2 || !p.weakest) return null;
  if (p.kind === "company" && !p.weakOrg) return null;
  return WEAK_ENDINGS[hash(p.pathId) % WEAK_ENDINGS.length];
}

// Round five: "cocokind is a large organisation" for a small brand. "Large" only when the org's
// name says so (a university, a hospital…); a company path that is weak for another reason
// (many people seen there) reads "maybe on different teams".
const LARGE = /,?\s*a (?:very )?large organi[sz]ation\b/i;
export const LARGE_WORDS = /\b(large|big|huge|massive|giant|sprawling) (organi[sz]ation|org|company|employer|institution)\b/i;

/** The weakest-link label as the model may tell it: no "large organisation" unless the org's name says so. */
export function weakestFor(p: Pick<WhyPath, "nodes" | "weakest" | "weakOrg">, bigOrgName: (org: string) => boolean): string | undefined {
  if (!p.weakest || !LARGE.test(p.weakest)) return p.weakest;
  const org = p.nodes.at(-1)?.org ?? p.nodes[1]?.org ?? "";
  if (p.weakOrg && bigOrgName(org)) return p.weakest;
  return p.weakest.replace(LARGE, p.weakOrg ? ", maybe on different teams" : "");
}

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
A "chain" path has four people: you know the second; the second is linked to the third by an edge
(or a shared org); the third is linked to the last. Tell each link in order, each with its own
"says" and both names ("You know Nikolai; Nikolai co-authored with Priya; Priya worked with
Lorinda"). Never say the second person knows, met or worked with the last one: only the third does.
A path with "stale" ends at someone whose own latest post says they may have moved on ("reason"):
tell that person's role in the past tense with the reason ("Dina Lipton was Brand Manager at
Province Apothecary until November 2025"); never say they work there now, "also works at" or
"both work at". On such a company path, say the second person works at the org, where the last
person used to work. When "kind" is "stopped_segment", they may still be there: say only that,
per the reason, they stopped what the goal needs.
Never write he, she, his, her, him or hers for anyone unless an evidence quote or the shared
context uses that word for that person: repeat the name instead ("both Jennifer and Aleksandrina
work at…", never "both she and Aleksandrina").
End with the weakest link in one clause, from "weakest", in plain words, worded as that path's
"ending" shows. When a path's "ending" is "none", it has no "weakest": stop after the links, with
no clause about a weak spot or a weakest link. Never write "the thinnest link".
Call an organisation large, big or huge only when that path has "weakOrg": true and "largeOrg":
true; otherwise never describe its size ("weakOrg" alone means they may be on different teams).
Plain words only: never write "org evidence", "edge", "route", "direct", "path", "ring", "orbit".
Return JSON {"why":[{"pathId","text"}]}
PATHS: ${JSON.stringify(paths.map(p => {
    const { weakest, ...rest } = p;
    const w = weakestFor(p, org => BIG_ORG.test(org));
    const ending = weakEnding(p);
    const org = p.nodes.at(-1)?.org ?? p.nodes[1]?.org ?? "";
    return {
      ...rest,
      edges: orientLinks(p).map(l => ({ between: [l.from, l.to], relation: l.relation, verb: l.verb, says: l.says, quote: l.quote })),
      // No ending, no label: the model copied "the weak spot is" onto paths without one (live).
      ...(w && ending ? { weakest: w, ending } : { ending: "none" }),
      ...(p.weakOrg && BIG_ORG.test(org) ? { largeOrg: true } : {}),
    };
  }))}`;
}

export const whyPrompt = { build, schema };
