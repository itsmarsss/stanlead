// Character limits that match the API's zod schemas (lib/schemas.ts). Pure helpers for the
// fields: what an insert (typing or paste) becomes at the limit, and when to show the counter.

export const LIMITS = { goal: 500, name: 100, about: 200, knowName: 80 } as const;

// Replaces [start, end) with `inserted`, keeping only what fits under `max`.
export function fitInsert(value: string, start: number, end: number, inserted: string, max: number) {
  const room = max - (value.length - (end - start));
  const kept = inserted.slice(0, Math.max(0, room));
  return { value: value.slice(0, start) + kept + value.slice(end), caret: start + kept.length, rejected: kept.length < inserted.length };
}

// The counter appears from 80% of the limit.
export const showCounter = (length: number, max: number) => length >= Math.floor(max * 0.8);
