// Summarise spike results for DEVLOG and the #2 recommendation.
// Usage: npx tsx spike/summarize.ts [--dir spike/results]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SPIKE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const dir = argv.indexOf("--dir") >= 0 ? resolve(argv[argv.indexOf("--dir") + 1]) : join(SPIKE, "results");

if (!existsSync(dir)) { console.error(`No results directory at ${dir}. Run spike/recognition.ts first.`); process.exit(1); }
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
if (!files.length) { console.error(`No result files in ${dir}.`); process.exit(1); }
const runs = files.map((f) => ({ file: f, r: JSON.parse(readFileSync(join(dir, f), "utf8")) }));

const pct = (x: number) => `${Math.round(x * 100)}%`;
console.log("| # | Goal type | Sensible targets | Orbit size (distinct) | Recognised | Time | Quote-check failures |");
console.log("|---|---|---|---|---|---|---|");
let hits = 0;
const byType: Record<string, number> = {};
const knownTargets: string[] = [];
for (const { r } of runs) {
  // A person can sit in several targets' orbits: count distinct people, and each query type once per person.
  const key = (n: string) => n.toLowerCase().replace(/\s+/g, " ").trim();
  const knownTypes = new Map<string, Set<string>>();
  for (const p of r.orbit.filter((p: any) => p.known)) {
    const s = knownTypes.get(key(p.name)) ?? new Set<string>();
    for (const f of p.foundBy) s.add(f.queryType);
    knownTypes.set(key(p.name), s);
  }
  const known = [...knownTypes.keys()];
  if (known.length) hits++;
  for (const s of knownTypes.values()) for (const qt of s) byType[qt] = (byType[qt] ?? 0) + 1;
  const orbitSize = new Set(r.orbit.map((p: any) => key(p.name))).size;
  for (const t of r.targets) if (t.known) knownTargets.push(`goal ${r.n}: ${t.name}`);
  const qc = r.quoteCheck, tried = qc.orbitPassed + qc.orbitFailed;
  console.log(`| ${r.n} | ${r.goal.type ?? r.goal.goal.slice(0, 30)} | ${r.targets.filter((t: any) => t.sensible).length}/${r.targets.length} | ${orbitSize} | ${known.length} | ${(r.timings.totalMs / 1000).toFixed(0)} s | ${pct(qc.orbitFailureRate)} (${qc.orbitFailed}/${tried}) |`);
}

const total = runs.length;
console.log(`\n**Headline:** ${hits}/${total} goals with at least one recognised person in the top-3 targets' orbits.`);
// 07 § The spike: the rule is stated out of 10 goals; scale when fewer ran and say so.
const outOf10 = total === 10 ? hits : Math.round((hits / total) * 10);
const rec = outOf10 >= 5 ? "go as planned: recognition is the core"
  : outOf10 >= 3 ? "#30 (mutuals screenshot booster) becomes P0"
  : "#30 and #31 both become P0, plus a team review of the flow";
console.log(`**Recommendation:** ${rec}.${total === 10 ? "" : ` (Only ${total} goal(s) ran; scaled to ${outOf10}/10, so treat this as provisional.)`}`);

const types = Object.entries(byType).sort((a, b) => b[1] - a[1]);
console.log(`**Query types that found recognised people:** ${types.length ? types.map(([t, c]) => `${t} ${c}`).join(", ") : "none"} (each recognised person counts once per query type that found them).`);
if (knownTargets.length) console.log(`**Targets known directly** (not counted in the headline): ${knownTargets.join("; ")}`);
if (runs.some(({ r }) => r.dryRun)) console.log("\nNOTE: includes dry-run results (canned data). Do not report these numbers.");
