// Lead-following prompt (dev/docs/05-pipeline.md § Step 4 → Lead-following round, D24), fast model.
import { z } from "zod";

export type LeadsInput = {
  name: string; headline?: string; org?: string;
  found: { relation: string; quote: string; title: string; url: string }[];
  titles: { title: string; url: string }[];     // pages read for D, used when nothing is linked yet
  read: string[];
};

export const schema = z.object({
  queries: z.array(z.object({ q: z.string(), lead: z.string() })),
});

export type LeadsOut = z.infer<typeof schema>;

// Lines are sorted so the same findings, arriving in a different order, hit the LLM cache.
export function build(i: LeadsInput): string {
  const found = (i.found.length
    ? i.found.map(f => `${f.relation} — ${f.quote} — ${f.title || "untitled"} — ${f.url}`)
    : i.titles.map(t => `page — ${t.title} — ${t.url}`)).sort();
  return `You are researching people connected to ${i.name} (${i.headline || "no headline"}${i.org ? `, at ${i.org}` : ""}).
Found so far:
${found.join("\n")}
Pages already read: ${[...i.read].sort().join(", ")}
Suggest up to 3 web searches that would find MORE people directly connected to
${i.name}: everyone on a project, deal, client engagement, event, episode,
publication or team named above (the speaker list of their panel, the client list
of their agency, the co-authors of their paper, their team at a named company).
Each query must name a specific project, company, event, episode, publication or team from the list above.
${i.org ? `Other people share the name ${i.name}: each query must also name ${i.org} or a person
already found above, and never follow a page about a different ${i.name}.
` : ""}Return JSON {"queries":[{"q":"...","lead":"<= 10 words: what this follows up"}]}.
Return {"queries":[]} if there's nothing specific to follow.`;
}

export const leadsPrompt = { build, schema };
