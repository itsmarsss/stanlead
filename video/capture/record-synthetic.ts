// Copied into the throwaway app copy (/tmp/bridge-video-app/scripts/) by setup-app.sh and run there.
//
// Same as scripts/record-demo.ts (a SYNTHETIC run of the real pipeline over the hand-written fake
// world in eval/fixtures/research/world.ts, brand names already swapped by setup-app.sh), plus one
// thing the video needs: the "Generic" style of each path's messages, written by the same
// writeMessages() the POST /api/messages route uses, against the same fake model. It is stored in
// the run's snapshot exactly where that route stores it, so the Your voice / Generic toggle on
// /?run=<id> works offline. Prints the run id on the last line.
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DEMO_TAPS, GOAL, PROFILE, world } from "../eval/fixtures/research/world";
import { fakeNet } from "../lib/testing/fakeFetch";

const latency = (url: string) =>
  url.startsWith("https://openrouter.ai/") ? 1_400 : url === "https://api.exa.ai/search" ? 500 : 400;

async function main() {
  const target = resolve(process.argv[2] ?? "./data/bridge.db");
  Object.assign(process.env, {
    CACHE_PATH: ":memory:", OPENROUTER_API_KEY: "sk-offline-fake", MODEL_FAST: "fake/fast", MODEL_STRONG: "fake/strong",
    SEARCH_PROVIDER: "exa", SEARCH_API_KEY: "offline-fake", JINA_API_KEY: "",
  });
  const { db, MIGRATIONS, saveSnapshot } = await import("../lib/db");
  const { applyKnow, createRun, phase2 } = await import("../lib/runner");
  const { writeMessages, msgKey } = await import("../lib/messages");
  const { hooksFor } = await import("../lib/hooks");

  fakeNet(world, latency);
  const h = createRun(PROFILE, GOAL);
  await h.phase1Done;
  for (const [name, t] of Object.entries(DEMO_TAPS)) {
    const p = Object.values(h.snap.people).find(x => x.name === name);
    if (!p) throw new Error(`${name} isn't in the recorded orbit`);
    const r = applyKnow(h, { personId: p.id, ...t });
    if (!r.ok) throw new Error(r.error);
  }
  await phase2(h);
  if (h.snap.status !== "completed") throw new Error(`The recorded run ended ${h.snap.status}`);
  for (const path of h.snap.paths ?? []) {
    await hooksFor(h, path.nodes.at(-1)!);
    const out = await writeMessages(undefined, h.snap, path, { style: "generic" });
    if (out) h.snap.messages[msgKey(path.id, "generic")] = out.messages;
  }
  saveSnapshot(h.snap);

  const src = db();
  const run = src.prepare("SELECT * FROM runs WHERE id = ?").get(h.snap.id) as Record<string, unknown>;
  const evs = src.prepare("SELECT * FROM run_events WHERE run_id = ? ORDER BY seq").all(h.snap.id) as Record<string, unknown>[];
  mkdirSync(dirname(target), { recursive: true });
  const out = new Database(target);
  out.pragma("journal_mode = WAL");
  out.exec(MIGRATIONS);
  out.transaction(() => {
    out.prepare("DELETE FROM run_events WHERE run_id IN (SELECT id FROM runs WHERE pinned_label = 'demo')").run();
    out.prepare("DELETE FROM runs WHERE pinned_label = 'demo'").run();
    out.prepare(`INSERT INTO runs (id, run_key, source_run_id, profile, goal, status, snapshot, created_at, updated_at, pinned_label)
      VALUES (@id, @run_key, @source_run_id, @profile, @goal, @status, @snapshot, @created_at, @updated_at, 'demo')`).run(run);
    const ins = out.prepare("INSERT INTO run_events (run_id, seq, phase, t, event) VALUES (@run_id, @seq, @phase, @t, @event)");
    for (const e of evs) ins.run(e);
  })();
  out.close();
  console.log(`paths: ${(h.snap.paths ?? []).map(p => p.id).join(", ")}; generic: ${Object.keys(h.snap.messages).filter(k => k.endsWith("#generic")).length}`);
  console.log(h.snap.id);
}

main().then(() => process.exit(0), e => { console.error(String(e instanceof Error ? e.stack ?? e.message : e)); process.exit(1); });
