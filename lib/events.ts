// SSE event contract, exactly as in dev/docs/04-api-and-events.md § SSE events. Additive changes only.
import type {
  Edge, Fallback, Messages, Path, Person, PlaceType, Ring, RunStats, StepId, Target, TargetSpec,
} from "./types";

export type RunEvent = { seq: number; t: number } & (
  | { type: "run.started"; runId: string; replay: boolean; phase: 1 | 2 }
  | { type: "step.started"; step: StepId; label: string }
  | { type: "step.progress"; step: StepId; message: string; url?: string }
  | { type: "step.completed"; step: StepId; summary: string; ms: number; partial?: boolean }
  | { type: "spec.ready"; spec: TargetSpec }
  | { type: "target.found"; target: Target }
  | { type: "person.near"; dId: string; ring: Ring; person: Person; edge?: Edge; orgEvidence?: { url: string; quote: string; via?: "import" } }
  | { type: "edge.added"; dId: string; personId: string; edge: Edge }              // another verified edge for someone already in dId's orbit (person.near went out once)
  | { type: "person.suggested"; personId: string; dId: string; edgeId: string; edge?: Edge }   // "we think you know them"; edge = the A-side receipt (added in #14)
  | { type: "people.merged"; into: string; from: string[] }
  | { type: "place.shared"; personId: string; place: { name: string; type: PlaceType }; aQuote: string; theirQuote: string; urls: string[] }   // D39: "You and Maya: Creator Week 2025"
  | { type: "stats"; stats: RunStats }                                             // honesty counter, ≤ 2/s
  | { type: "research.done"; stats: RunStats }                                     // ends phase 1
  | { type: "path.ranked"; paths: Path[]; people: Record<string, Person> }
  | { type: "messages.ready"; pathId: string; messages: Messages; flagged?: string[] }
  | { type: "fallback.ready"; fallback: Fallback }
  | { type: "debug"; kind: "llm" | "search" | "page" | "messages"; detail: DebugInfo }         // debug overlay only
  | { type: "run.completed" }                                                      // ends phase 2
  | { type: "error"; step?: StepId; message: string; recoverable: boolean }
);

export type DebugInfo = { tag: string; cache: boolean; ms?: number; model?: string; inTok?: number; outTok?: number; url?: string; query?: string;
  note?: string };   // "messages" kind (D38): the voice fallback and lint results that didn't block the run

export type RunEventType = RunEvent["type"];

// Omit that distributes over a union, so emit() can take any event without seq/t.
export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
