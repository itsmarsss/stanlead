// Cache for search results, pages and LLM responses, stored in the SQLite kv table
// (dev/docs/07-cache-ops-testing.md § Database, § Keys). Same interface as #1's in-memory store.
import { createHash } from "node:crypto";
import { db } from "./db";

export type CacheKind = "search" | "page" | "llm";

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
  const row = db().prepare("SELECT value, expires_at FROM kv WHERE key = ?").get(key) as
    { value: string; expires_at: number | null } | undefined;
  if (!row) return undefined;
  if (row.expires_at !== null && row.expires_at <= Date.now()) {
    db().prepare("DELETE FROM kv WHERE key = ?").run(key);
    return undefined;
  }
  return JSON.parse(row.value) as T;
}

// ttlMs omitted = keep forever. Failures must pass a ttl (pages: 1 h) or not be cached at all.
export function put(key: string, kind: CacheKind, value: unknown, ttlMs?: number): void {
  const now = Date.now();
  db().prepare("INSERT OR REPLACE INTO kv (key, kind, value, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .run(key, kind, JSON.stringify(value), now, ttlMs === undefined ? null : now + ttlMs);
}

// Tests only.
export function clearCacheForTests() { db().prepare("DELETE FROM kv").run(); }

// Tests and scripts: how many rows of a kind are stored.
export function countCached(kind: CacheKind): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM kv WHERE kind = ?").get(kind) as { n: number }).n;
}
