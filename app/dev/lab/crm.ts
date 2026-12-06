// Pure helpers for the lab's People tab (dev/docs/08-personal-crm.md § 9): the CRM API's shapes,
// the summary strip, sorting, nudges, SSE frames from Scout, and seeding from a run. No DOM.
import type { Know, Person, Target } from "@/lib/types";

export type Closeness = 1 | 2 | 3;
export type Nudge = { kind: "job_change" | "new_post"; text: string; url: string; at: number };
export type CrmPerson = {
  personKey: string; name: string; org?: string; headline?: string; closeness?: Closeness;
  wantToMeet: boolean; note?: string; tags: string[]; source: string; urls: string[]; handles: string[];
  firstSeen: number; lastSeen: number;
  evidence: { url: string; quote: string; at: number; via: string }[];
  nudges: Nudge[];
};
export type SaveBody = {
  owner: string;
  person: { name: string; headline?: string; org?: string; url: string; handles?: string[]; mutuals?: string[] };
  closeness?: Closeness; wantToMeet?: boolean; note?: string; tags?: string[];
};

export function summary(people: CrmPerson[]) {
  return {
    people: people.length,
    knowWell: people.filter(p => p.closeness === 3).length,
    wantToMeet: people.filter(p => p.wantToMeet).length,
    nudges: people.reduce((n, p) => n + p.nudges.length, 0),
  };
}

// Closest first, then most recently seen, then by name.
export const sortPeople = (people: CrmPerson[]) =>
  [...people].sort((a, b) => (b.closeness ?? 0) - (a.closeness ?? 0) || b.lastSeen - a.lastSeen || a.name.localeCompare(b.name));

// Every nudge with whom it is about, newest first.
export const allNudges = (people: CrmPerson[]) =>
  people.flatMap(p => p.nudges.map(n => ({ ...n, name: p.name, personKey: p.personKey }))).sort((a, b) => b.at - a.at);

export const fmtDate = (ms: number) => (ms ? new Date(ms).toISOString().slice(0, 10) : "?");

// One SSE frame ("event: x\ndata: {...}") as { type, data }. The type is the event line, else data.type.
export function parseFrame(frame: string): { type: string; data: unknown } | null {
  let type = "", data = "";
  for (const line of frame.split("\n")) {
    if (line.startsWith("event:")) type = line.slice(6).trim();
    else if (line.startsWith("data:")) data += (data ? "\n" : "") + line.slice(5).trimStart();
  }
  if (!data && !type) return null;
  let parsed: unknown = data;
  try { parsed = JSON.parse(data); } catch {}
  if (!type && parsed && typeof parsed === "object" && "type" in parsed) type = String((parsed as { type: unknown }).type);
  return { type: type || "message", data: parsed };
}

const urlOf = (p: Person, fallback?: string) => p.urls[0] ?? p.orgEvidence?.url ?? fallback;

// Save bodies from a run: tapped people keep their closeness; targets are people to meet.
// Anyone with no url is skipped (save needs one). A tapped target is saved once, as tapped.
export function seedFromRun(owner: string, run: { knows: Record<string, Know>; people: Record<string, Person>; targets: Target[] }): SaveBody[] {
  const out: SaveBody[] = [];
  const seen = new Set<string>();
  const person = (p: Person, url: string) => ({
    name: p.name, url, ...(p.headline ? { headline: p.headline } : {}), ...(p.org ? { org: p.org } : {}), ...(p.handles.length ? { handles: p.handles } : {}),
  });
  for (const k of Object.values(run.knows)) {
    const p = run.people[k.personId] ?? run.targets.find(t => t.person.id === k.personId)?.person;
    const url = p && urlOf(p, run.targets.find(t => t.person.id === k.personId)?.sourceUrl);
    if (!p || !url || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ owner, person: person(p, url), closeness: k.closeness, tags: ["from run"], ...(k.voiceNote ? { note: k.voiceNote } : {}) });
  }
  for (const t of run.targets) {
    const url = urlOf(t.person, t.sourceUrl);
    if (!url || seen.has(t.person.id)) continue;
    seen.add(t.person.id);
    out.push({ owner, person: person(t.person, url), wantToMeet: true, tags: ["from run", "target"] });
  }
  return out;
}
