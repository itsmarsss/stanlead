// Step 3 per-page people prompt (dev/docs/05-pipeline.md § Step 3), fast model.
import { z } from "zod";

export type PeopleInput = { roles: string[]; orgTypes: string[]; url: string; text: string };

export const schema = z.object({
  people: z.array(z.object({
    name: z.string(),
    role: z.string().nullish(),
    org: z.string().nullish(),
    quote: z.string(),
  })),
});

export type PeopleOut = z.infer<typeof schema>;

export function build(i: PeopleInput): string {
  return `From this page, list real people who could match this target:
roles ${i.roles.join(", ")}; org types ${i.orgTypes.join(", ")}.
Return JSON {"people":[{"name","role","org","quote"}]}
"quote" = the exact sentence from the page naming them and their role, copied verbatim.
Only people explicitly named on the page. Return {"people":[]} if none.
PAGE (${i.url}):
${i.text}`;
}

export const peoplePrompt = { build, schema };
