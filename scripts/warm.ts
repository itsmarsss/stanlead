// npm run warm -- --goal "…" --about "…" [--name "…"] [--link url]… [--quiet]
// Runs phase 1 once, live, through the normal runner, so its searches, pages and model answers
// are in the cache. The on-stage run with the same profile and goal is then still a live run
// (phase 1 alone never completes a run, so nothing is replayed) but most calls are cache hits.
// Use exactly the name, about line, links and goal you will type on stage: they're in the prompts.
import { loadDotEnv } from "./load-env";
import { countCached, type CacheKind } from "../lib/cache";
import { startOrReplay } from "../lib/runner";
import { line, parseArgs, runRequest } from "./cli-shared";

const KINDS: CacheKind[] = ["search", "page", "llm"];
const counts = () => Object.fromEntries(KINDS.map(k => [k, countCached(k)])) as Record<CacheKind, number>;

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2), ["--goal", "--about", "--name", "--link", "--quiet"]);
  const before = counts();
  const t0 = Date.now();
  const h = await startOrReplay(runRequest(args, "live"));
  if (!h) throw new Error("The run didn't start");
  let hits = 0, misses = 0;
  await new Promise<void>((resolve, reject) => {
    h.subscribe(-1, e => {
      if (e.type === "debug") { if (e.detail.cache) hits++; else misses++; }
      if (!args.quiet && e.type !== "debug" && e.type !== "stats") console.log(line(e));
      if (e.type === "research.done") resolve();
      if (e.type === "error" && !e.recoverable) reject(new Error(e.message));
    });
  });
  const after = counts();
  const written = KINDS.map(k => `${k} ${after[k] - before[k]}`).join(", ");
  const total = KINDS.reduce((n, k) => n + after[k] - before[k], 0);
  const s = h.snap;
  console.log(`\nWarmed run ${s.id} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`  ${s.targets.length} targets, ${s.stats.people} people, ${s.stats.edgesVerified} verified links, ${s.stats.edgesRejected} rejected`);
  console.log(`  cache entries written: ${total} (${written}); calls ${misses} live, ${hits} already cached`);
  if (total === 0 && misses === 0) console.log("  Everything was already cached: the stage run will be fast.");
  if (!s.targets.length) console.log("  No targets found: try another goal wording before going on stage.");
}

main().then(() => process.exit(0), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
