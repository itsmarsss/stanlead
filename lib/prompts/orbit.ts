// Orbit extraction prompt (dev/docs/05-pipeline.md § Step 4 → Orbit extraction prompt), fast
// model, one call per page per focal person. The A side (#14) uses it with allowOrgRing: false.
import { z } from "zod";
import type { Relation } from "../types";

export const RELATIONS = ["cofounded", "worked_with", "same_team", "hosted", "guest_of", "coauthored",
  "sponsored", "collaborated", "invested_in", "mentored", "other"] as const satisfies readonly Relation[];

export type Focal = { name: string; headline?: string; org?: string; aliases: string[]; handles: string[] };
export type OrbitInput = { focal: Focal; allowOrgRing: boolean; url: string; date: string; text: string };

export const schema = z.object({
  people: z.array(z.object({
    name: z.string(),
    handle: z.string().nullish(),
    role: z.string().nullish(),
    org: z.string().nullish(),
    ring: z.enum(["linked", "org"]),
    relation: z.string(),     // checked in code: an unknown word becomes "other" instead of failing the page
    // D43 follow-up 2: who did a directional relation, as a word checked in code (toDirection).
    direction: z.string().nullish(),
    quote: z.string(),
  })),
  // D39: places the focal person took part in. Optional so a reply without them still parses;
  // the type word and the quote are checked in code (lib/places.ts), never trusted.
  places: z.array(z.object({ name: z.string(), type: z.string(), quote: z.string() })).nullish(),
});

export type OrbitOut = z.infer<typeof schema>;

export const toRelation = (r: string): Relation => ((RELATIONS as readonly string[]).includes(r) ? r as Relation : "other");

// Relations with a doer and a receiver (live round 4: 6 of 8 hosted edges were stored backwards,
// because code read every relation as "focal did it to the other person").
export const DIRECTED: readonly Relation[] = ["hosted", "guest_of", "invested_in", "mentored", "sponsored"];
export type Direction = "focal_to_other" | "other_to_focal";
export const toDirection = (d?: string | null): Direction | undefined =>
  d === "focal_to_other" || d === "other_to_focal" ? d : undefined;

export function orgRingRule(focal: Focal, allowOrgRing: boolean): string {
  return allowOrgRing
    ? `Use relation same_team only if the page says they work on the same team as ${focal.name}; otherwise other.`
    : `Do not return any "org" entries.`;
}

// Team, people and lab-member lists (live, Dec 6: Tiller's /company gave 9 "linked" roster
// lines, a lab page gave the quote "Dr."). A roster line proves a colleague, not a link.
export function teamRule(focal: Focal, allowOrgRing: boolean): string {
  const list = `- On a team, people, staff or lab-members list, a name with a role is not a relationship with
  ${focal.name}: never return it as "linked" unless a sentence says they worked with ${focal.name}.`;
  return allowOrgRing
    ? `${list}
  Return each listed person as "org", with the quote copied as the page writes their line: the
  full name and role ("Jane Roe, Head of Design"), never the name or a title alone.`
    : list;
}

