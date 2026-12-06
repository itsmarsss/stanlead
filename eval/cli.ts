// The eval's command line (eval/run.ts): arguments, the live-mode refusal, the console table and
// the JSON report. See eval/run.ts for usage.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadDotEnv } from "../scripts/load-env";
import type { Report } from "./harness";

export type Args = { live: boolean; goal?: string; goals: string; corrupt: boolean; report: boolean };

const LIVE_KEYS = ["OPENROUTER_API_KEY", "MODEL_FAST", "MODEL_STRONG", "SEARCH_API_KEY"] as const;

export class Refused extends Error {}

export function parseArgs(argv: string[]): Args {
  const a: Args = { live: false, goals: "eval/goals.json", corrupt: false, report: true };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Refused(`${flag} needs a value`);
      return v;
    };
    if (flag === "--live") a.live = true;
    else if (flag === "--offline") a.live = false;
    else if (flag === "--goal") a.goal = val();
    else if (flag === "--goals") a.goals = val();
    else if (flag === "--corrupt") a.corrupt = true;
    else if (flag === "--no-report") a.report = false;
    else throw new Refused(`Unknown argument: ${flag}`);
  }
  if (a.live && a.corrupt) throw new Refused("--corrupt is offline only: it would overwrite a page in the real cache");
  return a;
}

/** Live needs every key and a goals file with real entries. Throws Refused before anything runs. */
export function liveGoals(args: Args, env: Record<string, string | undefined>) {
  const missing = LIVE_KEYS.filter(k => !env[k]?.trim());
  if (missing.length) {
    throw new Refused(`Live eval refused: ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not set (.env.local, see dev/env.example). Nothing was run.\nRun "pnpm eval" without --live for the offline (synthetic) check.`);
  }
  if (!existsSync(args.goals)) throw new Refused(`Live eval refused: ${args.goals} doesn't exist. Copy eval/goals.example.json and fill it from spike/results. Nothing was run.`);
  const raw = readFileSync(args.goals, "utf8");
  if (/TODO/.test(raw)) throw new Refused(`Live eval refused: ${args.goals} still has TODO entries. Nothing was run.`);
  const goals = JSON.parse(raw) as { id: string | number; profile: { name: string; about?: string; links?: string[] }; goal: string; knows?: string[]; expect?: { pathIncludes?: string[] } }[];
  const picked = goals.filter(g => args.goal === undefined || String(g.id) === args.goal);
  if (!picked.length) throw new Refused(`No goal with id ${args.goal} in ${args.goals}`);
  return picked.map(g => ({
    id: String(g.id), goal: g.goal, knows: g.knows ?? [], expect: g.expect,
    profile: { name: g.profile.name, about: g.profile.about, links: g.profile.links ?? [] },
  }));
}

const secs = (ms: number | null) => (ms === null ? "-" : `${(ms / 1000).toFixed(1)} s`);
const pad = (s: string | number, n: number) => String(s).padEnd(n);

export function format(r: Report): string {
  const out: string[] = [];
  out.push(r.synthetic
    ? "StanLead eval · OFFLINE · SYNTHETIC: the hand-written fake world (eval/fixtures/research/world.ts) on a fake network.\nNo live run happened; no number below is a live measurement."
    : "StanLead eval · LIVE");
  for (const g of r.goals) {
    out.push("", `Goal ${g.id}: "${g.goal}" → ${g.status}${g.error ? ` (${g.error})` : ""}, run ${g.runId ?? "-"}, ${g.paths} paths, ${g.modelCalls} model calls`);
    if (g.corrupted) out.push(`  --corrupt: overwrote the cached page ${g.corrupted}`);
    out.push(`  ${pad("Check", 48)}${pad("checked", 9)}${pad("failed", 8)}skipped`);
    for (const c of g.checks) {
      out.push(`  ${pad(c.name + (c.blocking ? "" : " (not blocking)"), 48)}${pad(c.checked, 9)}${pad(c.failures.length, 8)}${c.skipped ?? "-"}`);
      for (const f of c.failures) out.push(`      FAIL ${f}`);
    }
    out.push(`  Pipeline guards: ${g.rejectedEdges} edge${g.rejectedEdges === 1 ? "" : "s"} rejected at extraction; model audit caught ${g.caught.length} bad model output${g.caught.length === 1 ? "" : "s"}:`);
    for (const c of g.caught) out.push(`      [${c.where}] ${c.kind}: ${c.detail}`);
    out.push(`  Recognition: ${g.recognised.length}/${g.knows.length} known names in the orbit${g.recognised.length ? ` (${g.recognised.join(", ")})` : ""}; tapped ${g.tapped.length}`);
    out.push(`  Times${r.synthetic ? " (synthetic, fake network)" : ""}: first person ${secs(g.timings.firstPersonMs)} · phase 1 ${secs(g.timings.phase1Ms)} · phase 2 ${secs(g.timings.phase2Ms)}`);
    out.push(`  Demo path in top 3: ${g.demoPathTop3 === null ? "not expected" : g.demoPathTop3 ? "yes" : "NO"}`);
  }
  const s = r.summary, m = s.medianMs;
  out.push("", `Summary${r.synthetic ? " (SYNTHETIC)" : ""}: ${s.edgesChecked} edges re-verified, ${s.blockingFailures} blocking failures, ${s.caught} bad model outputs caught`);
  out.push(`  Recognition yield: ${s.recognitionYield.withRecognised}/${s.recognitionYield.goals} goals with a recognised person`);
  out.push(`  Median: first person ${secs(m.firstPersonMs)} · phase 1 ${secs(m.phase1Ms)} · phase 2 ${secs(m.phase2Ms)}${r.synthetic ? "" : "  (targets: ≤ 35 s · ≤ 75 s · ≤ 30 s)"}`);
  out.push(`  Demo path in top 3: ${s.demoPathTop3 === null ? "not expected" : s.demoPathTop3 ? "yes" : "NO"}`);
  out.push(s.blockingFailures ? "FAIL: something the run would show isn't backed by its source." : "PASS: every link, receipt and card checked is backed by its source.");
  return out.join("\n");
}

export async function main(argv: string[]): Promise<number> {
  const args = parseArgs(argv);
  // The eval's taps are scripted, not a user's: never remembered or recalled (D40).
  process.env.MEMORY ??= "0";
  let report: Report;
  if (args.live) {
    loadDotEnv();
    const goals = liveGoals(args, process.env);
    const { evalLive } = await import("./harness");
    report = await evalLive(goals);
  } else {
    if (args.goal !== undefined) throw new Refused("--goal picks a goal from eval/goals.json: add --live. Offline always runs the fake world's goals.");
    // Fake keys for the fake network only, and a throwaway database; set before lib/env.ts is read.
    Object.assign(process.env, {
      CACHE_PATH: ":memory:", OPENROUTER_API_KEY: "sk-offline-fake", MODEL_FAST: "fake/fast", MODEL_STRONG: "fake/strong",
      SEARCH_PROVIDER: "exa", SEARCH_API_KEY: "offline-fake", JINA_API_KEY: "",
    });
    const { evalOffline } = await import("./harness");
    report = await evalOffline({ corrupt: args.corrupt });
  }
  console.log(format(report));
  if (args.report) {
    const dir = path.resolve("eval/reports");
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${report.startedAt.replace(/[:.]/g, "-")}${report.synthetic ? "-synthetic" : ""}.json`);
    writeFileSync(file, JSON.stringify(report, null, 2));
    console.log(`Report: ${path.relative(process.cwd(), file)}`);
  }
  return report.summary.blockingFailures ? 1 : 0;
}
