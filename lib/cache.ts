// Cache interface for search results, pages and LLM responses. This is the in-memory
// store; #3 swaps it for SQLite (the kv table) without changing these signatures.
import { createHash } from "node:crypto";

export type CacheKind = "search" | "page" | "llm";

type Entry = { kind: CacheKind; value: unknown; createdAt: number; expiresAt: number | null };

const g = globalThis as { __bridgeCache?: Map<string, Entry> };
const store: Map<string, Entry> = (g.__bridgeCache ??= new Map());

// JSON.stringify with object keys sorted (recursively), so key order never changes a hash.
export function canonicalJson(x: unknown): string {
  return JSON.stringify(sortKeys(x));
}

function sortKeys(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x && typeof x === "object" && (x as object).constructor === Object) {
    const o = x as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map(k => [k, sortKeys(o[k])]));
  }
  return x;
}

export function cacheKey(kind: string, input: unknown): string {
  return createHash("sha256").update(kind + "\u0000" + canonicalJson(input)).digest("hex");
}

export function get<T>(key: string): T | undefined {
  const e = store.get(key);
  if (!e) return undefined;
  if (e.expiresAt !== null && e.expiresAt <= Date.now()) {
    store.delete(key);
    return undefined;
  }
  return e.value as T;
}

// ttlMs omitted = keep forever. Failures must pass a ttl (pages: 1 h) or not be cached at all.
export function put(key: string, kind: CacheKind, value: unknown, ttlMs?: number): void {
  const now = Date.now();
  store.set(key, { kind, value, createdAt: now, expiresAt: ttlMs === undefined ? null : now + ttlMs });
}

// Tests only.
export function clearCacheForTests() { store.clear(); }
