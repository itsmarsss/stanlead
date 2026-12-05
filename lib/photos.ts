// Orbit photos (#27). Pure: no network. A photo is attached only when the page names the person
// in full and one image is clearly theirs: its alt contains the full name, or (when the alt says
// nothing else) its figcaption / card text does. Anything ambiguous gets no photo: a missing face
// costs nothing, the wrong face on a chip would be an invented fact.
import type { Page, PageImage, Person } from "./types";
import { escapeRe, norm, tok } from "./verify";

// Logos, icons, spacers and tracking pixels: never a face.
const DECORATIVE = /(logo|icon|sprite|favicon|spacer|pixel|placeholder|blank|badge|banner)|\.svg$/i;
const GROUP = /\s(and|&|with)\s/i;
// A bare "Firstname Lastname" (2–3 capitalised words), used to spot texts that name two people.
const BARE_NAME = /^[A-Z][a-z'’-]+(?:\s[A-Z][a-z'’-]+){1,2}$/;
// …unless it's a job title ("Creator Partnerships Manager", "Social Lead").
const ROLE_WORD = /\b(manager|lead|head|director|producer|founder|officer|president|partners?|partnerships?|marketing|coordinator|associate|analyst|strategist|editor|engineer|designer|chief|social|brand|creator|talent|community|content|team|office|sales|communications|relations|events?|intern|advisor|consultant|specialist)\b/i;

/** The page's photo of `name`, or undefined if the page doesn't name them or no image is clearly theirs. */
export function photoFor(page: Pick<Page, "text" | "images">, name: string): string | undefined {
  const images = (page.images ?? []).filter(i => !isDecorative(i.src));
  if (!images.length || tok(norm(name)).length < 2 || !mentions(page.text, name)) return undefined;

  const byAlt = images.find(i => mentions(i.alt, name) && single(i.alt, name));
  if (byAlt) return byAlt.src;

  // Card text is weaker evidence, so it must point at exactly one image.
  const byNearby = images.filter(i => !altSaysOtherwise(i.alt, name) && mentions(i.nearbyText, name) && single(i.nearbyText, name));
  const srcs = new Set(byNearby.map(i => i.src));
  return srcs.size === 1 ? byNearby[0].src : undefined;
}

/** Sets person.photoUrl from this page if it has none yet. `name` is how the page names them. */
export function attachPhoto(person: Person | undefined, page: Pick<Page, "text" | "images">, name: string): void {
  if (!person || person.photoUrl) return;
  const src = photoFor(page, name);
  if (src) person.photoUrl = src;
}

export function isDecorative(src: string): boolean {
  try {
    return DECORATIVE.test(new URL(src).pathname);
  } catch {
    return true;
  }
}

function mentions(text: string, name: string): boolean {
  const n = norm(name);
  return !!n && new RegExp(`(^|[^a-z0-9])${escapeRe(n)}([^a-z0-9]|$)`).test(norm(text));
}

// The text is about this one person: the part that names them isn't "A and B" / "A with B",
// and no other part is someone else's bare name.
function single(text: string, name: string): boolean {
  const parts = text.split(/\s[·|•—–-]\s|,\s|;\s|\n/).map(s => s.trim()).filter(Boolean);
  const own = parts.find(p => mentions(p, name)) ?? text;
  if (GROUP.test(own)) return false;
  return !parts.some(p => p !== own && BARE_NAME.test(p) && !ROLE_WORD.test(p) && !mentions(p, name));
}

// An alt of two or more words that doesn't name the person describes something else
// (another person, "Our office"): don't let card text override it. "Jordan" or "" is fine.
function altSaysOtherwise(alt: string, name: string): boolean {
  return tok(norm(alt)).length >= 2 && !mentions(alt, name);
}
