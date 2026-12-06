// The People page's Goals (D57): every run she started, from the web app or the chat, as a short
// summary (status, targets, best path, its Path Card). Read from the runs table by owner (D54),
// her linked identities included; a run still in memory is read live. Pure summary + one query.
import { cardsForRuns, listRunsByOwner } from "./db";
import { registry } from "./registry";
import type { RunSnapshot, RunStatus } from "./types";

export const GOALS_MAX = 60;

export type GoalTarget = { name: string; org?: string; headline?: string; fit: number; sourceUrl?: string; photoUrl?: string };
export type GoalPath = { pathId: string; kind: string; names: string[]; score: number; why: string; cardUrl?: string };
export type GoalRun = {
  runId: string; goal: string; status: RunStatus; stage: "active" | "done" | "failed";
  createdAt: number; replay: boolean;
  targets: GoalTarget[]; tapped: number; paths: number;
  best?: GoalPath;
  /** Path Cards made from this run (public view links, no bridge token). */
  cards: { id: string; pathId: string; rung: string; url: string }[];
  stats: { pagesRead: number; edgesVerified: number; people: number };
};

const stageOf = (s: RunStatus): GoalRun["stage"] => (s === "completed" ? "done" : s === "failed" ? "failed" : "active");

/** One run as the Goals tab shows it (pure). `cards` are this run's (or its source's) Path Cards. */
export function summarizeRun(s: RunSnapshot, cards: { id: string; pathId: string; rung: string }[] = []): GoalRun {
  const name = (id: string) => (id === "a" ? "You" : s.people[id]?.name ?? id);
  const top = s.paths?.[0];
  const cardOf = (pathId: string) => cards.find(c => c.pathId === pathId);
  return {
    runId: s.id, goal: s.goal, status: s.status, stage: stageOf(s.status), createdAt: s.createdAt, replay: !!s.sourceRunId,
    targets: s.targets.map(t => ({
      name: t.person.name, fit: t.fit, ...(t.person.org ? { org: t.person.org } : {}), ...(t.person.headline ? { headline: t.person.headline } : {}),
      ...(t.sourceUrl ? { sourceUrl: t.sourceUrl } : {}), ...(t.person.photoUrl ? { photoUrl: t.person.photoUrl } : {}),
    })),
    tapped: Object.keys(s.knows).length, paths: s.paths?.length ?? 0,
    ...(top ? { best: {
      pathId: top.id, kind: top.kind, names: top.nodes.map(name), score: top.score, why: top.why,
      ...(cardOf(top.id) ? { cardUrl: `/c/${cardOf(top.id)!.id}` } : {}),
    } } : {}),
    cards: cards.map(c => ({ id: c.id, pathId: c.pathId, rung: c.rung, url: `/c/${c.id}` })),
    stats: { pagesRead: s.stats.pagesRead, edgesVerified: s.stats.edgesVerified, people: s.stats.people },
  };
}

/** Her runs, newest first; a run still in memory is read from there (its status may be ahead of the database). */
export function listGoals(ownerKey: string, limit = GOALS_MAX): GoalRun[] {
  const snaps = listRunsByOwner(ownerKey, limit).map(s => registry.get(s.id)?.snap ?? s);
  const cards = cardsForRuns([...new Set(snaps.flatMap(s => [s.id, ...(s.sourceRunId ? [s.sourceRunId] : [])]))]);
  return snaps.map(s => summarizeRun(s, cards.filter(c => c.runId === s.id || c.runId === s.sourceRunId)));
}
