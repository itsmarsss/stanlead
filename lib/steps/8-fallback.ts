// Step 8 · Earn a link (dev/docs/05-pipeline.md § Step 8, #17). Runs only when step 6 found no
// paths: three public steps toward the focused target (else D1), each tied to one of its hooks.
// With no hooks, the steps are built from the pages that found the target (its source quote,
// org evidence and verified edges) instead; a step whose url isn't one of the urls given to
// the model is dropped. Only a target with neither hooks nor sources gets steps: [].
// A target marked stale in step 6 (D47) is passed over for the best one that still fits; when
// it's the only one, the plan is told the fit may no longer hold and the note says so.
// With no target at all, the plan says how to find who can say yes, from the spec and the pages
// step 3 read (snap.searchSources); with none of those either, one honest sentence (`note`).
import { hooksFor } from "../hooks";
import { llm } from "../llm";
import { fallbackPrompt } from "../prompts/fallback";
import { canonicalUrl, domainOf } from "../search";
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
  const dId = earnTarget(snap);
  if (!dId) return noTarget(ctx);
  const d = snap.people[dId];
  ctx.progress(`Looking for ways to get on ${d?.name ?? "their"}'s radar`);
  const hooks = await hooksFor(ctx.run, dId, ctx.signal);
  if (!d) return emit(ctx, { dId, steps: [] });
  const sources = hooks.length ? [] : targetSources(snap, dId);

  const target = snap.targets.find(t => t.person.id === dId);
  const stale = target?.stale;
  const note = stale ? `${d.name} may no longer fit: ${stale.reason}.` : undefined;
  if (!hooks.length && !sources.length) return emit(ctx, { dId, steps: [], ...(note ? { note } : {}) });
  const why = stale
    ? `${target.fitReason ? `${target.fitReason}. ` : ""}But their own latest post says they may no longer fit: ${stale.reason}. Do not plan as if they do; plan only what still makes sense.`
    : target?.fitReason;
  const out = await llm({
    tier: "strong", tag: "fallback", signal: ctx.signal, schema: fallbackPrompt.schema,
    prompt: fallbackPrompt.build({
      aName: snap.people.a?.name ?? snap.profile.name,
      aboutA: snap.normalized?.aboutA || snap.profile.about || "",
      d: { name: d.name, headline: d.headline, org: d.org, ...(why ? { why } : {}) },
      intent: snap.normalized?.goal.intent ?? snap.goal,
      hooks,
      ...(sources.length ? { sources } : {}),
      ...(snap.normalized?.offers?.length ? { offers: snap.normalized.offers, audience: snap.normalized.audience } : {}),
    }),
  }, ctx.run);
  emit(ctx, { dId, steps: keepSourced(out?.steps, hooks.length ? hooks.map(h => h.url) : sources.map(s => s.url)), ...(note ? { note } : {}) });
}

/** The focused target, else the first target; a stale one (D47) only when no other target still fits. */
export function earnTarget(snap: Pick<RunSnapshot, "focusD" | "people" | "targets">): string | undefined {
  const focus = snap.focusD && snap.people[snap.focusD] ? snap.focusD : undefined;
  const stale = new Set(snap.targets.filter(t => t.stale).map(t => t.person.id));
  if (focus && !stale.has(focus)) return focus;
  return snap.targets.find(t => !stale.has(t.person.id))?.person.id ?? focus ?? snap.targets[0]?.person.id;
}

type Step8 = Fallback["steps"][number];

// A step whose url isn't one of the urls given to the model is dropped (rule 3).
function keepSourced(steps: Step8[] | undefined, allowed: string[]): Step8[] {
  const byUrl = new Map(allowed.map(u => [canonicalUrl(u), u]));
  return (steps ?? [])
    .filter(s => s.action.trim() && byUrl.has(canonicalUrl(s.url)))
    .map(s => ({ action: s.action.trim(), where: s.where.trim(), url: byUrl.get(canonicalUrl(s.url))!, why: s.why.trim() }))
    .slice(0, MAX_STEPS);
}

export const NO_SOURCES_NOTE = "Bridge found no public pages for this goal, so there's nothing sourced to plan from yet: try naming an organisation or a person in the goal.";

/** No target at all: how to find who can say yes this week, from the spec and the pages step 3 read. Never empty. */
async function noTarget(ctx: StepCtx) {
  const snap = ctx.snap;
  const sources = snap.searchSources ?? [];
  if (!sources.length) return emit(ctx, { dId: "", steps: [], note: NO_SOURCES_NOTE });
  ctx.progress("Planning how to find who can say yes");
  const spec = snap.spec;
  const out = await llm({
    tier: "strong", tag: "fallback", signal: ctx.signal, schema: fallbackPrompt.schema,
    prompt: fallbackPrompt.buildNoTarget({
      aName: snap.people.a?.name ?? snap.profile.name,
      aboutA: snap.normalized?.aboutA || snap.profile.about || "",
      intent: snap.normalized?.goal.intent ?? snap.goal,
      roles: spec?.roles ?? [], orgTypes: spec?.orgTypes ?? [], exampleOrgs: spec?.exampleOrgs ?? [],
      ties: spec?.ties, mustHave: spec?.mustHave, sources,
    }),
  }, ctx.run);
  const steps = keepSourced(out?.steps, sources.map(s => s.url));
  emit(ctx, { dId: "", steps: steps.length ? steps : findSteps(sources, spec?.roles[0]) });
}

/** When the model gives nothing usable: one plain step per page read, from code, nothing invented. */
export function findSteps(sources: { url: string; quote: string }[], role = "person who decides"): Step8[] {
  return sources.slice(0, MAX_STEPS).map(s => {
    const title = s.quote.length > 60 ? `${s.quote.slice(0, 57).trimEnd()}…` : s.quote;
    return { action: `Open "${title}" and find who the ${role} is there`, where: domainOf(s.url) || "the page", url: s.url, why: "To find who can say yes" };
  });
}

/** Checked pages about the target: the quote that found them, their org evidence, their verified edges. */
export function targetSources(snap: RunSnapshot, dId: string): { url: string; quote: string; date?: string }[] {
  if (!dId) return (snap.searchSources ?? []).slice();      // no target: the pages step 3 read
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
