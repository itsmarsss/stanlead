// The synthetic mock run (eval/fixtures, the ?mock=1 world): creator Kay Brooks, beauty, 40k.
// Every name here is fictional; any slide that shows them must say "mock data". Never mix these
// counts with the live-run numbers in content/numbers.ts on one slide.
import phase1 from "@app/eval/fixtures/demo-phase1.jsonl?raw";
import card from "@app/eval/fixtures/demo-card.json";
import type { Near, Person, Target } from "@app/lib/types";

type Ev = { seq: number; t: number; type: string; [k: string]: any };
export const events: Ev[] = phase1.trim().split("\n").map(l => JSON.parse(l));

export const targets: Target[] = events.filter(e => e.type === "target.found").map(e => e.target);

export type NearEv = { t: number; dId: string; ring: "linked" | "org"; person: Person;
  quote: string; url: string; suggested: boolean };
const suggested = new Set(events.filter(e => e.type === "person.suggested").map(e => `${e.dId}|${e.personId}`));
export const near: NearEv[] = events.filter(e => e.type === "person.near").map(e => ({
  t: e.t, dId: e.dId, ring: e.ring, person: e.person,
  quote: e.edge?.evidenceQuote ?? e.orgEvidence?.quote ?? "",
  url: e.edge?.evidenceUrl ?? e.orgEvidence?.url ?? "",
  suggested: suggested.has(`${e.dId}|${e.person.id}`),
}));

// Running honesty counter as the run went (pages read · links verified · rejected).
export const stats = events.filter(e => e.type === "stats").map(e => ({ t: e.t, ...e.stats }));
export const finalStats = events.find(e => e.type === "research.done")!.stats as
  { pagesRead: number; edgesVerified: number; edgesRejected: number; people: number; ms: number };

export const creator = { name: "Kay Brooks", about: "Beauty creator, 40k on YouTube", goal: "Get a skincare brand deal" };
export const pathCard = card;
export type { Near };
