// pnpm exec tsx scripts/llm-smoke.ts — calls both tiers with a tiny schema and prints the JSON,
// tokens and time. Run it twice: the second run must be all cache hits (no network).
import { z } from "zod";
import { loadDotEnv } from "./load-env";
import { llm } from "../lib/llm";
import { RunHandle } from "../lib/registry";
import { emptySnapshot } from "../lib/testing/ctx";

const Schema = z.object({ city: z.string(), country: z.string(), population_millions: z.number() });

async function main() {
  loadDotEnv();
  const h = new RunHandle(emptySnapshot({ name: "smoke", links: [] }, "llm smoke test"));
  h.subscribe(-1, e => {
    if (e.type !== "debug") return;
    const d = e.detail;
    console.log(`  debug: ${d.tag} cache=${d.cache} model=${d.model ?? "?"}` +
      (d.cache ? "" : ` in=${d.inTok} out=${d.outTok} ms=${d.ms}`));
  });
  for (const tier of ["fast", "strong"] as const) {
    const t0 = Date.now();
    const out = await llm({
      tier, tag: "smoke",
      prompt: 'What is the capital of Canada? Return JSON {"city","country","population_millions"} (city population, a number).',
      schema: Schema,
    }, h);
    console.log(`${tier}: ${JSON.stringify(out)} (${Date.now() - t0} ms)`);
    if (!out) process.exitCode = 1;
  }
}

main().catch(e => { console.error(String(e)); process.exit(1); });
