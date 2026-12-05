// The debug overlay's numbers (#32, 06 § Components → DebugOverlay). Pure.
import type { DebugInfo } from "../events";
import type { RunSnapshot, StepId } from "../types";

export const STEP_ORDER: StepId[] = ["profile", "spec", "targets", "orbit", "notes", "rank", "messages", "fallback"];

type KeyLike = { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; repeat?: boolean };
type TargetLike = { tagName?: string; isContentEditable?: boolean } | null | undefined;

// True when the key press is the bare `d` and the user isn't typing in a field.
export function isToggleKey(e: KeyLike, target: TargetLike): boolean {
  if (e.key !== "d" && e.key !== "D") return false;
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  return !isTyping(target);
}

export function isTyping(t: TargetLike): boolean {
  if (!t) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName?.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

// Tokens per model. Each tier (fast / strong) is one configured model, so this is per tier;
// cache hits cost nothing and carry no counts.
export type TokenRow = { model: string; calls: number; cached: number; inTok: number; outTok: number };

export function tokenTotals(debug: DebugInfo[]): TokenRow[] {
  const by = new Map<string, TokenRow>();
  for (const d of debug) {
    if (!d.model) continue;
    const r = by.get(d.model) ?? { model: d.model, calls: 0, cached: 0, inTok: 0, outTok: 0 };
    r.calls++;
    if (d.cache) r.cached++;
    r.inTok += d.inTok ?? 0;
    r.outTok += d.outTok ?? 0;
    by.set(d.model, r);
  }
  return [...by.values()].sort((a, b) => b.inTok + b.outTok - (a.inTok + a.outTok));
}

// Share of llm / search / page calls answered from the cache; undefined with no calls.
export function cacheRate(debug: DebugInfo[]): { hits: number; total: number; rate?: number } {
  const hits = debug.filter(d => d.cache).length;
  return { hits, total: debug.length, rate: debug.length ? hits / debug.length : undefined };
}

// One row per step that ran: the time from the stream and the time the server stored.
export type StepRow = { step: StepId; streamMs?: number; status?: string; serverMs?: number };

export function stepRows(
  steps: Partial<Record<StepId, { status: string; ms?: number }>>,
  server?: RunSnapshot["stepTimings"],
): StepRow[] {
  return STEP_ORDER
    .filter(id => steps[id] || server?.[id] !== undefined)
    .map(id => ({ step: id, streamMs: steps[id]?.ms, status: steps[id]?.status, serverMs: server?.[id] }));
}

export const fmtMs = (ms?: number) => ms === undefined ? "–" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
