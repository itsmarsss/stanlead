// Copies of one fake world that can serve several runs at once in the same process: each copy
// renames people, orgs, handles and .example hosts with its own suffix ("Maya Lee" ->
// "Maya Leevb", glowrecipe.example -> glowrecipe-vb.example), so its prompts, queries and URLs
// never collide with the base world's or another copy's. A request carrying a copy's suffix is
// mapped back, answered by the base world, and the answer mapped forward. No vitest import, so
// scripts can use it too.
import type { ExaResult, FakeWorld } from "./fakeFetch";

export type Variant = { suffix: string; fwd: (s: string) => string; back: (s: string) => string; owns: (s: string) => boolean };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `tokens` are whole words (any case) renamed by appending the suffix. */
export function variant(suffix: string, tokens: string[]): Variant {
  const words = tokens.map(esc).join("|");
  const fwdWord = new RegExp(`\\b(${words})\\b`, "gi");
  const backWord = new RegExp(`\\b(${words})${esc(suffix)}\\b`, "gi");
  const fwdHost = /\b([a-z0-9-]+)\.example\b/gi;
  const backHost = new RegExp(`\\b([a-z0-9-]+)-${esc(suffix)}\\.example\\b`, "gi");
  const ownsRe = new RegExp(`(\\b(${words})${esc(suffix)}\\b)|(-${esc(suffix)}\\.example\\b)`, "i");
  return {
    suffix,
    fwd: s => s.replace(fwdWord, `$1${suffix}`).replace(fwdHost, `$1-${suffix}.example`),
    back: s => s.replace(backHost, "$1.example").replace(backWord, "$1"),
    owns: s => ownsRe.test(s),
  };
}

const mapJson = <T>(x: T, f: (s: string) => string): T => (x === undefined ? x : JSON.parse(f(JSON.stringify(x))) as T);

/** One FakeWorld answering for the base world and every variant. Base pages must be strings. */
export function multiWorld(base: FakeWorld, variants: Variant[]): FakeWorld {
  const pick = (s: string) => variants.find(v => v.owns(s));
  const pages: NonNullable<FakeWorld["pages"]> = { ...base.pages };
  for (const v of variants) {
    for (const [url, page] of Object.entries(base.pages ?? {})) {
      if (typeof page !== "string") throw new Error(`multiWorld: page ${url} is a function`);
      pages[v.fwd(url)] = v.fwd(page);
    }
  }
  return {
    llm: (prompt, model) => {
      const v = pick(prompt);
      return v ? mapJson(base.llm?.(v.back(prompt), model), v.fwd) : base.llm?.(prompt, model);
    },
    search: (q, domains) => {
      const v = pick(q);
      const out: ExaResult[] = v ? mapJson(base.search?.(v.back(q), domains) ?? [], v.fwd) : base.search?.(q, domains) ?? [];
      return out;
    },
    pages,
  };
}
