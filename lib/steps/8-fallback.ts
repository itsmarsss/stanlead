// Step 8 · Earn a link (dev/docs/05-pipeline.md § Step 8, #17). Runs only when step 6 found no
// paths: three public steps toward the focused target (else D1), each tied to one of its hooks.
// A step whose url isn't a hook url is dropped; with no hooks, steps is [].
import { hooksFor } from "../hooks";
import { llm } from "../llm";
import { fallbackPrompt } from "../prompts/fallback";
import { canonicalUrl } from "../search";
import type { Fallback } from "../types";
import type { Step, StepCtx } from "./types";

const MAX_STEPS = 3;

export const fallback: Step = {
  id: "fallback",
  label: "Planning how to earn a link",
  timeoutMs: 20_000,
  run,
};

async function run(ctx: StepCtx) {
  const snap = ctx.snap;
  if (snap.paths?.length) return;
  const focus = snap.focusD && snap.people[snap.focusD] ? snap.focusD : undefined;
  const dId = focus ?? snap.targets[0]?.person.id;
  if (!dId) return emit(ctx, { dId: "", steps: [] });
  const d = snap.people[dId];
  ctx.progress(`Looking for ways to get on ${d?.name ?? "their"}'s radar`);
  const hooks = await hooksFor(ctx.run, dId, ctx.signal);
  if (!hooks.length || !d) return emit(ctx, { dId, steps: [] });

  const out = await llm({
    tier: "strong", tag: "fallback", signal: ctx.signal, schema: fallbackPrompt.schema,
    prompt: fallbackPrompt.build({
      aName: snap.people.a?.name ?? snap.profile.name,
      d: { name: d.name, headline: d.headline, org: d.org },
      intent: snap.normalized?.goal.intent ?? snap.goal,
      hooks,
    }),
  }, ctx.run);
  const byUrl = new Map(hooks.map(h => [canonicalUrl(h.url), h.url]));
  const steps = (out?.steps ?? [])
    .filter(s => s.action.trim() && byUrl.has(canonicalUrl(s.url)))
    .map(s => ({ action: s.action.trim(), where: s.where.trim(), url: byUrl.get(canonicalUrl(s.url))!, why: s.why.trim() }))
    .slice(0, MAX_STEPS);
  emit(ctx, { dId, steps });
}

function emit(ctx: StepCtx, f: Fallback) {
  ctx.snap.fallback = f;
  ctx.run.emit({ type: "fallback.ready", fallback: f });
}
