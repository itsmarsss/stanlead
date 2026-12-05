// npm run cli -- --goal "…" --about "…" [--name "…"] [--link url]… [--know "Name"]… [--live]
// Runs a whole run in-process: phase 1 streams, people matching --know are tapped as their
// person.near arrives, then phase 2 runs and prints the paths and messages.
import { loadDotEnv } from "./load-env";
import type { RunEvent } from "../lib/events";
import { applyKnow, phase2, startOrReplay } from "../lib/runner";
import { ProfileSchema, type RunRequest } from "../lib/schemas";

type Args = { goal?: string; about?: string; name: string; links: string[]; know: string[]; live: boolean };

function parseArgs(argv: string[]): Args {
  const a: Args = { name: "CLI User", links: [], know: [], live: false };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${flag} needs a value`);
      return v;
    };
    if (flag === "--goal") a.goal = val();
    else if (flag === "--about") a.about = val();
    else if (flag === "--name") a.name = val();
    else if (flag === "--link") a.links.push(val());
    else if (flag === "--know") a.know.push(val());
    else if (flag === "--live") a.live = true;
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return a;
}

function line(e: RunEvent): string {
  const head = `[${String(e.seq).padStart(3)} ${(e.t / 1000).toFixed(1).padStart(5)}s] ${e.type}`;
  switch (e.type) {
    case "run.started": return `${head} ${e.runId} phase ${e.phase}${e.replay ? " (replay)" : ""}`;
    case "step.started": return `${head} ${e.step}: ${e.label}`;
    case "step.progress": return `${head} ${e.step}: ${e.message}${e.url ? ` <${e.url}>` : ""}`;
    case "step.completed": return `${head} ${e.step}: ${e.summary} (${e.ms} ms${e.partial ? ", partial" : ""})`;
    case "spec.ready": return `${head} roles: ${e.spec.roles.join(", ")}; orgs: ${e.spec.exampleOrgs.join(", ")}`;
    case "target.found": return `${head} ${e.target.person.name} @ ${e.target.person.org ?? "?"} fit ${e.target.fit} <${e.target.sourceUrl}>`;
    case "person.near": return `${head} ${e.ring} ${e.person.name} (${e.person.id}) near ${e.dId}${e.edge ? `: "${e.edge.evidenceQuote}"` : ""}`;
    case "person.suggested": return `${head} we think you know ${e.personId} (near ${e.dId})`;
    case "people.merged": return `${head} ${e.from.join(", ")} -> ${e.into}`;
    case "stats":
    case "research.done": return `${head} pages ${e.stats.pagesRead}, verified ${e.stats.edgesVerified}, rejected ${e.stats.edgesRejected}, people ${e.stats.people}`;
    case "path.ranked": return `${head} ${e.paths.length} paths` + e.paths.map(p => `\n    ${p.score.toFixed(2)} ${p.kind} ${p.nodes.join(" -> ")}: ${p.why}`).join("");
    case "messages.ready": return `${head} ${e.pathId}\n    to B: ${e.messages.toB ?? "-"}\n    to D: ${e.messages.toD}`;
    case "fallback.ready": return `${head} ${e.fallback.steps.map(s => s.action).join("; ")}`;
    case "debug": return `${head} ${e.kind} ${e.detail.tag} cache=${e.detail.cache}`;
    case "error": return `${head} ${e.recoverable ? "recoverable" : "FATAL"} ${e.step ?? ""}: ${e.message}`;
    default: return head;
  }
}

async function main() {
  loadDotEnv();
  const args = parseArgs(process.argv.slice(2));
  if (!args.goal) throw new Error('--goal is required, e.g. npm run cli -- --goal "get a brand deal" --about "beauty creator"');
  // The profile is validated like the API's; the goal isn't held to the API's 5-character
  // minimum, so quick checks like --goal "x" work.
  const req: RunRequest = {
    profile: ProfileSchema.parse({ name: args.name, about: args.about, links: args.links }),
    goal: args.goal.trim(),
    mode: args.live ? "live" : "auto",
  };
  const h = await startOrReplay(req);
  if (!h) throw new Error("Nothing cached to replay");

  const want = args.know.map(n => n.trim().toLowerCase());
  const tapped = new Set<string>();
  const done = new Promise<void>((resolve, reject) => {
    h.subscribe(-1, e => {
      console.log(line(e));
      if (e.type === "person.near" && want.includes(e.person.name.trim().toLowerCase()) && !tapped.has(e.person.id)) {
        tapped.add(e.person.id);
        const r = applyKnow(h, { personId: e.person.id, closeness: 2 });
        console.log(`    tapped ${e.person.name}: ${r.ok ? "ok" : r.error}`);
      }
      if (e.type === "research.done") void phase2(h);
      if (e.type === "run.completed") resolve();
      if (e.type === "error" && !e.recoverable) reject(new Error(e.message));
    });
  });
  await done;
  const missed = args.know.filter(n => ![...tapped].some(id => h.snap.people[id]?.name.toLowerCase() === n.toLowerCase()));
  if (missed.length) console.log(`Not found in the orbit: ${missed.join(", ")}`);
  console.log(`\nRun ${h.snap.id}: ${h.snap.status}, ${h.events.length} events`);
}

main().then(() => process.exit(0), e => { console.error(String(e instanceof Error ? e.message : e)); process.exit(1); });
