// A's handles and booking link from URLs (dev/docs/05-pipeline.md § Step 1). Pure: code, not
// the LLM, decides which handles are A's, so A can be recognised on pages later.

export const LINK_IN_BIO_DOMAINS = ["stan.store", "linktr.ee", "beacons.ai", "bio.link", "lnk.bio", "solo.to", "hoo.be"];

const RESERVED = new Set(["p", "reel", "reels", "explore", "watch", "channel", "c", "user", "home", "share", "intent", "hashtag"]);
const HANDLE = /^[a-z0-9._-]{1,40}$/i;

type Pattern = { domain: string; at: boolean };   // at = the handle is written with a leading "@" in the path

// instagram.com/<h>, tiktok.com/@<h>, youtube.com/@<h>, x.com/<h>, twitter.com/<h>, threads.net/@<h>,
// twitch.tv/<h>, github.com/<h>, stan.store/<h>, linktr.ee/<h>; <h>.substack.com is handled separately.
const PATTERNS: Pattern[] = [
  { domain: "instagram.com", at: false },
  { domain: "tiktok.com", at: true },
  { domain: "youtube.com", at: true },
  { domain: "x.com", at: false },
  { domain: "twitter.com", at: false },
  { domain: "threads.net", at: true },
  { domain: "twitch.tv", at: false },
  { domain: "github.com", at: false },
  { domain: "stan.store", at: false },
  { domain: "linktr.ee", at: false },
];

function parse(url: string): URL | null {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch { return null; }
}

// "www.", "m." and "mobile." are the same site.
const bareHost = (u: URL) => u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");

export function isLinkInBio(url: string): boolean {
  const u = parse(url);
  return !!u && LINK_IN_BIO_DOMAINS.includes(bareHost(u));
}

/** "@h" for a profile URL on a known platform, else null. Query strings and trailing slashes are ignored. */
export function handleFromUrl(url: string): string | null {
  const u = parse(url);
  if (!u) return null;
  const host = bareHost(u);
  const sub = host.match(/^([a-z0-9-]+)\.substack\.com$/);
  if (sub) return sub[1] === "www" ? null : "@" + sub[1].toLowerCase();
  const p = PATTERNS.find(x => x.domain === host);
  if (!p) return null;
  const first = u.pathname.split("/").filter(Boolean)[0];
  if (!first) return null;
  let h = decodeURIComponent(first);
  if (p.at) {
    if (!h.startsWith("@")) return null;
    h = h.slice(1);
  }
  if (RESERVED.has(h.toLowerCase()) || !HANDLE.test(h)) return null;
  return "@" + h.toLowerCase();
}

export function handlesFromUrls(urls: string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    const h = handleFromUrl(url);
    if (h && !out.includes(h)) out.push(h);
  }
  return out;
}

/**
 * The "Book a call" link: A's first stan.store/<h>, else the first calendly.com or cal.com link,
 * else undefined. Pass only A's own URLs (their links and their link-in-bio pages' links), never
 * links found on other people's pages.
 */
export function pickBookingUrl(ownUrls: string[]): string | undefined {
  for (const url of ownUrls) {
    const u = parse(url);
    if (u && bareHost(u) === "stan.store" && handleFromUrl(url)) return `https://stan.store/${handleFromUrl(url)!.slice(1)}`;
  }
  for (const url of ownUrls) {
    const u = parse(url);
    if (u && (bareHost(u) === "calendly.com" || bareHost(u) === "cal.com") && u.pathname.split("/").filter(Boolean).length) {
      return `https://${bareHost(u)}${u.pathname.replace(/\/+$/, "")}`;
    }
  }
  return undefined;
}
