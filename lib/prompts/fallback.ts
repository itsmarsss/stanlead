// Earn-a-link prompt (dev/docs/05-pipeline.md § Step 8), strong model.
import { z } from "zod";
import { dateLabel, hookAge } from "../hooks";
import { isHiringHook, MENTION_HOOK, REACTION_HOOK, RECENT_DAYS, YEAR_MONTHS } from "../messages.lint";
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
  if (l.label === "past") return `[PAST: happened ${l.date}]${ageNote(l.date, today)}`;
  if (l.label === "upcoming") return `[UPCOMING: ${l.date}]`;
  return `[undated]${ageNote(age.date, today)}`;
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const daysAgo = (date: string, today: string) => (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / 864e5;

// Round five: "Reply to Maggie's December 19 post" for Dec 2025. A source over 6 months old is
// dated with its year; "recently" only within 90 days.
function ageNote(date: string | undefined | null, today: string): string {
  if (!date || !/^\d{4}-\d\d-\d\d/.test(date)) return "";
  const days = daysAgo(date, today);
  if (days > YEAR_MONTHS * 30.4) return ` [over ${YEAR_MONTHS} months ago: write "${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}", never "recently"]`;
  if (days > RECENT_DAYS) return ` [over ${RECENT_DAYS} days ago: never "recently" or "just"]`;
  return "";
}

// A step that only reads and takes notes reaches no one (d1: all 3 steps were "read … and jot down").
export const CONTACT_RE = /\b(?:repl\w*|comment\w*|respond\w*|messag\w*|dm|email\w*|writ(?:e|es|ing) (?:to|a note to|a short note to)|send\w*|ask\w*|introduc\w*|tag\w*|mention\w*|answer\w*|pitch\w*|follow up)\b/i;
const THIRD_PARTY = /\b(?:write|send|message|email|dm|ask|note|reply|introduce yourself)\b[^.;]{0,30}?\bto\s+(\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’-]+)?)|\b(?:ask|message|email|dm)\s+(\p{Lu}[\p{L}'’-]+\s+\p{Lu}[\p{L}'’-]+)/u;
const RECENT_WORDS = /\b(recently|lately|last week|this week|this month|just (?:posted|launched|released|published|shared|announced|wrote))\b/i;
// Every date mention in a plan, with its day and year when there (round six: "the Aug 31 Webflow
// Conf Boston post", "July 2"). Case-sensitive, so "may" the verb isn't one; an abbreviation (and
// "May") counts only with a day.
const DATE_MENTION = new RegExp(`\\b(${MONTHS.join("|")}|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\b(\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b)?(,?\\s+(?:\\d{4}|'\\d\\d)\\b)?`, "g");
const monthIndex = (m: string) => MONTHS.findIndex(x => x.slice(0, 3) === m.slice(0, 3));

/** Date mentions in a text that carry no year ("Aug 31", "in October"). */
export function yearlessDates(text: string): { text: string; month: number; index: number }[] {
  return [...text.matchAll(DATE_MENTION)].filter(m => {
    if (m[3]) return false;
    const full = MONTHS.includes(m[1]) && m[1] !== "May";
    return full || !!m[2];
  }).map(m => ({ text: m[0], month: monthIndex(m[1]), index: m.index! }));
}

/** A source's date as YYYY-MM(-DD): the date in its text wins over its page date (hookAge). */
function sourceDate(text: string, date: string | undefined, today: string): string | null {
  const d = hookAge(text, date, today).date ?? date;
  return d && /^\d{4}-\d\d/.test(d) ? d : null;
}

/** Adds the source's year to each mention of the source's month that has none ("Aug 31" → "Aug 31, 2026"). */
export function addPlanYears(text: string, date: string | null): string {
  if (!date) return text;
  const year = date.slice(0, 4), month = Number(date.slice(5, 7)) - 1;
  let out = text;
  for (const m of yearlessDates(text).reverse()) {
    if (m.month !== month) continue;
    const withYear = /\d(?:st|nd|rd|th)?$/.test(m.text) ? `${m.text}, ${year}` : `${m.text} ${year}`;
    out = out.slice(0, m.index) + withYear + out.slice(m.index + m.text.length);
  }
  return out;
}

/**
 * The deterministic pass on a plan (round six): every step's date mentions get the year of the
 * source the step cites, when that source is dated and the month is the source's.
 */
export function datePlan<S extends PlanStep>(steps: S[], sources: { url: string; text: string; date?: string }[], today: string): S[] {
  return steps.map(s => {
    const src = sources.find(x => x.url === s.url);
    const date = src ? sourceDate(src.text, src.date, today) : null;
    return { ...s, action: addPlanYears(s.action, date), where: addPlanYears(s.where, date), why: addPlanYears(s.why, date) };
  });
}

export type PlanStep = { action: string; where: string; url: string; why: string };

/**
 * What's wrong with an earn-a-link plan (round five), for the eval: a step that neither names the
 * target nor acts on the target's own page (one of their hooks, not a post they were only tagged in), a step that writes to someone else, an old source's
 * date with no year or called recent, and a plan with no step that reaches the target.
 */
