// Path explanations (dev/docs/05-pipeline.md § Step 6 → Explanations), strong model, one call
// for the top 5 paths.
import { z } from "zod";

export type WhyNode = { name: string; role: string | null; org: string | null };
export type WhyPath = {
  pathId: string; kind: "known" | "direct" | "company";
  nodes: WhyNode[];
  edges: { relation: string; quote: string }[];
  orgEvidence: string | null;
  sharedContext: string | null;
};

export const schema = z.object({
  why: z.array(z.object({ pathId: z.string(), text: z.string() })),
});

export type WhyOut = z.infer<typeof schema>;

export function build(paths: WhyPath[]): string {
  return `For each path, write one sentence (<= 30 words) explaining why it is a good
route to the target. Use ONLY the facts given (evidence quotes, shared context,
org evidence). Do not add facts.
Return JSON {"why":[{"pathId","text"}]}
PATHS: ${JSON.stringify(paths)}`;
}

export const whyPrompt = { build, schema };
