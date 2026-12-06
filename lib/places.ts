// Shared places (dev/docs/05-pipeline.md § Step 4 → Shared places, D39, #54 Idea 2). An event,
// org, school, show or campaign that both A and someone in the orbit took part in is common
// ground even with no shared person. The model only proposes places with a quote; this module
// decides, in code, whether the quote backs the place and whether two places are the same.
// No model ever decides that two places match. Pure: no network or database.
import { normOrg } from "./people";
import type { Place, PlaceType } from "./types";
import { escapeRe, findName, firstPersonByAuthor, norm, textByline, tok, verifyQuote, type NameRef } from "./verify";

export const PLACE_TYPES = ["event", "org", "school", "show", "campaign"] as const satisfies readonly PlaceType[];
export const PLACE_JACCARD = 0.8;    // fuzzy matches only at or above this token overlap
export const PLACE_NEAR = 600;       // the person must be named this close to the quote (as acceptEdge)

// One generic word is never a place on its own: "Podcast" on two pages isn't common ground.
const GENERIC = new Set(["event", "events", "panel", "podcast", "show", "conference", "summit", "team", "company",
  "school", "university", "campaign", "workshop", "meetup", "webinar", "festival", "award", "awards", "the"]);

export const toPlaceType = (t: string): PlaceType | null => ((PLACE_TYPES as readonly string[]).includes(t) ? t as PlaceType : null);

// "CreatorWeek" and "Creator Week" are the same words: split camel case before lowercasing.
const words = (s: string) => tok(norm(s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d)/g, "$1 $2")));

/** Organisations and schools via normOrg; events, shows and campaigns as lowercase words, keeping the year. */
export function placeKey(name: string, type: PlaceType): string {
  return type === "org" || type === "school" ? normOrg(name.replace(/([a-z])([A-Z])/g, "$1 $2")) : words(name).join(" ");
}

const squash = (s: string) => s.replace(/[^a-z0-9]/g, "");
const isYear = (w: string) => /^(19|20)\d\d$/.test(w);
const family = (t: PlaceType) => (t === "org" || t === "school" ? "institution" : "happening");

/** A name specific enough to be a place: not empty, not one generic word. */
export function specificPlace(name: string, type: PlaceType): boolean {
  const k = placeKey(name, type).split(" ").filter(Boolean);
  return k.length > 0 && !(k.length === 1 && GENERIC.has(k[0])) && squash(k.join("")).length >= 3;
}

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a), B = new Set(b);
  if (!A.size && !B.size) return 0;
  let hit = 0;
  for (const x of A) if (B.has(x)) hit++;
  return hit / (A.size + B.size - hit);
}

/**
 * Same place? Same family (an org or school never matches an event), the same year when both
 * name one, then the same words (spaces ignored: "CreatorWeek 2025" = "Creator Week 2025") or
 * token Jaccard ≥ 0.8. "Creator Week 2023" never matches "Creator Week 2025".
 */
export function samePlace(a: Pick<Place, "name" | "type">, b: Pick<Place, "name" | "type">): boolean {
  if (family(a.type) !== family(b.type)) return false;
  if (a.type === "school" || b.type === "school") {
    const sa = schoolOf(a.name), sb = schoolOf(b.name);
    if (sa && sa === sb) return true;
  }
  const ka = placeKey(a.name, a.type).split(" ").filter(Boolean), kb = placeKey(b.name, b.type).split(" ").filter(Boolean);
  if (!ka.length || !kb.length) return false;
  const ya = ka.filter(isYear), yb = kb.filter(isYear);
  if (ya.length && yb.length && !ya.some(y => yb.includes(y))) return false;
  if (squash(ka.join("")) === squash(kb.join(""))) return true;
  return jaccard(ka, kb) >= PLACE_JACCARD;
}

/**
 * Where a proposed place's quote is on the page, or -1. The quote must pass verifyQuote (the
 * same check as edges, unchanged) and must itself name the place (its words, spaces ignored).
 * A year in the name may sit just outside the quote (D39 follow-up: "XP Game Summit 2025" from
 * a heading, "I met Jerome at XP Game Summit" in the text), but only within PLACE_NEAR of it; a
 * year that isn't there drops the place, since the year is what tells 2023 from 2025.
 */
export function placeOnPage(p: { name: string; type: PlaceType; quote: string }, pageText: string): number {
  if (!specificPlace(p.name, p.type)) return -1;
  const v = verifyQuote(p.quote, pageText);
  if (!v.ok) return -1;
  const key = placeKey(p.name, p.type).split(" ").filter(Boolean);
  const quoted = squash(words(p.quote).join(""));
  if (squash(key.join("")) && quoted.includes(squash(key.join("")))) return v.at!;
  const rest = key.filter(w => !isYear(w));
  if (!rest.length || rest.length === key.length || !specificPlace(rest.join(" "), p.type) || !quoted.includes(squash(rest.join("")))) return -1;
  const near = norm(pageText).slice(Math.max(0, v.at! - PLACE_NEAR), v.at! + norm(p.quote).length + PLACE_NEAR);
  return key.filter(isYear).every(y => new RegExp(`(^|[^0-9])${y}([^0-9]|$)`).test(near)) ? v.at! : -1;
}

