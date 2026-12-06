// Step 6 refit prompt (dev/docs/05-pipeline.md § Step 6 → Refit, D47), fast model, temperature 0,
// one call for every target with hooks. Fit is scored in step 3, before hooks exist; this asks
// whether a target's own latest posts contradict what that fit relied on. Code acts on the answer.
import { z } from "zod";
import { hookAge, type HookAge } from "../hooks";
import type { Hook } from "../types";

export type RefitTarget = { id: string; name: string; org: string | null; headline: string | null; fitReason: string; hooks: Hook[] };
export type RefitInput = { intent: string; mustHave: string[]; targets: RefitTarget[]; today?: string };

export const schema = z.object({
  checks: z.array(z.object({
    id: z.string(),
    stillFits: z.boolean(),
    reason: z.string(),
    kind: z.string().nullish(),     // left_org | stopped_segment | role_changed | other; code maps anything else to other
    hookUrl: z.string().nullish(),
  })),
});

export type RefitOut = z.infer<typeof schema>;

type HookLine = { hook: string; url: string; date: string; age: HookAge };

const lines = (hooks: Hook[], today: string): HookLine[] =>
  hooks.map(h => ({ hook: h.hook, url: h.url, date: h.date, age: hookAge(h.hook, h.date, today).label }));

export function build(i: RefitInput): string {
  const today = (i.today ?? new Date().toISOString()).slice(0, 10);
  const must = i.mustHave.length ? `\nMUST-HAVES the target was chosen against: ${i.mustHave.map(m => `"${m}"`).join("; ")}.` : "";
  const targets = [...i.targets].sort((a, b) => a.id.localeCompare(b.id)).map(t => ({
    id: t.id, name: t.name, org: t.org, headline: t.headline, whyChosen: t.fitReason, hooks: lines(t.hooks, today),
  }));
  return `Re-check targets against their own latest posts. Today is ${today}.
Goal: ${i.intent}.${must}
Each target was chosen for the reason in "whyChosen", from their role and org. Their hooks are
recent things they posted or said, each with a date and an age (upcoming, past, undated, or old =
more than 18 months ago).
Answer stillFits:false ONLY when a hook explicitly says what the choice relied on is no longer true:
- left_org: they left the org they were chosen for, or describe it as a past job;
- stopped_segment: they stopped serving the kind of client, customer or field the goal needs;
- role_changed: they moved to a role that can no longer do what the goal asks;
- other: any other explicit contradiction of a must-have.
A newer hook that says the opposite wins over an older one. When unsure, when a hook is about
something else, or when nothing is said, stillFits is true. Never infer from silence or tone.
reason: <= 15 words, saying what the hook says (for stillFits:true, "nothing contradicts the fit").
hookUrl: the url of the hook that contradicts the fit, else null. kind: null when stillFits is true.
Return JSON {"checks":[{"id","stillFits","reason","kind","hookUrl"}]}, one per target.
TARGETS: ${JSON.stringify(targets)}`;
}

/**
 * Deterministic backstop for the refit (live, Dec 6: the model kept a target whose own hook said
 * "posted a farewell … from his past decade there" and whose own post said "thrilled to be joining
 * … Lightspeed Golf"). Code flags left_org when the target's OWN words say they left: a farewell,
 * a last day, "before {other org}", or joining a team at an org other than the one they were picked
 * for. Only the target's own hooks and quotes from their own pages count. Returns the evidence.
 */
export function departureIn(org: string | null, texts: { text: string; url: string }[]): { reason: string; url: string } | null {
  const o = (org ?? "").toLowerCase().trim();
  const LEFT = /\b(farewell|my last day|last day at|saying goodbye|said goodbye|moving on from|left (?:my role|the team|the company)|after (?:\d+|a decade|ten|five|several) years at)\b/i;
  const JOIN = /\b(?:thrilled|excited|happy|proud|delighted)\s+to\s+(?:be\s+)?(?:join(?:ing)?|start(?:ing)?\s+(?:at|with))\b([^.!?]{0,80})/i;
  const BEFORE = /\bbefore\s+([A-Z][\w&.-]*(?:\s+[A-Z][\w&.-]*){0,3})/;
  for (const { text, url } of texts) {
    const t = text.trim();
    if (LEFT.test(t)) return { reason: `their own post says they left${o ? ` ${org}` : ""}: "${t.slice(0, 80)}"`, url };
    const b = t.match(BEFORE);
    if (b && o && !b[1].toLowerCase().includes(o)) return { reason: `their own post places ${org} before ${b[1]}`, url };
    const j = t.match(JOIN);
    if (j && o && !j[1].toLowerCase().includes(o)) return { reason: `their own post says they joined${j[1].trim() ? ` ${j[1].trim().slice(0, 50)}` : " a new team"}`, url };
  }
  return null;
}

export const refitPrompt = { build, schema };
