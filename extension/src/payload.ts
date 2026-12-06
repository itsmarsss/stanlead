// Builds the one record Save sends, from what the page showed and what the user edited.
// Pure, so the popup's "What will be sent" preview is exactly the request body.
import type { Closeness, SaveBody } from "./api";

export type Choice = "well" | "bit" | "meet" | null;

export interface SaveForm {
  name: string; headline: string; org: string; url: string;
  handles: string[]; mutuals: string[]; choice: Choice; note: string; tags: string;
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
  if (!owner.trim()) return "Set your StanLead link in Options first.";
  if (!f.name.trim()) return "Add a name.";
  if (!f.choice) return "Pick how you know them.";
  return null;
}
