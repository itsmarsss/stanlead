// npx tsx scripts/record-demo.ts [--label demo] [--db ./data/bridge.db]
//
// Records a SYNTHETIC demo run and pins it, so /?demo=<label> and "Use cached demo" replay
// offline with no keys. The run comes from the hand-written fake world in
// eval/fixtures/research/world.ts (placeholder people, pages and model replies, never a live
// result), recorded on an in-memory database with believable network delays. Only the run and its
// events are copied into the target database: none of the fake search, page or model results
// touch its cache. To replay it, submit the pre-filled goal and tap the people this prints.
//
// To pin a REAL run once keys exist: npm run cli -- --goal "…" --name "…" [--link …] --know "Name:3" --pin demo
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DEMO_TAPS, GOAL, PROFILE, world } from "../eval/fixtures/research/world";
import { fakeNet } from "../lib/testing/fakeFetch";

type Args = { label: string; db: string };

function parseArgs(argv: string[]): Args {
  const a: Args = { label: "demo", db: process.env.CACHE_PATH || "./data/bridge.db" };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i + 1];
    if (argv[i] === "--label" && v) { a.label = v; i++; }
    else if (argv[i] === "--db" && v) { a.db = v; i++; }
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return a;
}

// Roughly live pacing, so the replay (at REPLAY_SPEED) still visibly streams.
const latency = (url: string) =>
  url.startsWith("https://openrouter.ai/") ? 1_400 : url === "https://api.exa.ai/search" ? 500 : 400;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const target = resolve(args.db);
  // Fake credentials for the fake network only; set before lib/env.ts is first read.
  Object.assign(process.env, {
    CACHE_PATH: ":memory:", OPENROUTER_API_KEY: "sk-offline-fake", MODEL_FAST: "fake/fast", MODEL_STRONG: "fake/strong",
    SEARCH_PROVIDER: "exa", SEARCH_API_KEY: "offline-fake", JINA_API_KEY: "",
  });
  const { DemoLabel } = await import("../lib/schemas");
  const label = DemoLabel.parse(args.label);
  const { db, MIGRATIONS } = await import("../lib/db");
  const { applyKnow, createRun, phase2 } = await import("../lib/runner");

  fakeNet(world, latency);
  const t0 = Date.now();
  const h = createRun(PROFILE, GOAL);
  h.subscribe(-1, e => { if (e.type !== "debug" && e.type !== "stats") console.log(`  ${(e.t / 1000).toFixed(1).padStart(5)}s ${e.type}`); });
  await h.phase1Done;
  for (const [name, t] of Object.entries(DEMO_TAPS)) {
    const p = Object.values(h.snap.people).find(x => x.name === name);
    if (!p) throw new Error(`${name} isn't in the recorded orbit`);
    const r = applyKnow(h, { personId: p.id, ...t });
    if (!r.ok) throw new Error(r.error);
  }
  await phase2(h);
  if (h.snap.status !== "completed") throw new Error(`The recorded run ended ${h.snap.status}`);

  const src = db();
  const run = src.prepare("SELECT * FROM runs WHERE id = ?").get(h.snap.id) as Record<string, unknown>;
  const evs = src.prepare("SELECT * FROM run_events WHERE run_id = ? ORDER BY seq").all(h.snap.id) as Record<string, unknown>[];
  mkdirSync(dirname(target), { recursive: true });
  const out = new Database(target);
  out.pragma("journal_mode = WAL");
  out.exec(MIGRATIONS);
  out.transaction(() => {
    out.prepare(`INSERT INTO runs (id, run_key, source_run_id, profile, goal, status, snapshot, created_at, updated_at, pinned_label)
      VALUES (@id, @run_key, @source_run_id, @profile, @goal, @status, @snapshot, @created_at, @updated_at, NULL)`).run(run);
    const ins = out.prepare("INSERT INTO run_events (run_id, seq, phase, t, event) VALUES (@run_id, @seq, @phase, @t, @event)");
    for (const e of evs) ins.run(e);
    out.prepare("UPDATE runs SET pinned_label = NULL WHERE pinned_label = ?").run(label);
    out.prepare("UPDATE runs SET pinned_label = ? WHERE id = ?").run(label, h.snap.id);
  })();
  out.close();

  console.log(`\nRecorded ${h.snap.id} (synthetic, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${evs.length} events) and pinned it as "${label}" in ${target}.`);
  console.log(`Open /?demo=${label}, submit the pre-filled goal, then tap (same people, same closeness, so phase 2 replays too):`);
  for (const [name, t] of Object.entries(DEMO_TAPS)) console.log(`  - ${name}: ${t.closeness === 3 ? "Know well" : "Know a bit"}`);
  console.log(`Different taps run phase 2 live, which needs keys.`);
}

main().then(() => process.exit(0), e => { console.error(String(e instanceof Error ? e.stack ?? e.message : e)); process.exit(1); });
