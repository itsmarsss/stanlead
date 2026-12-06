// The People tab's pure parts (the web app's /people, D57, mirrored by hand: the extension has no
// access to the app's lib/). Tested in Node.
import { safeHref } from "../chat/model";

export type Closeness = 1 | 2 | 3;
export interface CrmEvidence { url: string; quote: string; at: number; via: string }
export interface CrmNudge { kind: string; text: string; url: string; at: number }
export interface CrmPerson {
  personKey: string; name: string; org?: string; headline?: string; closeness?: Closeness; wantToMeet: boolean;
  note?: string; tags: string[]; source: string; urls: string[]; handles: string[]; firstSeen: number; lastSeen: number;
  evidence: CrmEvidence[]; nudges: CrmNudge[]; suggested?: boolean; lastContact?: number;
  /** A LinkedIn photo, when the server has one (either spelling). */
  photo?: string; photo_url?: string; photoUrl?: string;
}
export interface Patch { note?: string | null; tags?: string[]; closeness?: Closeness | null; wantToMeet?: boolean; contacted?: boolean }
export interface LiStatus { people: Record<"1" | "2" | "3", number>; links: number; lastSync?: number; jobs?: { label: string }[] }

export const CLOSENESS_LABEL: Record<Closeness, string> = { 1: "Know a bit", 2: "Know", 3: "Know well" };
export const SOURCE_LABEL: Record<string, string> = {
  tap: "Tapped in a run", text: "Text StanLead", import: "Imported", save: "Saved", scout: "Scout", smart: "Smart Scout", linkedin: "LinkedIn",
};

/** Someone she wants to meet, or a person StanLead found for her and she hasn't confirmed. */
export const isLead = (p: CrmPerson) => p.wantToMeet || (!!p.suggested && !p.closeness);

/** Suggested first (they need her answer), then the newest. */
export const sortLeads = (leads: CrmPerson[]) => [...leads].sort((a, b) => Number(!!b.suggested) - Number(!!a.suggested) || b.lastSeen - a.lastSeen);

const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

export type CloseFilter = "any" | "1" | "2" | "3" | "none";

/** Every word of `q` in the name, org, headline, note or tags; then the closeness filter. */
export function filterNetwork(people: CrmPerson[], q: string, closeness: CloseFilter = "any"): CrmPerson[] {
  const words = normName(q).split(" ").filter(Boolean);
  return people.filter(p => {
    if (closeness === "none" ? !!p.closeness : closeness !== "any" && String(p.closeness ?? "") !== closeness) return false;
    if (!words.length) return true;
    const hay = normName([p.name, p.org, p.headline, p.note, ...p.tags].filter(Boolean).join(" "));
    return words.every(w => hay.includes(w));
  });
}

/** "tag one, tag two" → ["tag one", "tag two"] (trimmed, deduplicated, ≤ 20 of ≤ 40 characters). */
export function parseTags(s: string): string[] {
  const seen = new Set<string>();
  return s.split(",").map(t => t.trim().slice(0, 40)).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, 20);
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("") || "?";

/** Headline, plus the org when the headline doesn't already say it. */
export const roleLine = (p: CrmPerson) => [p.headline, p.org && !p.headline?.includes(p.org) ? p.org : undefined].filter(Boolean).join(" · ");

/** Their photo, only when it's an http(s) URL. */
export const photoOf = (p: CrmPerson) => safeHref(p.photo ?? p.photo_url ?? p.photoUrl);

/** The first http(s) page StanLead has for them. */
export const sourceOf = (p: CrmPerson) => p.urls.map(u => safeHref(u)).find(Boolean);

/** "today", "yesterday", "3 days ago", "Nov 12". */
export function ago(t: number, now = Date.now()): string {
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

/** A receipt link opens the source scrolled to the quote (a Chrome text fragment, first 8 words). */
export function receiptUrl(url: string, quote: string): string {
  const start = quote.replace(/\s+/g, " ").trim().split(" ").slice(0, 8).join(" ").replace(/[.,;:!?]+$/, "");
  const enc = (s: string) => encodeURIComponent(s).replace(/-/g, "%2D");
  return `${url.split("#")[0]}#:~:text=${enc(start)}`;
}

export const viaLabel = (via: string) => (via === "save" ? "you saved" : via === "linkedin" ? "your LinkedIn" : via === "run" ? "a run" : "StanLead found");

/** The Network line's counts. */
export function stats(people: CrmPerson[], li: LiStatus | null): string[] {
  const out = [`${people.length} ${people.length === 1 ? "person" : "people"}`, `${people.filter(p => p.closeness).length} you know`];
  if (li && (li.people["1"] > 0 || li.people["2"] > 0)) out.push(`LinkedIn: ${li.people["1"]} connections, ${li.people["2"]} one step away`);
  return out;
}
