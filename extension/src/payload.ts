// Builds the one record Save sends, from what the page showed and what the user edited.
// Pure, so the popup's "What will be sent" preview is exactly the request body.
import type { Closeness, SaveBody } from "./api";
import type { MutualCard } from "./extract";

export type Choice = "well" | "bit" | "meet" | null;

export interface SaveForm {
  name: string; headline: string; org: string; url: string;
  handles: string[]; mutuals: string[]; choice: Choice; note: string; tags: string;
  /** The profile's own photo the page showed (D62), sent as read. */
  photo?: string;
}

export const CLOSENESS: Record<Exclude<Choice, null>, Closeness> = { well: 3, bit: 2, meet: null };

export function parseTags(s: string): string[] {
  const seen = new Set<string>();
  return s.split(/[,#\n]/).map(t => t.trim().replace(/\s+/g, " ")).filter(t => {
    const k = t.toLowerCase();
    if (!t || t.length > 40 || seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0, 10);
}

export function buildSaveBody(owner: string, f: SaveForm): SaveBody {
  const person: SaveBody["person"] = { name: f.name.trim(), url: f.url };
  if (f.headline.trim()) person.headline = f.headline.trim();
  if (f.org.trim()) person.org = f.org.trim();
  if (f.handles.length) person.handles = f.handles;
  if (f.mutuals.length) person.mutuals = f.mutuals;
  if (f.photo) person.photo = f.photo;
  const body: SaveBody = { owner: owner.trim(), person };
  if (f.choice) {
    body.closeness = CLOSENESS[f.choice];
    if (f.choice === "meet") body.wantToMeet = true;
  }
  if (f.note.trim()) body.note = f.note.trim();
  const tags = parseTags(f.tags);
  if (tags.length) body.tags = tags;
  return body;
}

/** Why Save is disabled right now, or null when it can be pressed. */
export function saveBlocker(owner: string, f: SaveForm): string | null {
  if (!owner.trim()) return "Set up StanLead first: press Chat above.";
  if (!f.name.trim()) return "Add a name.";
  if (!f.choice) return "Pick how you know them.";
  return null;
}

// ---- LinkedIn's mutual-connections list (D52) ----

/** The person whose connections the list shows, as StanLead already has them. */
export interface SavedPick { personKey: string; name: string; url: string }

/**
 * The save for a page of mutuals: the person they belong to (by their saved url, so it merges
 * into that row and keeps its closeness) with every checked card as a mutual.
 */
export function buildMutualsBody(owner: string, of: SavedPick, cards: MutualCard[]): SaveBody {
  return {
    owner: owner.trim(),
    person: {
      name: of.name, url: of.url,
      mutuals: cards.slice(0, 50).map(c => ({ name: c.name, ...(c.headline ? { headline: c.headline } : {}), ...(c.url ? { url: c.url } : {}), ...(c.photo ? { photo: c.photo } : {}) })),
    },
  };
}

export function mutualsBlocker(owner: string, of: SavedPick | null, cards: MutualCard[]): string | null {
  if (!owner.trim()) return "Set up StanLead first: press Chat above.";
  if (!of) return "Pick whose connections these are.";
  if (!cards.length) return "Tick at least one person.";
  return null;
}

export function mutualsLine(n: number, of: string): string {
  return `Saving ${n} mutual${n === 1 ? "" : "s"} of ${of} · page through and save again for the rest`;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** The saved person the page names, by full name; else none (the user picks). */
export function matchSaved<T extends { name: string }>(people: T[], name: string | undefined): T | undefined {
  if (!name) return undefined;
  const want = norm(name);
  return want.split(" ").length >= 2 ? people.find(p => norm(p.name) === want) : undefined;
}
