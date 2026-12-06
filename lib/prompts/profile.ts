// Step 1 profile prompt (dev/docs/05-pipeline.md § Step 1), fast model.
import { z } from "zod";
import type { Offer } from "../types";

export type ProfileInput = {
  name: string; about?: string; goal: string;
  pages: { url: string; text: string }[];
  // Set when one of the pages is A's Stan Store (D43): the offers code already read from it.
  store?: { offers: Offer[] };
  // Set when the user gave no name (D48): the reply may propose one, which code keeps only if
  // it is written on one of their pages.
  askName?: boolean;
};

export const schema = z.object({
  aboutA: z.string(),
  goal: z.object({ intent: z.string(), domain: z.string(), constraints: z.array(z.string()) }),
  aliases: z.array(z.string()),
  orgs: z.array(z.string()),
  // No longer asked: whether A is a creator is decided in code (isCreatorOf, D45 follow-up).
  // Optional so an older reply still parses.
  isCreator: z.boolean().nullish(),
  styleSamples: z.array(z.string()),
  // A's world, for lead affinity (D39). Optional so an older reply still parses.
  schools: z.array(z.string()).nullish(),
  locations: z.array(z.string()).nullish(),
  platforms: z.array(z.string()).nullish(),
  topics: z.array(z.string()).nullish(),
  // What A sells and for whom (D43), asked only when a page is A's Stan Store. Kind is a plain
  // string so an unexpected one can't fail the whole reply; code maps it.
  offers: z.array(z.object({ title: z.string(), kind: z.string().nullish(), price: z.string().nullish() })).nullish(),
  audience: z.string().nullish(),
  // Only asked when the user gave no name (D48).
  name: z.string().nullish(),
});

export type ProfileOut = z.infer<typeof schema>;

export function build(i: ProfileInput): string {
  return `You summarise who the user is and what they want, from their own words and pages.
USER: ${i.askName ? "(no name given)" : i.name}
ABOUT (their one line): ${i.about?.trim() || "none"}
GOAL (their words): ${i.goal}
PAGES THEY LINKED:
${i.pages.map(p => `--- ${p.url} ---\n${p.text}`).join("\n")}
${i.store ? storeLines(i.store.offers) : ""}
Return JSON:
{${i.askName ? NAME_FIELD : ""}
  "aboutA": "<= 60 words: who they are, their audience or role, their level",
  "goal": { "intent": "one sentence", "domain": "e.g. creator brand deals", "constraints": ["e.g. based in Canada"] },
  "aliases": ["other names they go by on these pages: channel names, short names"],
  "orgs": ["organisations they belong or belonged to"],
  "styleSamples": ["up to 5 passages THEY wrote, copied verbatim, each <= 400 chars"],
  "schools": ["schools or universities they attend or attended"],
  "locations": ["cities or regions they are based in, e.g. Toronto"],
  "platforms": ["platforms they publish on, e.g. YouTube, TikTok, Instagram, podcast, newsletter"],
  "topics": ["up to 5 short topics of their work or niche, e.g. oily skin, skincare reviews"]${i.store ? STORE_FIELDS : ""}
}
Use only what the pages and the user's words say. Leave unknown fields empty.`;
}

// Only without a name: with one the prompt is exactly what it was before D48.
const NAME_FIELD = `
  "name": "their full name exactly as written on these pages, \"\" if no page shows it",`;

// Only for a Stan Store: without one the prompt is exactly what it was before D43.
function storeLines(offers: Offer[]): string {
  const list = offers.map(o => `- ${o.title} (${o.kind}${o.price ? `, ${o.price}` : ""})`).join("\n");
  return `OFFERS ALREADY READ FROM THEIR STAN STORE:\n${list || "none"}\n`;
}

// Live round 4: two offers on the page and no audience in the reply. The key is required in
// words (the schema stays lenient so an older reply parses), comes before the offers list, and
// says where to read it from; code derives a line from the offer titles when it is still empty.
const STORE_FIELDS = `,
  "audience": "REQUIRED, always a string: one line, <= 20 words, who buys their offers, read from the offer titles, descriptions and bio, e.g. women over 40 who want more energy. \"\" only if nothing says who they are for",
  "offers": [up to 5 products or services on their store that are NOT listed above, paid ones first:
             {"title": "copied verbatim from the page", "kind": "digital product|coaching|course|community|membership|event|freebie", "price": "as shown, e.g. $49, or null"}]`;

export const profilePrompt = { build, schema };
