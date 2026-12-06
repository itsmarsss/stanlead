// Repairs a run after a LinkedIn mutuals call took people who aren't the target's mutuals (live,
// Dec 6: a result card's insight line, "Osher Ahn-Clifford, Byron Wolfman & 60 other mutual
// connections", read as mutuals of Leonice Cheung). Given the list re-read from LinkedIn (the keep
// list), everyone who came from a mutuals call and isn't on it loses what that call gave them: the
// "linkedin" edges (B–D and A–B), the tap with LinkedIn's note, the suggestion, the near entry,
// every path and message through them, and their run events; the person goes too when nothing else
// in the run names them. Pure on a snapshot and its events; scripts/fix-mutuals.ts does the I/O.
import { LINKEDIN_MUTUAL_NOTE } from "./boosters";
import type { RunEvent } from "./events";
import { exactCounts } from "./graph";
import { normName, profileKey } from "./people";
import type { RunSnapshot } from "./types";

export type FixPlan = {
  /** People who came from a mutuals call and are not on the keep list. */
  remove: { personId: string; name: string; targets: string[]; urls: string[] }[];
  /** Kept: on the keep list. */
  kept: string[];
  edges: string[];
  taps: string[];
  paths: string[];
  messages: string[];
  people: string[];
  events: { seq: number; type: string; change: "drop" | "rewrite" }[];
};

/** A keep-list entry matches a person by full name, or by a LinkedIn profile url of theirs. */
export function onKeepList(keep: string[], p: { name: string; urls: string[] }): boolean {
  return keep.some(k => {
    const key = /^https?:\/\//i.test(k) ? profileKey(k) : undefined;
    return key ? p.urls.some(u => profileKey(u) === key) : normName(k) === normName(p.name);
  });
}

/** The people a mutuals call added: the other end of each D–B edge whose quote is LinkedIn's mutual line. */
export function mutualsPeople(snap: RunSnapshot): Map<string, string[]> {
  const targets = new Set(snap.targets.map(t => t.person.id));
  const out = new Map<string, string[]>();
  for (const e of snap.edges) {
    if (e.evidenceVia !== "linkedin" || !/^LinkedIn shows .+ as a mutual connection with /.test(e.evidenceQuote)) continue;
    const [d, b] = targets.has(e.from) ? [e.from, e.to] : [e.to, e.from];
    if (!targets.has(d) || b === "a") continue;
    out.set(b, [...(out.get(b) ?? []), d]);
  }
  return out;
}

