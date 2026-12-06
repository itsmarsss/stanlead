// Hooks prompt (dev/docs/05-pipeline.md § Step 7 → Hooks), fast model, temperature 0.
import { z } from "zod";

export type HooksInput = { name: string; headline?: string; org?: string; pages: { url: string; date: string; text: string }[] };

export const schema = z.object({
  hooks: z.array(z.object({
    hook: z.string(),
    quote: z.string(),
    url: z.string(),
    date: z.string().nullish(),
    kind: z.enum(["own", "about", "comment"]).nullish(),
  })),
});

export type HooksOut = z.infer<typeof schema>;

export function build(i: HooksInput): string {
  const pages = i.pages.map(p => `PAGE (${p.url}, published ${p.date}):\n${p.text}`).join("\n\n");
  return `From these pages, list up to 3 recent, specific things ${i.name} (${i.headline || "no headline"}) said or did.${i.org ? `
They work at ${i.org} now. If something happened at an earlier job, name that company in the hook ("at Acme, before ${i.org}").` : ""}
If the page gives a date for an event (a talk, workshop, launch), keep that date in the hook with its year, as written ("ran a workshop on November 25, 2026"): later steps use it to tell past events from upcoming ones.
Newest first. Prefer ${i.name}'s own posts, talks, episodes and launches ("own"), then what others wrote about them ("about"). A comment ${i.name} left on someone else's post ("comment") only if nothing else is found, and the hook must say so ("commented on Jane Roe's post about…"). "date" is YYYY-MM-DD, or YYYY-MM or YYYY when that is all the page gives; a thing from years ago keeps its year.
Return JSON {"hooks":[{"hook":"<= 20 words","quote":"verbatim sentence","url","date","kind":"own|about|comment"}]}
Only things the pages state. Return {"hooks":[]} if none.
PAGES:
${pages}`;
}

export const hooksPrompt = { build, schema };
