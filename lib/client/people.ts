// The People page's pure parts (/people, D57): owner keys as the server computes them (so the page
// can tell whether the extension's link is one of hers), goal grouping, lead and network filters,
// and what the extension says about itself on <html>. No I/O; the page does the fetching.
import type { CrmPerson } from "../crm";
import type { GoalRun } from "../goals";

export type { CrmPerson } from "../crm";
export type { GoalRun } from "../goals";

// ---- Owner keys (mirror lib/memory.ts claimKey; people.test.ts pins them equal) ----

const PHONE = /^\+?[\d\s().-]{7,}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The key the server gives this claim before aliases, or undefined when it isn't one. */
export function claimKeyOf(owner: string): string | undefined {
  const o = owner.trim();
  if (!o) return undefined;
  if (PHONE.test(o) || EMAIL.test(o)) {
    const h = o.toLowerCase();
    return PHONE.test(h) ? `sms:+${h.replace(/\D/g, "")}` : `sms:${h}`;
  }
  const link = /^https?:\/\//i.test(o) ? o : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(o) ? `https://${o}` : undefined;
  if (!link) return undefined;
  try {
    const u = new URL(link);
    if (!u.hostname.includes(".")) return undefined;
    return `web:${u.hostname.toLowerCase().replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch { return undefined; }
}

/** "web:github.com/itsmarsss" or "https://www.github.com/itsmarsss" → "github.com/itsmarsss". */
export const ownerLabel = (s: string) => s.replace(/^(web|sms):/, "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");

// ---- The extension's marks on <html> (extension/src/app-mark.ts) ----

export type ExtensionState = { installed: false } | {
  installed: true; version: string; linkedin: boolean; ownerSet: boolean; ownerLink?: string;
};

type Root = { getAttribute(n: string): string | null };

export function extensionState(root: Root | null | undefined): ExtensionState {
  const version = root?.getAttribute("data-stanlead-extension");
  if (!root || !version) return { installed: false };
  const link = root.getAttribute("data-stanlead-owner-link")?.trim();
  return {
    installed: true, version, linkedin: root.getAttribute("data-stanlead-linkedin") === "on",
    ownerSet: root.getAttribute("data-stanlead-owner") === "set", ...(link ? { ownerLink: link } : {}),
  };
}

/** A key the server gave ("web:…", "sms:…") as is, else the key of a link or phone she typed. */
export const keyOf = (s: string) => (/^(web|sms):/i.test(s.trim()) ? s.trim().toLowerCase() : claimKeyOf(s));

/**
 * The extension's link when it isn't her: neither her phone's owner key nor one of her profile's
 * links. Its saves then land in another network, so the page asks her to sign the extension in
 * with her phone.
 */
export function extensionElsewhere(ext: ExtensionState, owner: string | undefined, links: string[]): string | undefined {
  if (!ext.installed || !ext.ownerLink || !owner) return undefined;
  const k = keyOf(ext.ownerLink);
  if (!k || k === owner.toLowerCase()) return undefined;
  return links.some(l => keyOf(l) === k) ? undefined : ext.ownerLink;
}

// ---- Goals ----

const normGoal = (g: string) => g.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** One goal and every run of it, newest first. */
export type GoalGroup = { key: string; goal: string; latest: GoalRun; earlier: GoalRun[] };

/** Her runs grouped by goal (same words, any case), in three sections by the latest run's stage. */
export function groupGoals(runs: GoalRun[]): Record<GoalRun["stage"], GoalGroup[]> {
  const byGoal = new Map<string, GoalRun[]>();
  for (const r of [...runs].sort((a, b) => b.createdAt - a.createdAt)) {
    const k = normGoal(r.goal);
    (byGoal.get(k) ?? byGoal.set(k, []).get(k)!).push(r);
  }
  const out: Record<GoalRun["stage"], GoalGroup[]> = { active: [], done: [], failed: [] };
  for (const [key, rs] of byGoal) {
    const latest = rs[0];
    out[latest.stage].push({ key, goal: latest.goal, latest, earlier: rs.slice(1) });
  }
  return out;
}

// ---- Leads and the network ----

const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Someone she wants to meet, or a person StanLead found for her and she hasn't confirmed. */
export const isLead = (p: CrmPerson) => p.wantToMeet || (!!p.suggested && !p.closeness);

/** The goal a lead came from: the Smart Scout note's goal, else a run that has them as a target. */
export function leadGoal(p: CrmPerson, runs: GoalRun[]): { goal: string; runId?: string } | undefined {
  const quoted = /lead for "(.+)"$/.exec(p.note ?? "")?.[1];
  const nn = normName(p.name);
  const run = runs.find(r => r.targets.some(t => normName(t.name) === nn));
  if (quoted) {
    const same = runs.find(r => normGoal(r.goal) === normGoal(quoted));
    return { goal: quoted, ...(same ? { runId: same.runId } : run ? { runId: run.runId } : {}) };
  }
  return run ? { goal: run.goal, runId: run.runId } : undefined;
}

export type NetworkFilter = { q: string; closeness: "any" | "1" | "2" | "3" | "none"; tag: string; source: string };
export const NO_FILTER: NetworkFilter = { q: "", closeness: "any", tag: "", source: "" };

/** Every word of `q` in the name, org, headline, note or tags; then the closeness, tag and source filters. */
export function filterNetwork(people: CrmPerson[], f: NetworkFilter): CrmPerson[] {
  const words = normName(f.q).split(" ").filter(Boolean);
  return people.filter(p => {
    if (f.closeness === "none" ? !!p.closeness : f.closeness !== "any" && String(p.closeness ?? "") !== f.closeness) return false;
    if (f.tag && !p.tags.some(t => t.toLowerCase() === f.tag.toLowerCase())) return false;
    if (f.source && p.source !== f.source) return false;
    if (!words.length) return true;
    const hay = normName([p.name, p.org, p.headline, p.note, ...p.tags].filter(Boolean).join(" "));
    return words.every(w => hay.includes(w));
  });
}

/** Tags and sources in use, most used first, for the filter menus. */
export function facets(people: CrmPerson[]): { tags: string[]; sources: string[] } {
  const count = (xs: string[]) => {
    const m = new Map<string, { label: string; n: number }>();
    for (const x of xs) { const k = x.toLowerCase(); const e = m.get(k); if (e) e.n++; else m.set(k, { label: x, n: 1 }); }
    return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).map(e => e.label);
  };
  return { tags: count(people.flatMap(p => p.tags)), sources: count(people.map(p => p.source)) };
}

/** "tag one, tag two" → ["tag one", "tag two"] (trimmed, deduplicated, ≤ 20 of ≤ 40 characters). */
export function parseTags(s: string): string[] {
  const seen = new Set<string>();
  return s.split(",").map(t => t.trim().slice(0, 40)).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())).slice(0, 20);
}

export const CLOSENESS_LABEL: Record<1 | 2 | 3, string> = { 1: "Know a bit", 2: "Know", 3: "Know well" };

export const SOURCE_LABEL: Record<string, string> = {
  tap: "Tapped in a run", text: "Text StanLead", import: "Imported", save: "Saved", scout: "Scout", smart: "Smart Scout", linkedin: "LinkedIn",
};

/** "today", "yesterday", "3 days ago", "Nov 12". */
export function ago(t: number, now = Date.now()): string {
  const days = Math.floor((now - t) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export const STATUS_LABEL: Record<GoalRun["status"], string> = {
  created: "Starting", researching: "Researching", ready: "Ready: tap who you know", ranking: "Finding paths", completed: "Done", failed: "Didn't finish",
};
