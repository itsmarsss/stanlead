// Step 1 profile prompt (dev/docs/05-pipeline.md § Step 1), fast model.
import { z } from "zod";

export type ProfileInput = {
  name: string; about?: string; goal: string;
  pages: { url: string; text: string }[];
};

export const schema = z.object({
  aboutA: z.string(),
  goal: z.object({ intent: z.string(), domain: z.string(), constraints: z.array(z.string()) }),
  aliases: z.array(z.string()),
  orgs: z.array(z.string()),
  isCreator: z.boolean(),
  styleSamples: z.array(z.string()),
  // A's world, for lead affinity (D39). Optional so an older reply still parses.
  schools: z.array(z.string()).nullish(),
  locations: z.array(z.string()).nullish(),
  platforms: z.array(z.string()).nullish(),
  topics: z.array(z.string()).nullish(),
});

export type ProfileOut = z.infer<typeof schema>;

export function build(i: ProfileInput): string {
  return `You summarise who the user is and what they want, from their own words and pages.
USER: ${i.name}
ABOUT (their one line): ${i.about?.trim() || "none"}
GOAL (their words): ${i.goal}
PAGES THEY LINKED:
${i.pages.map(p => `--- ${p.url} ---\n${p.text}`).join("\n")}

Return JSON:
{
  "aboutA": "<= 60 words: who they are, their audience or role, their level",
  "goal": { "intent": "one sentence", "domain": "e.g. creator brand deals", "constraints": ["e.g. based in Canada"] },
  "aliases": ["other names they go by on these pages: channel names, short names"],
  "orgs": ["organisations they belong or belonged to"],
  "isCreator": true|false,
  "styleSamples": ["up to 5 passages THEY wrote, copied verbatim, each <= 400 chars"],
  "schools": ["schools or universities they attend or attended"],
  "locations": ["cities or regions they are based in, e.g. Toronto"],
  "platforms": ["platforms they publish on, e.g. YouTube, TikTok, Instagram, podcast, newsletter"],
  "topics": ["up to 5 short topics of their work or niche, e.g. oily skin, skincare reviews"]
}
Use only what the pages and the user's words say. Leave unknown fields empty.`;
}

export const profilePrompt = { build, schema };