export function build(i: OrbitInput): string {
  const f = i.focal;
  const also = [...f.aliases, ...f.handles].filter(Boolean);
  return `You find people connected to ${f.name} (${f.headline || f.org || "no headline"}) on one web page.
${f.name} may appear as: ${also.length ? also.join(", ") : "no other names"}.

Return JSON:
{"people":[{
  "name": "Full Name",
  "handle": "@handle if the page shows one, else null",
  "role": "their role if stated, else null",
  "org": "their organisation if stated, else null",
  "ring": "linked" | "org",
  "relation": "cofounded|worked_with|same_team|hosted|guest_of|coauthored|
               sponsored|collaborated|invested_in|mentored|other",
  "direction": "focal_to_other" | "other_to_focal" | null,
  "quote": "the whole sentence that proves it, at least 8 words, as it appears on the page (on a list: the whole line)"
}],
"places":[{
  "name": "Creator Week 2025",
  "type": "event|org|school|show|campaign",
  "quote": "the exact sentence from the page that names this place, copied verbatim"
}]}

- "linked": the page states a direct relationship between this person and
  ${f.name}: worked together, co-founded, hired or was hired by, client or
  vendor, invested in, co-authored, hosted or interviewed, spoke at the same
  event, ran a project or campaign together.
- "org": the page only shows this person works at ${f.org || "their organisation"} (e.g. a team page).
  ${orgRingRule(f, i.allowOrgRing)}
- On a case study, client list or partner page, the people named as working with
  ${f.name} on it count as "linked" (relation worked_with / collaborated).
- On a podcast, interview or event page, the host or interviewer of ${f.name} (or the guest
  ${f.name} hosted) counts as "linked" (relation hosted / guest_of); co-guests and co-panelists
  count as "linked" with relation other.
- "relation" is what the quote itself says, never what the page is about (D50 follow-up):
  * hosted / guest_of: the quote says one hosted, interviewed or had the other on a show, podcast,
    stream or episode ("Jane Roe sits down with…", "my guest this week, Sam Lee"). A future-tense
    announcement ("every week, Sam Lee will share the news"), a newsletter or masthead naming a
    contributor, or a show's description is not hosting.
  * collaborated: the quote says they made, built, wrote, filmed or launched something together.
    Speaking at or attending the same event, appearing in the same recap or list, or being tagged
    in one post is not collaboration.
  * worked_with: the quote says they worked together, or on the same project or client.
  * If the quote doesn't say it, use other.
- "direction" says who did a directional relation (hosted, guest_of, invested_in, mentored,
  sponsored): "focal_to_other" when ${f.name} did it to this person, "other_to_focal" when this
  person did it to ${f.name}. Read it from the page, never from whose page it is:
  * this person hosted or interviewed ${f.name} ("your host, Jane Roe"; "Jane Roe sits down with
    ${f.name}"): relation "hosted", direction "other_to_focal".
  * ${f.name} hosted or interviewed this person: relation "hosted", direction "focal_to_other".
  * this person invested in, mentored or sponsored ${f.name}: direction "other_to_focal".
  null for every other relation.
- A "linked" quote is a whole sentence of at least 8 words, copied verbatim, that contains the
  other person's full name. Never a fragment, a job title or an honorific alone ("Dr.").
  It should be the sentence closest to where ${f.name} is named (a code check requires both
  names within a few sentences of it). Never use a sentence that only says "my guest" or
  "our team" without the name.
- If the page is ${f.name}'s own post, profile or article, a sentence where ${f.name} speaks in
  the first person ("I", "my", "we") and names the other person in full counts: "Thank you to
  Jane Roe for having me on the show". A first-person sentence by anyone else never counts.
${teamRule(f, i.allowOrgRing)}
- Full names only. A first name plus a handle is fine for creators.
- Never infer a relationship from two names appearing on the same page.
- "places": named events (with the year when the page gives one), organisations, schools,
  shows or podcasts, and campaigns the page says ${f.name} took part in: spoke at, attended,
  worked at, studied at, appeared on, hosts, ran. Use the name as the page writes it. Never a
  generic word alone ("a panel", "the podcast"). Look for them on every page, also when no
  person qualifies. The quote is one sentence that names the place itself, and either:
  * names ${f.name} too, or sits right next to where ${f.name} is named
    ("Every week, Jane Roe hosts Glow Talk"; "Speakers: Jane Roe" beside "Glow Summit 2025"), or
  * on ${f.name}'s own post, profile or site, is ${f.name} speaking in the first person
    ("I met Sam Lee at XP Game Summit"; "My work has taken me from EA to Jagex").
- Return {"people": [], "places": []} if nothing qualifies.
PAGE (${i.url}, published ${i.date || "unknown"}):
${i.text}`;
}

export const orbitPrompt = { build, schema };
