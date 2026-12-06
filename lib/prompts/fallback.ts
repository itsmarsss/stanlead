// Earn-a-link prompt (dev/docs/05-pipeline.md § Step 8), strong model.
import { z } from "zod";
import { dateLabel, hookAge } from "../hooks";
import type { Hook } from "../types";
import { newestHook } from "./messages";

// `sources` (what public pages say about the target, each with its verified quote) and
// `why` (why they were picked) are used when no hooks are known; additive. `today` (YYYY-MM-DD)
// defaults to the current date; it labels each hook's event past or upcoming. `aboutA` (the
// user's one-line about) tells the model who is asking; additive.
export type FallbackInput = {
  aName: string; aboutA?: string; d: { name: string; headline?: string; org?: string; why?: string }; intent: string; hooks: Hook[];
  sources?: { url: string; quote: string; date?: string }[];
  today?: string;
  offers?: { title: string; kind: string }[];   // A's Stan Store offers (D44); at most 3 are used
  audience?: string;
};

export const schema = z.object({
  steps: z.array(z.object({ action: z.string(), where: z.string(), url: z.string(), why: z.string() })),
});

export type FallbackOut = z.infer<typeof schema>;

// Live run, Dec 5: steps read like a growth-hack list ("as a fan observing"). These phrases are
// banned in the prompt and flagged by the eval (eval/checks.ts checkFallbackQuality).
export const BANNED_PHRASES: RegExp[] = [
  /\bengag\w*\s+with\s+(?:their|her|his|the)\s+(?:content|posts?)\b/i,
  /\badd(?:s|ing)?\s+value\b/i,
  /\bon\s+(?:their|her|his|[\w'’]+['’]s?)\s+radar\b/i,
  /\bas\s+a\s+fan\b/i,
  /\bfan\s+observing\b/i,
];
export const ATTEND_RE = /\b(?:attend\w*|join\w*|register\w*|sign(?:ing)?\s+up|rsvp\w*|show\s+up)\b/i;
export const MAX_STEP_WORDS = 40;

// Old (over 18 months, by its text or its page date) wins; otherwise the label comes from the text
// only, since a page date is when the page was posted, not when the event was.
const label = (text: string, today: string, date?: string) => {
  const age = hookAge(text, date, today);
  if (age.label === "old") return `[OLD: ${age.date}, history only]`;
  const l = dateLabel(text, today);
  if (l.label === "past") return `[PAST: happened ${l.date}]`;
  if (l.label === "upcoming") return `[UPCOMING: ${l.date}]`;
  return "[undated]";
};

const today = (i: FallbackInput) => (i.today ?? new Date().toISOString()).slice(0, 10);

const RULES = (i: FallbackInput, t: string) => `Today is ${t}.
Write 3 steps ${i.aName} can take this week so ${i.d.name} knows who they are before they ask for anything.
Write like a well-connected friend who knows this space giving advice over coffee, not a growth-hack list.
Each step:
- starts with a verb and names one specific thing from a source above (the post, episode, talk, launch or quote), with its date if known;
- is something a peer in ${i.aName}'s field would do, drawing on what ${i.aName} actually does and knows (e.g. "Reply to their Nov 25 session post with the one question your clients ask about onboarding");
- is doable this week from where ${i.aName} is;
- has a "why" of one short clause;
- is short: action and why together under 30 words.
Dates: a source marked [PAST] already happened. Mention it only in the past tense ("the seminar she ran in October") and never suggest attending, joining or registering for it. Suggest attending only something marked [UPCOMING]. Assume an [undated] event may be over.
Age: a source marked [OLD] is more than 18 months old. Never make it the thing a step acts on (no commenting on, replying to, sharing or congratulating an old post); it may only be background ("since their 2020 post on…"). Steps act on [UPCOMING], [undated] or [PAST] sources, starting with the one marked [NEWEST]. Prefer what ${i.d.name} posted, said or did over a comment ${i.d.name} left on someone else's post.
About ${i.aName}: use only what this prompt states about them. Never add experience, skills, numbers or audience details they don't state. Call ${i.d.name} by name or they/their unless the sources use he or she for them.
Never write "engage with their content", "add value", "get on their radar", "as a fan", or anything a fan rather than a peer would say. No generic advice that would fit anyone.${offerRule(i)}`;

// What A sells (D44): the most concrete thing a creator can show, used in at most one step.
function offerLines(i: FallbackInput): string {
  const offers = (i.offers ?? []).slice(0, 3);
  if (!offers.length) return "";
  const list = offers.map(o => `"${o.title}" (${o.kind})`).join("; ");
  return `\nWhat ${i.aName} sells (Stan Store, titles as written): ${list}${i.audience?.trim() ? `. For: ${i.audience.trim()}` : ""}`;
}

function offerRule(i: FallbackInput): string {
  if (!i.offers?.length) return "";
  return `
${i.aName}'s offers: one step may use ONE of them, by its title or a shorter piece of it, when it fits ${i.d.name}'s work (e.g. "Send them your routine course's outline" rather than "share your expertise"). Never more than one offer in a step or a plan, never an offer not listed, never a price, never a sales pitch.`;
}

