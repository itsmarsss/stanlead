// Earn-a-link prompt (dev/docs/05-pipeline.md § Step 8), strong model.
import { z } from "zod";
import type { Hook } from "../types";

export type FallbackInput = { aName: string; d: { name: string; headline?: string; org?: string }; intent: string; hooks: Hook[] };

export const schema = z.object({
  steps: z.array(z.object({ action: z.string(), where: z.string(), url: z.string(), why: z.string() })),
});

export type FallbackOut = z.infer<typeof schema>;

export function build(i: FallbackInput): string {
  const hooks = i.hooks.map(h => `- ${h.hook} (${h.url}, ${h.date})`).join("\n");
  // Run 6 (Dec 5): without the org, the plan told the user to review a product from the
  // target's previous employer and tag the current one. Every step stays on the current org.
  const org = i.d.org ? `
${i.d.name} works at ${i.d.org} now. Keep every step about ${i.d.name} and ${i.d.org}: a hook from an earlier job may be the topic of a comment, but never suggest promoting, reviewing or tagging another company's product.` : "";
  return `${i.aName} wants to reach ${i.d.name} (${i.d.headline || "no headline"}) for this goal: ${i.intent}.
There is no warm path yet.${org}
What ${i.d.name} has done recently (with sources):
${hooks}
Write 3 specific public steps ${i.aName} can take this week to become known to
${i.d.name} before asking for anything: a thoughtful comment on a specific post, a
reply to a specific thread, attending a specific event, making something that
builds on their work. Each step must use one of the hooks above.
Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. her Creator Week recap on YouTube","url":"hook url","why":"<= 15 words"}]}
Use only the facts given.`;
}

export const fallbackPrompt = { build, schema };
