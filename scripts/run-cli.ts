// pnpm cli --goal "…" --about "…" [--name "…"] [--link url]… [--know "Name[:3|:2]"]… [--live] [--deeper] [--pin label]
// Runs a whole run in-process: phase 1 streams, people matching --know are tapped as their
// person.near arrives (closeness 2 unless ":3"), then phase 2 runs and prints the paths and
// messages. --pin pins the completed run as a demo (/?demo=label replays it); a replay can't be
// pinned, so pin with --live. --deeper runs the go-deeper pass (D50) after phase 1 and before phase 2.
import { loadDotEnv } from "./load-env";
import { pinRun } from "../lib/db";
import { applyKnow, deeper, phase2, startOrReplay } from "../lib/runner";
import { line, parseArgs, runRequest } from "./cli-shared";

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2), ["--goal", "--about", "--name", "--link", "--know", "--live", "--pin", "--deeper"]);
  const h = await startOrReplay(runRequest(args, args.live ? "live" : "auto"));
  if (!h) throw new Error("Nothing cached to replay");

  const want = new Map(args.know.map(k => {
    const m = k.match(/^(.*?)(?::([23]))?$/)!;
    return [m[1].trim().toLowerCase(), (m[2] === "3" ? 3 : 2) as 2 | 3];
  }));
  const tapped = new Set<string>();
  const done = new Promise<void>((resolve, reject) => {
    h.subscribe(-1, e => {
      console.log(line(e));
      const closeness = e.type === "person.near" ? want.get(e.person.name.trim().toLowerCase()) : undefined;
      if (e.type === "person.near" && closeness && !tapped.has(e.person.id)) {
        tapped.add(e.person.id);
        const r = applyKnow(h, { personId: e.person.id, closeness });
        console.log(`    tapped ${e.person.name}: ${r.ok ? "ok" : r.error}`);
      }
      if (e.type === "research.done") void (args.deeper ? deeper(h).then(() => phase2(h)) : phase2(h));
      if (e.type === "run.completed") resolve();
      if (e.type === "error" && !e.recoverable) reject(new Error(e.message));
    });
  });
  await done;
  const missed = [...want.keys()].filter(n => ![...tapped].some(id => h.snap.people[id]?.name.toLowerCase() === n));
  if (missed.length) console.log(`Not found in the orbit: ${missed.join(", ")}`);
  console.log(`\nRun ${h.snap.id}: ${h.snap.status}, ${h.events.length} events${h.snap.sourceRunId ? ` (a replay of ${h.snap.sourceRunId})` : ""}`);
  if (args.pin) {
    if (h.snap.status !== "completed" || h.snap.sourceRunId) throw new Error("Only a completed live run can be pinned: run again with --live");
    pinRun(h.snap.id, args.pin);
    console.log(`Pinned as "${args.pin}": open /?demo=${args.pin}`);
  }
}

main().then(() => process.exit(0), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
