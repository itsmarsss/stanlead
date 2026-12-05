// npm run eval [-- --live] [--goal <id>] [--goals eval/goals.json] [--corrupt] [--no-report]
//
// The eval (#25, dev/docs/07-cache-ops-testing.md § Checks). Default: OFFLINE on the hand-written
// fake world (eval/fixtures/research/world.ts) behind the fake network, on an in-memory database.
// It costs nothing, and every number it prints is SYNTHETIC. --live runs the goals in
// eval/goals.json for real (~280k tokens each: ask the team first) and refuses without keys.
// --corrupt (offline only) overwrites one cached page after the run, so the edge check must fail.
// Exit codes: 0 pass, 1 a blocking check failed (any hallucination), 2 refused or bad arguments.
import { main, Refused } from "./cli";

main(process.argv.slice(2)).then(code => process.exit(code), e => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(e instanceof Refused ? 2 : 1);
});
