// pnpm exec tsx scripts/orbit-fixtures.ts — runs the orbit extractor (live fast model) plus the quote
// checks on the hand-labelled pages in eval/fixtures/pages/, then prints precision and recall.
// Targets (#13): 0 accepted links a person marked false, and recall >= 0.6. Exit code 1 on any
// false accept. Needs OPENROUTER_API_KEY and MODEL_FAST; results are cached like any llm() call.
import { loadDotEnv } from "./load-env";
import { loadFixtures, runAll } from "../eval/orbitFixtures";

async function main() {
  loadDotEnv();
  const fixtures = loadFixtures();
  const s = await runAll(fixtures);
  for (const r of s.rows) {
    console.log(`${r.file.padEnd(36)} accepted ${String(r.accepted.length).padStart(2)}  false ${r.falseAccepts.length}  missed ${r.missed.length}  rejected ${r.rejected}`
      + (r.falseAccepts.length ? `\n    FALSE: ${r.falseAccepts.join(", ")}` : "")
      + (r.missed.length ? `\n    missed: ${r.missed.join(", ")}` : ""));
  }
  console.log(`\nprecision ${s.precision.toFixed(2)} (${s.truePositives}/${s.accepted})  recall ${s.recall.toFixed(2)} (${s.truePositives}/${s.truth})  false accepts ${s.falseAccepts}`);
  const synthetic = fixtures.filter(f => f.synthetic).length;
  if (synthetic) console.log(`note: ${synthetic} of ${fixtures.length} fixtures are hand-written smoke tests, not real pages`);
  console.log(s.falseAccepts === 0 && s.recall >= 0.6 ? "PASS" : "FAIL");
  if (s.falseAccepts > 0) process.exitCode = 1;
}

main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
