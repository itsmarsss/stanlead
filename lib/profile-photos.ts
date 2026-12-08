// LinkedIn profile photos from search results (D62 follow-up). Exa returns a result's image with
// it; for someone's own profile result (linkedin.com/in/<slug>) that's their profile photo on
// media.licdn.com. The server never requests a LinkedIn page (rule 6): this is search-result
// metadata only, and the browser loads the url (Avatar, no-referrer). Post results carry other
// people's images, so only /in/ profile urls with a real profile-photo url count. Pure, in memory.
import { liPhotoUrl } from "./li-photo";

const MAX = 5_000;
const photos = new Map<string, string>();

/** "linkedin.com/in/johnghu" for any form of that profile url, else undefined. */
export function profileSlug(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (!/(^|\.)linkedin\.com$/i.test(u.hostname)) return undefined;
    const m = u.pathname.match(/^\/in\/([^/?#]+)\/?$/i);
    return m ? `linkedin.com/in/${decodeURIComponent(m[1]).toLowerCase()}` : undefined;
  } catch { return undefined; }
}

/** The photo to keep for this result, or undefined: own profile url plus a LinkedIn profile-photo url. */
export function profilePhoto(url: string, image?: string | null): string | undefined {
  if (!profileSlug(url)) return undefined;
  const photo = liPhotoUrl(image);
  return photo && /profile-displayphoto/i.test(photo) ? photo : undefined;
}

export function rememberProfilePhoto(url: string, image?: string | null): void {
  const photo = profilePhoto(url, image);
  const slug = profileSlug(url);
  if (!photo || !slug) return;
  if (photos.size >= MAX) photos.delete(photos.keys().next().value!);
  photos.set(slug, photo);
}

export function profilePhotoFor(url?: string): string | undefined {
  const slug = url ? profileSlug(url) : undefined;
  return slug ? photos.get(slug) : undefined;
}