export function planIssues(steps: PlanStep[], d: { name: string }, hooks: Hook[], today: string): string[] {
  const out: string[] = [];
  const names = d.name.replace(/["“”][^"“”]*["“”]/g, " ").split(/\s+/).filter(p => p.length > 2 && !/^(dr|prof|mr|mrs|ms)\.?$/i.test(p));
  const named = (t: string) => names.some(n => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "iu").test(t));
  const slugs = names.map(n => n.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
  const own = (url: string) => {
    const h = hooks.find(x => x.url === url);
    const u = url.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    // A hook is something the target did (their post, talk, launch), unless they were only tagged in it.
    return h ? !MENTION_HOOK.test(h.hook) : slugs.some(s => s.length > 3 && u.includes(s));
  };
  for (const s of steps) {
    const text = `${s.action} ${s.where}`;
    const what = `"${s.action.slice(0, 50)}"`;
    if (!named(text) && !own(s.url)) out.push(`${what}: names neither ${d.name} nor their own page`);
    const m = s.action.match(THIRD_PARTY);
    const who = m?.[1] ?? m?.[2];
    if (who && !named(who)) out.push(`${what}: writes to ${who}, not ${d.name}`);
    const h = hooks.find(x => x.url === s.url);
    const date = h ? hookAge(h.hook, h.date, today).date : undefined;
    // Round six: every date carries its year, whatever its age ("Sept 16", "July 2" were all live).
    const bare = yearlessDates(`${s.action} ${s.where} ${s.why}`).map(m => `"${m.text}"`);
    if (bare.length) out.push(`${what}: ${bare.join(", ")} without its year${date ? ` (the source is from ${date})` : ""}`);
    if (date && /^\d{4}-\d\d-\d\d/.test(date) && daysAgo(date, today) > RECENT_DAYS && RECENT_WORDS.test(`${s.action} ${s.why}`)) {
      out.push(`${what}: calls a source from ${date} recent`);
    }
  }
  if (steps.length && !steps.some(s => CONTACT_RE.test(s.action) && (named(`${s.action} ${s.where}`) || own(s.url) || /\b(their|them)\b/i.test(s.action)))) {
    out.push(`no step reaches ${d.name}: one step should reply, comment or write to them`);
  }
  return out;
}

const today = (i: FallbackInput) => (i.today ?? new Date().toISOString()).slice(0, 10);

const JOB_HINT = " unless the goal is a job";

const RULES = (i: FallbackInput, t: string) => `Today is ${t}.
Write 3 steps ${i.aName} can take this week so ${i.d.name} knows who they are before they ask for anything.
Write like a well-connected friend who knows this space giving advice over coffee, not a growth-hack list.
Each step:
- starts with a verb and names one specific thing from a source above (the post, episode, talk, launch or quote), with its date if known;
- writes every date with its year ("Nov 25, ${t.slice(0, 4)}", "in October ${t.slice(0, 4)}"), never "Nov 25" or "in October" alone;
- is something a peer in ${i.aName}'s field would do, drawing on what ${i.aName} actually does and knows (e.g. "Reply to their Nov 25, ${t.slice(0, 4)} session post with the one question your clients ask about onboarding");
- is doable this week from where ${i.aName} is;
- has a "why" of one short clause;
- is short: action and why together under 30 words.
Dates: a source marked [PAST] already happened. Mention it only in the past tense ("the seminar she ran in October") and never suggest attending, joining or registering for it. Suggest attending only something marked [UPCOMING]. Assume an [undated] event may be over.
Age: a source marked [OLD] is more than 18 months old. Never make it the thing a step acts on (no commenting on, replying to, sharing or congratulating an old post); it may only be background ("since their 2020 post on…"). Steps act on [UPCOMING], [undated] or [PAST] sources, starting with the one marked [NEWEST]. Prefer what ${i.d.name} posted, said or did over a comment ${i.d.name} left on someone else's post.
Reach: every step acts toward ${i.d.name}: it names ${i.d.name} or acts on ${i.d.name}'s own post, page or channel. Never write to, ask or message anyone else (not the author of a post that tagged ${i.d.name}, not a colleague). At least one step reaches ${i.d.name} directly (a reply, a comment or a short note to ${i.d.name}); reading and taking notes is never a step on its own.
Never base a step on a job ad or a hiring post${JOB_HINT}, or on a post ${i.d.name} was only tagged in as if it were their own work.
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
  const lead = newestHook(i.hooks, t, i.intent);
  const kind = (h: Hook) => (isHiringHook(h, i.intent) ? " [JOB AD]" : MENTION_HOOK.test(h.hook) ? " [TAGGED: someone else's post]"
    : REACTION_HOOK.test(h.hook) ? " [REACTION: they only liked or commented on it; never a step's topic]" : "");
  const hooks = i.hooks.map(h => `- ${h.hook} (${h.url}, posted ${h.date}) ${label(h.hook, t, h.date)}${kind(h)}${h === lead ? " [NEWEST]" : ""}`).join("\n");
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
Return JSON {"steps":[{"action":"<= 20 words","where":"e.g. their Nov 25, ${t.slice(0, 4)} session post on LinkedIn","url":"hook url","why":"<= 8 words"}]}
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
    "StanLead searched public pages but couldn't name one person who can say yes yet.",
    list(i.roles) ? `Who usually says yes: ${list(i.roles)}${list(i.orgTypes) ? `, at ${list(i.orgTypes)}` : ""}.` : "",
    list(i.exampleOrgs) ? `Example organisations: ${list(i.exampleOrgs)}.` : "",
    list(i.mustHave) ? `Must-haves: ${list(i.mustHave)}.` : "",
    list(i.ties) ? `In this field people show they worked together through: ${list(i.ties)}.` : "",
    "Pages StanLead read (with sources):",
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
