// What `pnpm cli` and `pnpm warm` share: argument parsing, the one-line event printer and
// the run request. Both drive the normal runner (lib/runner.ts); nothing here runs steps.
import type { RunEvent } from "../lib/events";
import type { KnownName } from "../lib/types";
import { DemoLabel, KnownNameSchema, ProfileSchema, type RunRequest } from "../lib/schemas";

export type Args = { goal?: string; about?: string; name?: string; links: string[]; know: string[]; live: boolean; pin?: string; quiet: boolean; deeper: boolean };

export function parseArgs(argv: string[], allowed?: string[]): Args {
  const a: Args = { links: [], know: [], live: false, quiet: false, deeper: false };
  // `pnpm cli -- --goal …` passes the `--` through; `pnpm cli --goal …` doesn't.
  if (argv[0] === "--") argv = argv.slice(1);
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (allowed && !allowed.includes(flag)) throw new Error(`Unknown argument: ${flag}`);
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
    else if (flag === "--pin") a.pin = DemoLabel.parse(val());
    else if (flag === "--quiet") a.quiet = true;
    else if (flag === "--deeper") a.deeper = true;
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return a;
}

// The profile is validated like the API's; the goal isn't held to the API's 5-character
// minimum, so quick checks like --goal "x" work.
export function runRequest(args: Args, mode: RunRequest["mode"]): RunRequest {
  if (!args.goal) throw new Error('--goal is required, e.g. --goal "get a brand deal" --about "beauty creator"');
  return {
    profile: ProfileSchema.parse({ name: profileName(args), about: args.about, links: args.links }),
    goal: args.goal.trim(),
    mode,
    ...(args.know.length ? { knows: args.know.map(knownName) } : {}),
  };
}

// --know "Name[:3|:2]" (D49): the run searches each name against every target and taps a match.
// run-cli.ts still taps the same names if they turn up in the orbit by other means.
export function knownName(flag: string): KnownName {
  const m = flag.match(/^(.*?)(?::([23]))?$/)!;
  return KnownNameSchema.parse({ name: m[1].trim(), closeness: m[2] === "3" ? 3 : 2 });
}

// With --link and no --name, step 1 reads the name from the page (D48). With neither, "You": one
// word on purpose, since the A-side search skips one-word names, so a run never searches the web
// for a placeholder (a live run spent 2 searches on "CLI User").
export const profileName = (args: Pick<Args, "name" | "links">) => args.name ?? (args.links.length ? undefined : "You");

export function line(e: RunEvent): string {
  const head = `[${String(e.seq).padStart(3)} ${(e.t / 1000).toFixed(1).padStart(5)}s] ${e.type}`;
  switch (e.type) {
    case "run.started": return `${head} ${e.runId} phase ${e.phase}${e.replay ? " (replay)" : ""}`;
    case "step.started": return `${head} ${e.step}: ${e.label}`;
    case "step.progress": return `${head} ${e.step}: ${e.message}${e.url ? ` <${e.url}>` : ""}`;
    case "step.completed": return `${head} ${e.step}: ${e.summary} (${e.ms} ms${e.partial ? ", partial" : ""})`;
    case "spec.ready": return `${head} roles: ${e.spec.roles.join(", ")}; orgs: ${e.spec.exampleOrgs.join(", ")}`;
    case "target.found": return `${head} ${e.target.person.name} @ ${e.target.person.org ?? "?"} fit ${e.target.fit} <${e.target.sourceUrl}>`;
    case "person.near": return `${head} ${e.via ? `ring 2 via ${e.via}` : e.ring} ${e.person.name} (${e.person.id}) near ${e.dId}${e.edge ? `: "${e.edge.evidenceQuote}" <${e.edge.evidenceUrl}>` : ""}`;
    case "edge.added": return `${head} ${e.personId} near ${e.dId}${e.via ? ` (via ${e.via})` : ""}: ${e.edge.relation} "${e.edge.evidenceQuote}" <${e.edge.evidenceUrl}>`;
    case "deeper.started": return `${head} around ${e.around.join(", ") || "nobody"} for ${e.dIds.join(", ")} (${e.queries} searches)`;
    case "deeper.done": return `${head} ${e.added} ring-2 people, ${e.paths} paths (${e.ms} ms${e.partial ? ", partial" : ""})`;
    case "person.suggested": return `${head} we think you know ${e.personId} (near ${e.dId})`;
    case "people.merged": return `${head} ${e.from.join(", ")} -> ${e.into}`;
    case "stats":
    case "research.done": return `${head} pages ${e.stats.pagesRead}, verified ${e.stats.edgesVerified}, rejected ${e.stats.edgesRejected}, people ${e.stats.people}`;
    case "path.ranked": return `${head} ${e.paths.length} paths` + e.paths.map(p => `\n    ${p.score.toFixed(2)} ${p.kind} ${p.nodes.join(" -> ")}: ${p.why}`).join("");
    case "messages.ready": return `${head} ${e.pathId}\n    to B: ${e.messages.toB ?? "-"}`
      + `${e.messages.forwardable ? `\n    forward: ${e.messages.forwardable}` : ""}${e.messages.forwardableToD ? `\n    forward to D: ${e.messages.forwardableToD}` : ""}\n    to D: ${e.messages.toD}`;
    case "fallback.ready": return `${head} ${e.fallback.steps.map(s => s.action).join("; ")}`;
    case "debug": return `${head} ${e.kind} ${e.detail.tag} cache=${e.detail.cache}`;
    case "error": return `${head} ${e.recoverable ? "recoverable" : "FATAL"} ${e.step ?? ""}: ${e.message}`;
    default: return head;
  }
}
