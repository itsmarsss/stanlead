// Helpers shared by the research steps (3 targets, 4 orbit, A-side suggestions).
import { createHash } from "node:crypto";
import { isFatal } from "../llm";
import { applyMerge, indexFor, normName } from "../people";
import type { Mention, RejectedEdge } from "../types";
import { explainReject, norm, type NameRef } from "../verify";
import type { StepCtx } from "./types";

let mids = 0;
export const newMid = () => `m${++mids}`;

/**
 * Adds a mention to the run's people index. When the mention links two people, the snapshot is
 * remapped and `people.merged` is emitted (05 § People index → Merges).
 */
export function addMention(ctx: StepCtx, m: Omit<Mention, "mid">): { id: string; isNew: boolean } {
  const r = indexFor(ctx.run).add({ mid: newMid(), ...m });
  if (r.merged) {
    applyMerge(ctx.snap, r.merged.into, r.merged.from);
    ctx.run.emit({ type: "people.merged", into: r.merged.into, from: r.merged.from });
  }
  return { id: r.id, isNew: r.isNew };
}

/**
 * Records a rejected link with its plain-English `detail`. Pass the page text and the two ends the
 * check saw so the detail can say what was wrong (a misspelt or far name); without them it falls
 * back to the short label. A missing `b` is looked up from `r.to` when it is a person id.
 */
export function reject(ctx: StepCtx, r: Omit<RejectedEdge, "detail">, pageText?: string, a?: NameRef | null, b?: NameRef | null) {
  const person = ctx.snap.people[r.to];
  const bRef = b ?? (person ? { name: person.name, aliases: person.aliases } : null);
  ctx.snap.rejected.push({ ...r, detail: explainReject(r.reason, r.quote, pageText, a, bRef) });
  ctx.bumpStats({ edgesRejected: 1 });
}

/** Deterministic, so the same evidence found twice is one edge. */
export function edgeId(from: string, to: string, url: string, quote: string): string {
  return "e_" + createHash("sha1").update([from, to, url, norm(quote)].join("\u0000")).digest("hex").slice(0, 12);
}

/** Is this name (or handle) A? Compares normalised names, aliases and handles. */
export function isA(ctx: StepCtx, name: string, handle?: string | null): boolean {
  const a = ctx.snap.people.a;
  if (!a) return false;
  const nn = normName(name);
  if (nn && [a.name, ...a.aliases].some(x => normName(x) === nn)) return true;
  const hs = a.handles.map(h => h.toLowerCase().replace(/^@/, ""));
  const cand = [handle, name].filter((x): x is string => !!x).map(x => x.trim().toLowerCase().replace(/^@/, ""));
  return cand.some(c => hs.includes(c));
}

/** At least a first and a last name. A creator's first name plus a handle is allowed where noted. */
export const hasFullName = (name: string) => normName(name).split(" ").length >= 2;

/** Runs `fn`, turning any error except a fatal one (bad key, no credits) into `fallback`. */
export async function soft<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch (e) { if (isFatal(e)) throw e; return fallback; }
}

/** The sentences (or lines) of `text` that contain `needle`, case-insensitive, each trimmed to 300 characters. */
export function sentencesWith(text: string, needle: string): string[] {
  const n = needle.toLowerCase();
  return text.split(/(?<=[.!?])\s+|\n/).map(s => s.trim()).filter(s => s.toLowerCase().includes(n)).map(s => s.slice(0, 300));
}