/**
 * Is this place theirs? They are named within PLACE_NEAR characters of the quote (at), or the
 * page opens with their byline (textByline) and the quote's sentence is in the first person
 * with no other voice (D42's rule, applied to places: "I met Jerome Labelle at XP Game Summit"
 * under "Mike Arnone / June 2, 2026"). Text only, so the eval re-derives it.
 */
export function placeIsTheirs(who: NameRef, pageText: string, at: number): boolean {
  const pos = findName(who.name, who.aliases, pageText, at);
  if (pos >= 0 && Math.abs(pos - at) <= PLACE_NEAR) return true;
  return textByline(who, pageText) && firstPersonByAuthor(sentenceAt(norm(pageText), at));
}

// The sentence of normalised text that contains position `at`.
function sentenceAt(p: string, at: number): string {
  const before = p.slice(0, at + 1).search(/[.!?]\s[^.!?]*$/);
  const start = before >= 0 ? before + 2 : 0;
  const end = p.slice(at).search(/[.!?](\s|$)/);
  return p.slice(start, end >= 0 ? at + end + 1 : p.length);
}

/**
 * A's places that match one of theirs, one pair per A place (A's place first, then theirs).
 * A's places from a public page come before those from A's own words (fromProfile), so a
 * checked page is the A side whenever there is one. A school of A's also matches any place of
 * theirs whose quote names that school (schoolOnTheirSide): the workshop "with the Working
 * Centre in Waterloo" is common ground for a Waterloo student.
 */
export function sharedPlaces(aPlaces: Place[], theirs: Place[]): { a: Place; their: Place }[] {
  const out: { a: Place; their: Place }[] = [];
  const ordered = [...aPlaces.filter(p => !p.fromProfile), ...aPlaces.filter(p => p.fromProfile)];
  for (const a of ordered) {
    if (out.some(o => samePlace(o.a, a))) continue;
    const their = theirs.find(t => samePlace(a, t)) ?? schoolOnTheirSide(a, theirs);
    if (their) out.push({ a, their });
  }
  return out;
}

// ---- Schools named in a quote (D39 follow-up 2) ----

/**
 * The schools code knows by their other names, each name as it may be written. Small and
 * explicit: a school outside this table matches only by normOrg. A bare city name is listed
 * only for Waterloo, where the university is what the city is known for in tech; "Toronto" or
 * "Western" alone names a city, an office or a direction far more often than a school.
 */
export const SCHOOL_ALIASES: Record<string, string[]> = {
  "University of Waterloo": ["University of Waterloo", "UWaterloo", "Waterloo"],
  "University of Toronto": ["University of Toronto", "UofT", "U of T", "UToronto"],
  "McGill University": ["McGill University", "McGill"],
  "University of British Columbia": ["University of British Columbia", "UBC"],
  "Western University": ["Western University", "University of Western Ontario", "UWO"],
};

const SCHOOL_RES = Object.entries(SCHOOL_ALIASES).flatMap(([school, names]) => names.map(n => ({
  school, re: new RegExp(`(^|[^\\p{L}\\p{N}])(${n.split(" ").map(escapeRe).join("\\s+")})(?=[^\\p{L}\\p{N}]|$)`, "iu"),
}))).sort((x, y) => y.re.source.length - x.re.source.length);

/** The table's school a text names, with the words as written there ("Waterloo"), or null. */
export function schoolIn(text: string): { school: string; said: string } | null {
  for (const { school, re } of SCHOOL_RES) {
    const m = re.exec(text);
    if (m) return { school, said: m[2].replace(/\s+/g, " ") };
  }
  return null;
}

/** The table's school a school name is ("Waterloo", "UWaterloo" → "University of Waterloo"), or null. */
export const schoolOf = (name: string): string | null => schoolIn(name)?.school ?? null;

// Their side of a school match: one of their checked places whose quote names A's school. The
// place keeps their quote and page, and is named with the words the quote uses, so it passes
// placeOnPage on that page again (the eval's checkPlaces re-derives it).
function schoolOnTheirSide(a: Place, theirs: Place[]): Place | undefined {
  const school = a.type === "school" ? schoolOf(a.name) : null;
  if (!school) return undefined;
  for (const t of theirs) {
    const m = schoolIn(t.quote);
    if (m?.school === school) return { name: m.said, type: "school", quote: t.quote, url: t.url };
  }
  return undefined;
}
