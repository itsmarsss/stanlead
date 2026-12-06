// Step 8 · Earn a link (dev/docs/05-pipeline.md § Step 8, #17). Runs only when step 6 found no
// paths: three public steps toward the focused target (else D1), each tied to one of its hooks.
// With no hooks, the steps are built from the pages that found the target (its source quote,
// org evidence and verified edges) instead; a step whose url isn't one of the urls given to
// the model is dropped. Only a target with neither hooks nor sources gets steps: [].
import { hooksFor } from "../hooks";
import { llm } from "../llm";
import { fallbackPrompt } from "../prompts/fallback";
import { canonicalUrl } from "../search";
import type { Fallback, RunSnapshot } from "../types";
import type { Step, StepCtx } from "./types";

const MAX_STEPS = 3;
const MAX_SOURCES = 5;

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
  if (!d) return emit(ctx, { dId, steps: [] });
  const sources = hooks.length ? [] : targetSources(snap, dId);
  if (!hooks.length && !sources.length) return emit(ctx, { dId, steps: [] });

  const target = snap.targets.find(t => t.person.id === dId);
  const out = await llm({
    tier: "strong", tag: "fallback", signal: ctx.signal, schema: fallbackPrompt.schema,
    prompt: fallbackPrompt.build({
      aName: snap.people.a?.name ?? snap.profile.name,
      aboutA: snap.normalized?.aboutA || snap.profile.about || "",
      d: { name: d.name, headline: d.headline, org: d.org, ...(target?.fitReason ? { why: target.fitReason } : {}) },
      intent: snap.normalized?.goal.intent ?? snap.goal,
      hooks,
      ...(sources.length ? { sources } : {}),
      ...(snap.normalized?.offers?.length ? { offers: snap.normalized.offers, audience: snap.normalized.audience } : {}),
    }),
  }, ctx.run);
  const allowed = hooks.length ? hooks.map(h => h.url) : sources.map(s => s.url);
  const byUrl = new Map(allowed.map(u => [canonicalUrl(u), u]));
  const steps = (out?.steps ?? [])
    .filter(s => s.action.trim() && byUrl.has(canonicalUrl(s.url)))
    .map(s => ({ action: s.action.trim(), where: s.where.trim(), url: byUrl.get(canonicalUrl(s.url))!, why: s.why.trim() }))
    .slice(0, MAX_STEPS);
  emit(ctx, { dId, steps });
}

/** Checked pages about the target: the quote that found them, their org evidence, their verified edges. */
export function targetSources(snap: RunSnapshot, dId: string): { url: string; quote: string; date?: string }[] {
  const t = snap.targets.find(x => x.person.id === dId);
  const d = snap.people[dId];
  const all = [
    ...(t?.sourceUrl && t.sourceQuote ? [{ url: t.sourceUrl, quote: t.sourceQuote }] : []),
    ...(d?.orgEvidence && d.orgEvidence.via !== "import" ? [{ url: d.orgEvidence.url, quote: d.orgEvidence.quote }] : []),
    ...snap.edges.filter(e => (e.from === dId || e.to === dId) && e.from !== "a" && e.to !== "a")
      .map(e => ({ url: e.evidenceUrl, quote: e.evidenceQuote, ...(e.pageDate !== "unknown" ? { date: e.pageDate } : {}) })),
  ];
  const seen = new Set<string>();
  return all.filter(s => /^https?:\/\//.test(s.url) && s.quote.trim() && !seen.has(canonicalUrl(s.url)) && seen.add(canonicalUrl(s.url))).slice(0, MAX_SOURCES);
}

function emit(ctx: StepCtx, f: Fallback) {
  ctx.snap.fallback = f;
  ctx.run.emit({ type: "fallback.ready", fallback: f });
}
