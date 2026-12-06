// Step 7 · Messages and things to talk about (dev/docs/05-pipeline.md § Step 7, D27, #16).
// The top 3 paths in parallel, each with its own 25 s budget: hooks (prefetched, or gathered
// now), then the writing prompt. messages.ready is emitted as each path finishes. Paths 4–5 are
// written when the user opens them (POST /api/messages). Skipped when there are no paths.
// A's style card (D38) is derived once, alongside the hooks; with no writing samples "Your voice"
// falls back to the generic style and a debug event says why; with few or short samples a debug
// event says the voice is weak (messages carry voiceStrength). Round seven: a path to a target
// flagged stale (D47) is skipped while another path is written; it is written if the user asks.
import { hooksFor } from "../hooks";
import { msgKey, styleCardFor, voiceStrength, writeMessages } from "../messages";
import { isFatal } from "../llm";
import type { Path, RunSnapshot } from "../types";
import type { Step, StepCtx } from "./types";
import { timeoutSignal, anySignal } from "../http";

const WRITE_NOW = 3;
const PER_PATH_MS = 25_000;

export const messages: Step = {
  id: "messages",
  label: "Writing your messages",
  timeoutMs: 30_000,
  async run(ctx) {
    const { write: paths, skipped } = pathsToWrite(ctx.snap);
    if (!paths.length) return;
    ctx.progress(`Writing messages for ${paths.length === 1 ? "your path" : `your top ${paths.length} paths`}`);
    const voice = voiceStrength(ctx.snap);
    const note = !voice ? "No writing samples from your links: Your voice uses the generic style"
      : voice.strength === "weak" ? `Your voice is from ${voice.samples} short sample${voice.samples === 1 ? "" : "s"} (${voice.chars} characters): weak` : null;
    if (note) ctx.run.emit({ type: "debug", kind: "messages", detail: { tag: "voice", cache: false, note } });
    for (const p of skipped) {
      const who = ctx.snap.people[p.nodes.at(-1)!]?.name ?? p.id;
      ctx.run.emit({ type: "debug", kind: "messages", detail: {
        tag: "messages.stale", cache: false, note: `${p.id}: no messages yet, ${who} may have moved on (written if asked for)` } });
    }
    // Every path settles before the step ends, so no messages.ready lands after run.completed;
    // one path's failure is reported for that path only, and a fatal error still ends the run.
    const done = await Promise.allSettled(paths.map(p => onePath(ctx, p)));
    const failed = done.flatMap(r => (r.status === "rejected" ? [r.reason as unknown] : []));
    const fatal = failed.find(isFatal);
    if (fatal) throw fatal;
    for (const err of failed) {
      ctx.run.emit({ type: "error", step: "messages", message: `Couldn't write one path's messages: ${err instanceof Error ? err.message : String(err)}`, recoverable: true });
    }
  },
};

/**
 * The top 3 paths, minus any whose target is flagged stale while at least one isn't (the demo run
 * wrote a set for Cole, who had left Shopify and ranked last). POST /api/messages writes a skipped
 * path on request.
 */
export function pathsToWrite(snap: Pick<RunSnapshot, "paths" | "targets">): { write: Path[]; skipped: Path[] } {
  const top = (snap.paths ?? []).slice(0, WRITE_NOW);
  const stale = (p: Path) => !!snap.targets.find(t => t.person.id === p.nodes.at(-1))?.stale;
  if (!top.some(p => !stale(p))) return { write: top, skipped: [] };
  return { write: top.filter(p => !stale(p)), skipped: top.filter(stale) };
}

// Stored as style "mine" either way, so the Results screen's default tab always has messages; with
// no samples its prompt is the generic one (messagesInput), so the Generic tab is a cache hit.
async function onePath(ctx: StepCtx, path: Path) {
  const signal = anySignal(ctx.signal, timeoutSignal(PER_PATH_MS));
  const dId = path.nodes.at(-1)!;
  await Promise.all([hooksFor(ctx.run, dId, signal), styleCardFor(ctx.snap, ctx.run, signal)]);
  const out = await writeMessages(ctx.run, ctx.snap, path, { style: "mine", signal });
  if (!out) {
    const who = ctx.snap.people[path.kind === "known" ? dId : path.nodes[1]]?.name ?? "this path";
    ctx.run.emit({ type: "error", step: "messages", message: `Couldn't write the messages for ${who}`, recoverable: true });
    return;
  }
  ctx.snap.messages[msgKey(path.id, out.messages.style)] = out.messages;
  ctx.run.emit({ type: "messages.ready", pathId: path.id, messages: out.messages, ...(out.flagged ? { flagged: out.flagged } : {}) });
}
