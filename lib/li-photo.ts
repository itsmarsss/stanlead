// LinkedIn photos (D62): her browser reads a person's own photo url off a LinkedIn page she has
// open; StanLead stores the url and her browser loads it (Avatar, no-referrer). The server never
// fetches it (rule 6). Pure, so client code and zod bodies share it.
import { z } from "zod";
import type { Person } from "./types";

export const PHOTO_MAX = 1_000;
const GHOST = /ghost|placeholder|default[-_]?avatar/i;

/** A LinkedIn member photo url (https://media.licdn.com/dms/image/…, ≤ PHOTO_MAX), else undefined. */
export function liPhotoUrl(raw: string | null | undefined): string | undefined {
  const s = (raw ?? "").trim();
  if (!s || s.length > PHOTO_MAX) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || u.host !== "media.licdn.com" || u.username || u.password || !u.pathname.startsWith("/dms/image/")) return undefined;
    return GHOST.test(u.pathname) ? undefined : u.href;
  } catch { return undefined; }
}

/** An optional photo in a request body: kept only when it is a LinkedIn member photo, otherwise dropped (never fails the body). */
export const liPhotoField = z.string().max(4_000).optional().transform(v => liPhotoUrl(v));

/**
 * A run's person takes this LinkedIn photo when they have none (their target card too, a clone).
 * True when it was set: the caller sends the person on its next event about them.
 */
export function adoptPhoto(snap: { people: Record<string, Person>; targets: { person: Person }[] }, pid: string, url: string | undefined): boolean {
  const p = snap.people[pid];
  const photo = liPhotoUrl(url);
  if (!p || !photo || p.photoUrl) return false;
  p.photoUrl = photo;
  for (const t of snap.targets) if (t.person.id === pid && !t.person.photoUrl) t.person.photoUrl = photo;
  return true;
}
