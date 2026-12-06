// Pure helpers for the dev lab (/dev/lab): parse the form, build the run body, and one-line
// event summaries for the raw feed. No DOM, no network.
import type { RunEvent } from "@/lib/events";
import type { KnownName, ProfileInput } from "@/lib/types";

export type RunForm = { goal: string; links: string; name: string; about: string; knows: string; live: boolean };

export const parseLinks = (text: string) => text.split(/\s+/).map(l => l.trim()).filter(Boolean);

// One name per line, "Name" or "Name:3" (closeness 1–3).
export function parseKnows(text: string): KnownName[] {
  const out: KnownName[] = [];
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^(.*?)(?::\s*([123]))?$/);
    const name = m?.[1]?.trim();
    if (!name) continue;
    out.push(m?.[2] ? { name, closeness: Number(m[2]) as 1 | 2 | 3 } : { name });
  }
  return out;
}

// The POST /api/run body, as the real client sends it (04 § Routes), plus `knows` when given.
// Live on = "live"; off = "auto", which replays a cached run with the same key.
export function runBody(f: RunForm) {
  const name = f.name.trim(), about = f.about.trim();
  const profile: ProfileInput = { ...(name ? { name } : {}), ...(about ? { about } : {}), links: parseLinks(f.links) };
  const knows = parseKnows(f.knows);
  return { profile, goal: f.goal.trim(), mode: f.live ? "live" as const : "auto" as const, ...(knows.length ? { knows } : {}) };
}

const cut = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function summarize(e: RunEvent): string {
  switch (e.type) {
    case "run.started":      return `${e.runId} phase ${e.phase}${e.replay ? " (replay)" : ""}`;
    case "step.started":     return `${e.step}: ${e.label}`;
    case "step.progress":    return `${e.step}: ${cut(e.message)}`;
    case "step.completed":   return `${e.step}: ${cut(e.summary)} (${e.ms} ms${e.partial ? ", partial" : ""})`;
    case "spec.ready":       return cut(`${e.spec.roles.join(", ")} · ${e.spec.why}`);
    case "target.found":     return `${e.target.person.name}${e.target.person.org ? ` @ ${e.target.person.org}` : ""} fit ${e.target.fit.toFixed(2)}`;
    case "person.near":      return `${e.person.name} → ${e.dId} (${e.ring}${e.edge ? `, ${e.edge.relation}` : ""}${e.via ? `, ring 2 via ${e.via}` : ""})`;
    case "edge.added":       return `${e.personId} → ${e.dId}: ${e.edge.relation}${e.via ? ` (via ${e.via})` : ""}`;
    case "deeper.started":   return `deeper around ${e.around.join(", ") || "nobody"} (${e.queries} searches)`;
    case "deeper.done":      return `deeper: ${e.added} added, ${e.paths} paths (${e.ms} ms${e.partial ? ", partial" : ""})`;
    case "person.seen":      return `${e.seen.name} seen near ${e.dId} (unverified, ${e.seen.why})`;
    case "person.suggested": return `${e.personId} near ${e.dId} (we think you know them)`;
    case "people.merged":    return `${e.from.join(", ")} → ${e.into}`;
    case "place.shared":     return `${e.personId}: ${e.place.name} (${e.place.type})`;
    case "stats":
    case "research.done":    return `pages ${e.stats.pagesRead} · verified ${e.stats.edgesVerified} · rejected ${e.stats.edgesRejected} · people ${e.stats.people}`;
    case "path.ranked":      return `${e.paths.length} paths${e.paths[0] ? `, top ${e.paths[0].score.toFixed(2)}` : ""}`;
    case "messages.ready":   return `${e.pathId} (${e.messages.style})${e.flagged?.length ? ` flagged: ${e.flagged.join(", ")}` : ""}`;
    case "fallback.ready":   return `${e.fallback.steps.length} steps for ${e.fallback.dId}`;
    case "debug":            return cut(`${e.kind} ${e.detail.tag}${e.detail.cache ? " (cache)" : ""}${e.detail.ms !== undefined ? ` ${e.detail.ms} ms` : ""}${e.detail.note ? ` ${e.detail.note}` : ""}`);
    case "run.completed":    return "done";
    case "error":            return `${e.recoverable ? "recoverable" : "fatal"}${e.step ? ` (${e.step})` : ""}: ${cut(e.message)}`;
  }
}
