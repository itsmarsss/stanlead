// Hooks prompt (dev/docs/05-pipeline.md § Step 7 → Hooks), fast model, temperature 0.
import { z } from "zod";

export type HooksInput = { name: string; headline?: string; org?: string; pages: { url: string; date: string; text: string }[] };

export const schema = z.object({
  hooks: z.array(z.object({
    hook: z.string(),
    quote: z.string(),
    url: z.string(),
    date: z.string().nullish(),
  })),
});

export type HooksOut = z.infer<typeof schema>;

export function build(i: HooksInput): string {
  const pages = i.pages.map(p => `PAGE (${p.url}, published ${p.date}):\n${p.text}`).join("\n\n");
  return `From these pages, list up to 3 recent, specific things ${i.name} (${i.headline || "no headline"}) said or did.${i.org ? `
They work at ${i.org} now. If something happened at an earlier job, name that company in the hook ("at Acme, before ${i.org}").` : ""}
If the page gives a date for an event (a talk, workshop, launch), keep that date in the hook with its year, as written ("ran a workshop on November 25, 2026"): later steps use it to tell past events from upcoming ones.
Return JSON {"hooks":[{"hook":"<= 20 words","quote":"verbatim sentence","url","date"}]}
Only things the pages state. Return {"hooks":[]} if none.
PAGES:
${pages}`;
}

export const hooksPrompt = { build, schema };