/** What fixing would change; applyFix does it. */
export function planFix(snap: RunSnapshot, events: RunEvent[], keep: string[]): FixPlan {
  const plan: FixPlan = { remove: [], kept: [], edges: [], taps: [], paths: [], messages: [], people: [], events: [] };
  for (const [pid, ds] of mutualsPeople(snap)) {
    const p = snap.people[pid];
    if (!p) continue;
    if (onKeepList(keep, p)) { plan.kept.push(p.name); continue; }
    plan.remove.push({ personId: pid, name: p.name, targets: ds.map(d => snap.people[d]?.name ?? d), urls: p.urls });
  }
  const gone = new Set(plan.remove.map(r => r.personId));
  if (!gone.size) return plan;
  const touches = (e: { from: string; to: string }) => gone.has(e.from) || gone.has(e.to);
  plan.edges = snap.edges.filter(e => e.evidenceVia === "linkedin" && touches(e)).map(e => e.id);
  const edgeGone = new Set(plan.edges);
  plan.taps = [...gone].filter(pid => snap.knows[pid]?.voiceNote === LINKEDIN_MUTUAL_NOTE);
  plan.paths = (snap.paths ?? []).filter(p => p.nodes.some(n => gone.has(n))).map(p => p.id);
  const pathGone = new Set(plan.paths);
  plan.messages = Object.keys(snap.messages).filter(k => pathGone.has(k.replace(/#generic$/, "")));
  // The person goes when nothing else in the run links them (another edge, a tap of her own, org evidence).
  plan.people = [...gone].filter(pid => !snap.edges.some(e => !edgeGone.has(e.id) && (e.from === pid || e.to === pid))
    && !(snap.knows[pid] && !plan.taps.includes(pid)) && !snap.people[pid]?.orgEvidence);
  for (const e of events) {
    const drop =
      (e.type === "person.near" && gone.has(e.person.id) && (!e.edge || edgeGone.has(e.edge.id)) && !e.orgEvidence) ||
      (e.type === "edge.added" && edgeGone.has(e.edge.id)) ||
      (e.type === "person.suggested" && gone.has(e.personId) && edgeGone.has(e.edgeId)) ||
      (e.type === "messages.ready" && pathGone.has(e.pathId));
    if (drop) plan.events.push({ seq: e.seq, type: e.type, change: "drop" });
    else if (e.type === "path.ranked" && e.paths.some(p => pathGone.has(p.id))) plan.events.push({ seq: e.seq, type: e.type, change: "rewrite" });
  }
  return plan;
}

/** Applies a plan to the snapshot (in place) and returns the events to write back: rewritten ones by seq, and the seqs to delete. */
export function applyFix(snap: RunSnapshot, events: RunEvent[], plan: FixPlan): { rewrite: RunEvent[]; drop: number[] } {
  const gone = new Set(plan.remove.map(r => r.personId));
  const edgeGone = new Set(plan.edges), pathGone = new Set(plan.paths), personGone = new Set(plan.people);
  snap.edges = snap.edges.filter(e => !edgeGone.has(e.id));
  for (const pid of plan.taps) {
    delete snap.knows[pid];
    if (snap.parsedNotes[pid]?.sharedContext === LINKEDIN_MUTUAL_NOTE) delete snap.parsedNotes[pid];
  }
  for (const pid of gone) {
    if (snap.aLinked[pid] && edgeGone.has(snap.aLinked[pid])) delete snap.aLinked[pid];
    const s = (snap.suggested[pid] ?? []).filter(x => !edgeGone.has(x.edgeId));
    if (s.length) snap.suggested[pid] = s; else delete snap.suggested[pid];
  }
  for (const [dId, list] of Object.entries(snap.near)) {
    snap.near[dId] = list.filter(n => !(gone.has(n.personId) && !snap.edges.some(e => (e.from === dId && e.to === n.personId) || (e.to === dId && e.from === n.personId))
      && !snap.people[n.personId]?.orgEvidence));
  }
  if (snap.paths) snap.paths = snap.paths.filter(p => !pathGone.has(p.id));
  for (const k of plan.messages) delete snap.messages[k];
  for (const pid of personGone) delete snap.people[pid];
  Object.assign(snap.stats, exactCounts(snap));
  const drop = plan.events.filter(x => x.change === "drop").map(x => x.seq);
  const rewrite = events.filter(e => plan.events.some(x => x.seq === e.seq && x.change === "rewrite")).map(e => {
    const r = structuredClone(e) as Extract<RunEvent, { type: "path.ranked" }>;
    r.paths = r.paths.filter(p => !pathGone.has(p.id));
    for (const pid of personGone) delete r.people[pid];
    return r as RunEvent;
  });
  return { rewrite, drop };
}

// ---- Her CRM (opt-in, --crm): the rows the bad mutuals call wrote ----

/** The CRM rows (and their LinkedIn receipts) that only a removed mutual's tap or import wrote. */
export function crmPlan(rows: { personKey: string; name: string; note?: string; source: string; urls?: string[] }[],
  evidence: { personKey: string; url: string; quote: string; via: string }[], removed: FixPlan["remove"]): { rows: string[]; evidence: { personKey: string; url: string; quote: string }[] } {
  const keys = removed.map(r => ({ name: normName(r.name), urls: new Set(r.urls.map(u => profileKey(u)).filter(Boolean)) }));
  const hit = rows.filter(r => (r.note === LINKEDIN_MUTUAL_NOTE || r.note === "your LinkedIn connection") && (r.source === "tap" || r.source === "linkedin")
    && keys.some(k => k.name === normName(r.name) || (r.urls ?? []).some(u => k.urls.has(profileKey(u)))));
  const gone = new Set(hit.map(r => r.personKey));
  return { rows: [...gone], evidence: evidence.filter(e => gone.has(e.personKey) && e.via === "linkedin").map(({ personKey, url, quote }) => ({ personKey, url, quote })) };
}