export function build(i: FallbackInput): string {
  const t = today(i);
  const lead = newestHook(i.hooks, t);
  const hooks = i.hooks.map(h => `- ${h.hook} (${h.url}, posted ${h.date}) ${label(h.hook, t, h.date)}${h === lead ? " [NEWEST]" : ""}`).join("\n");
  const allOld = i.hooks.every(h => hookAge(h.hook, h.date, t).label === "old");
  // Run 6 (Dec 5): without the org, the plan told the user to review a product from the
  // target's previous employer and tag the current one. Every step stays on the current org.
  const org = i.d.org ? `
${i.d.name} works at ${i.d.org} now. Keep every step about ${i.d.name} and ${i.d.org}: a hook from an earlier job may be the topic of a comment, but never suggest promoting, reviewing or tagging another company's product.` : "";
  const about = (i.aboutA?.trim() ? `\nWho's asking: ${i.aboutA.trim()}` : "") + offerLines(i);
  const head = `${i.aName} wants to reach ${i.d.name} (${i.d.headline || "no headline"}) for this goal: ${i.intent}.${about}
There is no warm path yet.${org}`;
  if (!i.hooks.length) return noHooks(i, head, t);
  return `${head}
What ${i.d.name} has done (with sources):
${hooks}
${RULES(i, t)}
Each step must use one of the hooks above.${allOld ? ` They are all [OLD]: base the steps on ${i.d.name}'s current role${i.d.org ? ` at ${i.d.org}` : ""}, cite a hook's url, and name the old hook only as background.` : ""}
Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. their Nov 25 session post on LinkedIn","url":"hook url","why":"<= 8 words"}]}
Use only the facts given.`;
}

// No hooks known (live run, Dec 5: one weak target ended the run with no plan at all). The
// plan is built from the pages that found the target instead, and each step cites one of them.
function noHooks(i: FallbackInput, head: string, t: string): string {
  const sources = (i.sources ?? []).map(s => `- "${s.quote}" (${s.url}, ${s.date || "unknown"}) ${label(s.quote, t, s.date)}`).join("\n");
  const why = i.d.why ? `\nWhy ${i.d.name} fits the goal: ${i.d.why}` : "";
  return `${head}
No recent posts, talks or launches by ${i.d.name} are known.${why}
What public pages say about ${i.d.name} (with sources):
${sources}
${RULES(i, t)}
Base the steps on their role, their organisation and the pages above. Do not invent posts, events or facts.
Each step's url must be one of the source urls above.
Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. the panel page that lists them","url":"source url","why":"<= 8 words"}]}
Use only the facts given.`;
}

// No target at all (live round 3, a1: 0 targets and `steps: []`). The plan tells A how to find
// who can say yes this week, from the spec (roles, example orgs, the goal's ties) and the pages
// step 3 actually read; each step cites one of those pages.
export type NoTargetInput = {
  aName: string; aboutA?: string; intent: string;
  roles: string[]; orgTypes: string[]; exampleOrgs: string[]; ties?: string[]; mustHave?: string[];
  sources: { url: string; quote: string; date?: string }[];
  today?: string;
};

export function buildNoTarget(i: NoTargetInput): string {
  const t = (i.today ?? new Date().toISOString()).slice(0, 10);
  const list = (xs: string[] | undefined) => (xs ?? []).filter(Boolean).slice(0, 4).join("; ");
  const sources = i.sources.map(s => `- "${s.quote}" (${s.url}, ${s.date || "unknown"}) ${label(s.quote, t)}`).join("\n");
  const lines = [
    `${i.aName} wants this: ${i.intent}.`,
    i.aboutA?.trim() ? `Who's asking: ${i.aboutA.trim()}` : "",
    "Bridge searched public pages but couldn't name one person who can say yes yet.",
    list(i.roles) ? `Who usually says yes: ${list(i.roles)}${list(i.orgTypes) ? `, at ${list(i.orgTypes)}` : ""}.` : "",
    list(i.exampleOrgs) ? `Example organisations: ${list(i.exampleOrgs)}.` : "",
    list(i.mustHave) ? `Must-haves: ${list(i.mustHave)}.` : "",
    list(i.ties) ? `In this field people show they worked together through: ${list(i.ties)}.` : "",
    "Pages Bridge read (with sources):",
    sources,
    `Today is ${t}.`,
    `Write 3 steps ${i.aName} can take this week to find the one person who can say yes.`,
    "Write like a well-connected friend who knows this space giving advice over coffee, not a growth-hack list.",
    "Each step:",
    "- starts with a verb and uses one page above, saying what it is (the list, the directory, the article);",
    "- says who to look for there (a role above) and how to tell they decide;",
    `- is doable this week from where ${i.aName} is;`,
    "- has a \"why\" of one short clause; action and why together under 30 words.",
    "Never name a person, post, event or fact the pages above don't show. Never write \"engage with their content\", \"add value\", \"get on their radar\" or \"as a fan\".",
    "Each step's url must be one of the page urls above.",
    `Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. the agency directory","url":"page url","why":"<= 8 words"}]}`,
    "Use only the facts given.",
  ];
  return lines.filter(Boolean).join("\n");
}

export const fallbackPrompt = { build, buildNoTarget, schema };
