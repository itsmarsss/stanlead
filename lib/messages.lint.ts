// The message rubric, enforced offline (dev/docs/05-pipeline.md § Step 7 → Rubric and linter, D38).
// Pure: no network or I/O. A failing message is regenerated once by writeMessages(); the run is
// never blocked on a lint result. The BLOCKING rules (invented facts, pronouns) never ship: what
// the regeneration doesn't fix, repairMessages() rewrites deterministically (round four).
import { hookAge } from "./hooks";
import type { MessagesInput } from "./prompts/messages";
import type { Hook, Messages } from "./types";
import { escapeRe, norm, tok } from "./verify";

export type LintField = "toB" | "forwardable" | "forwardableToD" | "toD" | "subjectLine" | "withB" | "withD";
export type LintRule = "length" | "banned" | "flattery" | "shared_ref" | "a_name" | "d_work"
  | "hook_first" | "generic_point" | "untied_point" | "instruction_point" | "unknown_url"
  | "endorsement" | "placeholder" | "double_hedge" | "jargon" | "past_as_future"
  | "offer_unknown" | "offer_count" | "offer_price" | "offer_to_b"
  | "pronoun" | "invented_fact" | "big_org_lead"
  | "greeting" | "exclaim" | "ask_question" | "hook_year" | "few_points"
  | "double_ask" | "overstated_link" | "stale_recent" | "hook_kind" | "sign_off" | "b_third_person" | "parens"
  | "ask_to_ask" | "hook_lead"
  | "stale_present" | "b_org" | "closeness" | "voice"
  | "b_knows_d" | "c_name";
export type LintIssue = { field: LintField; rule: LintRule; detail: string };
export type LintResult = { ok: boolean; issues: LintIssue[] };

export const WORD_LIMITS = { toB: 90, forwardable: 70, forwardableToD: 50, toD: 60 } as const;

/** Rules that never ship: still broken after the regeneration, repairMessages() rewrites the text. */
// b_knows_d (D50): a chain message that says B knows D invents the one link the chain doesn't have.
export const BLOCKING: LintRule[] = ["pronoun", "invented_fact", "b_knows_d"];

// The phrases that make a warm intro read like a cold template.
export const BANNED_PHRASES: { label: string; re: RegExp }[] = [
  { label: "I hope this finds you well", re: /hope (this|you('re| are)) (finds you )?well/ },
  { label: "reaching out", re: /\breach(ing|ed)? out\b/ },
  { label: "touch base", re: /\btouch(ing)? base\b/ },
  { label: "synergy", re: /\bsynerg(y|ies|istic)\b/ },
  { label: "passionate", re: /\bpassionate\b/ },
  { label: "huge fan", re: /\b(huge|big) fan\b/ },
  { label: "pick your brain", re: /\bpick (your|his|her|their) brains?\b/ },
  { label: "circle back", re: /\bcircl(e|ing) back\b/ },
  { label: "leverage", re: /\bleverag(e|es|ed|ing)\b/ },
  { label: "excited to connect", re: /\bexcited to (connect|chat|meet)\b/ },
  { label: "quick question", re: /\bquick question\b/ },
  // Filler measured live (D38): it says nothing, or assumes a yes.
  { label: "I'll be direct", re: /\bi'?ll (be (direct|brief|honest)|keep (this|it) (short|brief))\b/ },
  { label: "crossed paths", re: /\bcrossed paths\b/ },
  { label: "that's partly why I'm writing", re: /\b(partly|part of) why i'?m (writing|asking)\b/ },
  { label: "thank you for considering", re: /\bthank(s| you) for (considering|your consideration)\b/ },
  { label: "what days work for you", re: /\bwhat (days?|times?) works? (for|best for) you\b/ },
  // Round four: "I'd love to be considered for a scoping call, if it fits." is a statement, not an ask.
  { label: "if it fits", re: /\bif it fits\b/ },
];

// A's own messages never claim B vouched before B has agreed to anything (seen live: "Glen thought
// we should connect"). The forward is in B's voice, so it may.
const ENDORSEMENT = /\b(thought|suggested|said|felt|recommended|mentioned)( that)? (we|i|you and i) (should|could|might|ought to)? ?(connect|talk|meet|chat|say hi|reach out|get in touch|speak)\b|\btold me to (reach out|contact|email|write|message|get in touch)\b|\b(suggested|recommended) (i|we) (reach out|connect|contact|email|write|message|say hi|talk)\b|\bsent me your way\b|\bpointed me (to|toward|towards) you\b/;

// "[card link]" reached the ask to B live; the card link is sent separately, never in the text.
const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{[^}\n]*\}\}|<[a-z][a-z _-]{1,30}>/i;

// Easy outs: one is kind, two is grovelling ("No pressure at all... a quick no is completely fine").
const HEDGE = /\bno (worries|pressure|problem|hard feelings)\b|\bnot a (fit|good fit)\b|\b(totally|completely|perfectly|absolutely) (fine|ok|okay)\b|\b(a )?quick no\b|\bhappy (to hear|with) a no\b|\bfine to (pass|say no|decline)\b|\b(feel free|free) to (pass|say no|decline|ignore)\b|\bunderstand if\b|\bif (now|it)('s| is) not (a good time|right|the right time)\b|\b(a )?bad time\b|\ball good\b/;

// Internal vocabulary that leaked into user-facing text (seen live: "per the org evidence", "a direct route").
export const JARGON = /\b(org evidence|evidence quote|direct (route|path)|company path|known path|org ring|the ring|orbit|snapshot|the user|person [abd]|edges|(the|this|an?) edge (between|from|to|with))\b/;
// The pipeline's names for people ("B can introduce you to D"); case-sensitive, on the raw text.
const LETTER_REF = /(?<!\b(?:[Vv]itamin|[Pp]lan|[Gg]rade|[Tt]ype|[Pp]hase|[Cc]lass|[Oo]ption|[Pp]art|[Ss]ide|[Ss]eries) )(?<![\w'’.-])[BD](?=[ ,.;:!?)'’]|$)/;

// A shared employer this big is not a link worth opening on (round three: "I know you're at
// University of Toronto, in the same university as Hannes Röst"). A heuristic list, not a headcount.
export const BIG_ORG = /\b(universit(y|ies|é|ät|at)|college|hospital|government|ministry|bank|metropolitan)\b/i;

// Gendered pronouns, by set: a message may use one only if the inputs it draws on use that set
// (round three: a forward called Sam "She"; nothing said Sam's gender).
const PRONOUNS: { set: string; re: RegExp }[] = [
  { set: "she/her", re: /\b(she|her|hers|herself)\b/i },
  { set: "he/him", re: /\b(he|him|his|himself)\b/i },
];

// A number of followers (or readers, clients…) with a descriptor: every word of the descriptor
// must be in the inputs (round three: "8k followers on Bluesky, mostly indie developers and game fans").
const AUDIENCE = "followers|subscribers|subs|readers|listeners|viewers|members|customers|clients|students|users|fans|downloads|views";
const AUDIENCE_RE = new RegExp(`(\\d[\\d.,]*\\s?[km]?\\+?)\\s+((?:[\\p{L}'-]+\\s+){0,3}?)(?:${AUDIENCE})\\b([^.;!?\\n]{0,90})`, "giu");
const QUALIFIER = /^(?:\s+(?:on|across)\s+[\p{L}.]+)?,?\s+(?:mostly|largely|primarily|mainly|predominantly|chiefly|many of them|most of them|all of them|who are|made up of|including)\s+([^,.;!?—–]+)/iu;
const numKey = (s: string) => {
  const m = s.toLowerCase().replace(/[\s,+]/g, "").match(/^(\d+(?:\.\d+)?)([km]?)$/);
  return m ? String(Math.round(Number(m[1]) * (m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : 1))) : s;
};
const stem = (t: string) => t.replace(/'s$/, "").replace(/(?<=\w{3})s$/, "");

/** Invented details about a number of followers (or readers…): the number or its descriptor isn't in the inputs. */
export function inventedAudience(text: string, aInputs: string, allInputs: string): string[] {
  const nums = (t: string) => new Set([...t.matchAll(/\d[\d.,]*\s?[km]?\b/gi)].map(m => numKey(m[0].trim())));
  const aNums = nums(aInputs), allNums = nums(`${aInputs}\n${allInputs}`);
  const words = (t: string) => new Set(tok(norm(t)).map(stem));
  const aWords = words(aInputs), allWords = words(`${aInputs}\n${allInputs}`);
  const out: string[] = [];
  for (const m of text.matchAll(AUDIENCE_RE)) {
    const n = numKey(m[1].trim());
    if (!allNums.has(n)) { out.push(m[0].trim()); continue; }
    const known = aNums.has(n) ? aWords : allWords;       // A's number: only A's own inputs may describe it
    const desc = `${m[2]} ${m[3].match(QUALIFIER)?.[1] ?? ""}`;
    const bad = [...anchors(desc)].map(stem).filter(w => !known.has(w));
    if (bad.length) out.push(`${m[0].trim()} (${bad.join(", ")})`);
  }
  return out;
}

const FUTURE = /\b(upcoming|coming up|will be (hosting|speaking|running|launching|holding|presenting)|(you're|you are|you'll be) (hosting|speaking|running|launching|holding|presenting)|looking forward to (your|the)|next (week|month)'?s?)\b/;

// Talking points are topics, not instructions ("Mention we know each other a bit" was seen live).
const INSTRUCTION = /^(mention|ask|propose|offer|discuss|talk about|bring up|share|explain|keep|tell|remind|suggest|thank|highlight|pitch|reference|note|say|let|make sure|be sure|start|open with|lead with|follow up|request|invite)\b/;

const FLATTERY = /\b(amazing|incredible|inspiring|inspirational|brilliant|awesome|fantastic|impressive|phenomenal|outstanding|stellar|wonderful|remarkable|legendary|genius|visionary|iconic)\b/;

// Talking points that could be said to anyone.
const GENERIC_POINTS = /\b(your|their|his|her) (journey|story|work|experience|background|passion|career|vision|insights|success)\b|\b(mutual|common|shared) interests\b|\bindustry trends\b|\bthe industry\b|\bnetworking\b|\bcatching up\b|\bgeneral advice\b/;

// Words too common to show that a specific thing was named.
const STOP = new Set(("about after again also among and another any are around back been before being between both " +
  "but came can come could did does doing done each even ever every from further gets give given going good great " +
  "had has have having here hers him his how into its itself just know known like made make many more most much " +
  "must near need next not now off once one only onto other our ours out over own part said same says see seen " +
  "she should since some such take than that the their them then there these they thing things this those though " +
  "through time together too under until upon very want was way well were what when where which while who whom " +
  "whose why will with within without work worked working would year years yet you your yours " +
  "collaborated collaborate collaboration cohosted hosted interviewed featured founded cofounded co-founded " +
  "worked_with mentioned team member members joined").split(" "));

export type HookWhen = { date: string | null; when: "past" | "upcoming" | "unknown" | "old" };

/**
 * When a hook happened, relative to today (YYYY-MM-DD): a date in its text wins over its page date.
 * "old" is more than 18 months back (or an undated hook naming a year two or more years back):
 * history, never the thing to act on (hookAge in lib/hooks.ts).
 */
export function hookWhen(h: Pick<Hook, "hook" | "date">, today: string): HookWhen {
  const a = hookAge(h.hook, h.date, today);
  return { date: a.date ?? null, when: a.label === "undated" ? "unknown" : a.label };
}

// ---- The hook to lead with (round seven, the demo run): Paul's opener used "Shopify Flow is now
// on API version 2026-10" while his own post on product careers, internships and jobs was the
// goal ("breaking into PM"); Leonice's used a December 2018 workshop. Pure and deterministic.

// The goal's words, plus the target roles, the career words a career goal implies, and the proper
// nouns in A's own about ("Waterloo"). D's name and org are left out: every hook mentions them.
const CAREER_GOAL = /\b(careers?|jobs?|intern(ship)?s?|break(ing)? into|get(ting)? into|hired|hiring|roles?|positions?|co-?ops?|new grads?|referrals?|mentor\w*|apm)\b/i;
const CAREER_WORDS = ["career", "internship", "intern", "job", "hiring", "recruit", "recruiting", "student", "grad", "coop",
  "cover", "letter", "resume", "interview", "mentor", "mentorship", "apm", "pm"];
const RANKS = new Set(["senior", "sr", "junior", "jr", "associate", "group", "lead", "principal", "staff", "head", "chief", "director", "vp"]);
const GOAL_STOP = new Set(["get", "chat", "minute", "minutes", "call", "talk", "meet", "about", "into", "breaking", "break", "someone", "person"]);

export function goalTerms(g: { intent: string; domain?: string; roles?: string[]; aOwn?: string; exclude?: string[] }): string[] {
  const skip = new Set((g.exclude ?? []).flatMap(x => tok(norm(x))).map(stem));
  const words = (text: string) => tok(norm(text)).map(stem)
    .filter(t => (t.length >= 3 || t === "pm") && !/^\d+$/.test(t) && !STOP.has(t) && !GOAL_STOP.has(t) && !RANKS.has(t) && !skip.has(t));
  const proper = (g.aOwn ?? "").match(/\b\p{Lu}[\p{L}\p{N}/&-]+/gu) ?? [];
  const career = CAREER_GOAL.test(`${g.intent} ${g.domain ?? ""}`) ? CAREER_WORDS : [];
  return [...new Set([...words(`${g.intent} ${g.domain ?? ""}`), ...words((g.roles ?? []).join(" ")), ...career, ...words(proper.join(" "))])];
}

// The words of a hook: its text and its url's slug ("…/posts/paul-nuschke_product-careers-internships-and-jobs-activity-…").
function hookWords(h: Pick<Hook, "hook" | "url">): Set<string> {
  const path = h.url.replace(/^https?:\/\/[^/]+/i, "").replace(/-(?:activity|ugcPost|share)-\d+.*$/i, "").replace(/^\/posts\/[^_/]+_/i, "/");
  return new Set(tok(norm(`${h.hook} ${path.replace(/[-_/.]+/g, " ")}`)).map(stem));
}

/** How many of the goal's terms a hook's text or url slug carries. */
export function hookRelevance(h: Pick<Hook, "hook" | "url">, terms: string[]): number {
  const w = hookWords(h);
  return terms.filter(t => w.has(t)).length;
}

export const LEAD_MAX_MONTHS = 24;

const monthsAgo = (date: string, today: string) => {
  const [y, m] = date.split("-").map(Number), [ty, tm] = today.split("-").map(Number);
  return (ty - y) * 12 + (tm - (m || 12));
};

// A job ad (unless the goal is a job), a tag in someone else's post and a reaction lead only when nothing else can.
const weakHook = (h: Hook, intent: string) => isHiringHook(h, intent) || MENTION_HOOK.test(h.hook) || REACTION_HOOK.test(h.hook);

/**
 * The hooks in the order the opener and the first talking point should use them: relevance to the
 * goal first, then dated within 24 months, undated, older; then the latest. A hook dated over 24
 * months back never leads while one within 24 months exists (it stays usable as history).
 */
export function rankHooks(hooks: Hook[], today: string, intent: string, terms: string[]): Hook[] {
  const day = today.slice(0, 10);
  const info = hooks.map(h => {
    const w = hookWhen(h, day);
    const date = w.date && /^\d{4}/.test(w.date) ? w.date : null;
    const age = date ? (date >= day ? 0 : monthsAgo(date, day)) : null;
    return { h, date, band: age === null ? 1 : age <= LEAD_MAX_MONTHS ? 0 : 2, rel: hookRelevance(h, terms), weak: weakHook(h, intent) };
  });
  const strongExists = info.some(x => !x.weak);
  const recentExists = info.some(x => x.band === 0 && (!x.weak || !strongExists));
  const eligible = (x: typeof info[number]) => (!x.weak || !strongExists) && !(recentExists && x.band === 2);
  return info.sort((x, y) => Number(eligible(y)) - Number(eligible(x)) || y.rel - x.rel || x.band - y.band
    || (y.date ?? "").localeCompare(x.date ?? "")).map(x => x.h);
}

// A hook's distinctive words, without the people's names or D's org (which every opener has).
function leadAnchors(h: Hook, i: Pick<MessagesInput, "aName" | "b" | "d">): Set<string> {
  return anchors(h.hook, nameToks(i.aName, i.b?.name, i.d.name, i.d.org));
}

/** The hook to lead with, or null when there are no hooks. */
export function leadHook(hooks: Hook[], today: string, intent: string, terms: string[] = []): Hook | null {
  return rankHooks(hooks, today, intent, terms)[0] ?? null;
}

// A sentence ends at . ! or ? and a space, but not after an initial or an abbreviation ("Anthony L. Wolf", "Nov. 17").
const SENTENCE_END = /(?<!\b(?:[A-Z]|Dr|Mr|Mrs|Ms|Prof|St|vs|No|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|e\.g|i\.e)\.)(?<=[.!?])\s+/;
const sentences = (s?: string) => (s ? s.split("\n").flatMap(l => l.split(SENTENCE_END)).filter(x => x.trim()) : []);

const words = (s?: string) => (s ? s.trim().split(/\s+/).filter(Boolean).length : 0);

/** Distinctive tokens of a text (>= 4 chars, not stop words, not in `exclude`). */
export function anchors(text: string, exclude: Set<string> = new Set()): Set<string> {
  return new Set(tok(norm(text)).map(t => t.replace(/'s$/, "")).filter(t => t.length >= 4 && !STOP.has(t) && !exclude.has(t)));
}

const hits = (text: string | undefined, a: Set<string>) => !!text && tok(norm(text)).some(t => a.has(t.replace(/'s$/, "")));
const opening = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(" ");
const nameToks = (...names: (string | undefined)[]) => new Set(names.flatMap(n => (n ? tok(norm(n)) : [])));

// Hostnames and paths of every url a message may cite: the evidence, the org evidence, the hooks.
function urlKey(u: string): { host: string; full: string } {
  const s = u.trim().replace(/[).,;:!?'"]+$/, "").replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const host = s.split(/[/?#]/)[0].toLowerCase();
  const path = s.slice(host.length).split(/[?#]/)[0].replace(/\/+$/, "");
  return { host, full: host + path };
}
const URL_RE = /\bhttps?:\/\/[^\s<>()]+|\b(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|co|ai|dev|app|example|ca|me|tv|store|ee|xyz|gg|so|fm|us|uk)\b(?:\/[^\s<>()]*)?/gi;

/** Urls or bare domains in a text. */
export function citedUrls(text: string): string[] {
  return [...text.matchAll(URL_RE)].map(m => m[0].replace(/[).,;:!?'"]+$/, ""));
}

// A's offers (D44 follow-up). A titled thing A sells is a Title Case run or a quoted phrase that
// contains one of these nouns; it must be one of the input offers (a normalised substring either
// way) or something the inputs already name (D's own "Creator Program" in a hook).
const OFFER_NOUN = /\b(courses?|masterclass(es)?|class(es)?|workshops?|bootcamps?|programs?|programmes?|coaching|calls?|sessions?|guides?|e-?books?|templates?|presets?|toolkits?|kits?|playbooks?|blueprints?|challenges?|cohorts?|community|membership|academy|club|bundles?|webinars?|planners?|checklists?|consults?|consultations?|audits?)\b/i;
const TITLE_WORD = /^(?:[\p{Lu}\d][\p{L}\d:'’&+.-]*|of|for|the|to|in|on|&)$/u;
const LEAD = /^(?:my|our|your|her|his|their|the|a|an)\s+/iu;
const offerKey = (s: string) => tok(norm(s)).join(" ");
const MONEY = /\$\s?\d[\d,]*(?:\.\d{1,2})?(?:\s?[km]\b)?/gi;
const moneyKey = (s: string) => s.toLowerCase().replace(/[\s,$]/g, "").replace(/\.0+$/, "");

/** Titled offer-like phrases in a text (Title Case runs and quoted phrases naming an offer noun). */
export function offerTitlesIn(text: string): string[] {
  const out: string[] = [];
  for (const q of text.matchAll(/["“]([^"”\n]{3,60})["”]/g)) if (OFFER_NOUN.test(q[1])) out.push(q[1].trim().replace(LEAD, ""));
  for (const sentence of sentences(text)) {
    const run: string[] = [];
    const flush = () => {
      while (run.length && /^(of|for|the|to|in|on|&)$/.test(run.at(-1)!)) run.pop();
      while (run.length && /^(of|for|the|to|in|on|&)$/.test(run[0])) run.shift();
      while (run.length && LEAD.test(`${run[0]} `)) run.shift();
      if (run.length >= 2 && OFFER_NOUN.test(run.join(" "))) out.push(run.join(" "));
      run.length = 0;
    };
    for (const w of sentence.split(/\s+/)) {
      const clean = w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");
      if (/['’]s$/u.test(clean)) { flush(); continue; }      // "Kay's Routine Course": the owner isn't the title
      if (clean && TITLE_WORD.test(clean)) run.push(clean); else flush();
      if (/[,;:!?)]$/.test(w)) flush();
    }
    flush();
  }
  return [...new Map(out.map(t => [offerKey(t), t])).values()];
}

/** Input offers a text mentions: the whole title, or its last two words ("routine course"). */
export function offersIn(text: string, offers: { title: string }[]): string[] {
  const t = ` ${offerKey(text)} `;
  return offers.filter(o => {
    const k = tok(norm(o.title.replace(/\([^)]*\)|[-–|]\s*\$.*$/g, ""))).filter(x => !/^\d+$/.test(x));
    const head = k.slice(-2).join(" ");
    return t.includes(` ${offerKey(o.title)} `) || (!!head && t.includes(` ${head} `));
  }).map(o => o.title);
}

/** Text the inputs give besides the offers: titled things there are D's, not invented offers. */
export function offerContext(i: MessagesInput): string {
  return [i.intent, i.aboutA, i.audience ?? "", i.d.headline ?? "", i.d.org ?? "", i.b?.headline ?? "", i.sharedContext ?? "",
    ...i.edges.map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? "", i.org?.name ?? ""].join("\n");
}

/** Titled offers in a text that aren't one of A's offers (normalised substring either way) or named in the context. */
export function unknownOffers(text: string, offers: { title: string }[], context = ""): string[] {
  const ctx = ` ${offerKey(context)} `;
  return offerTitlesIn(text).filter(c => {
    const k = offerKey(c);
    if (!k) return false;
    if (ctx.includes(` ${k} `)) return false;
    return !offers.some(o => { const t = offerKey(o.title); return ` ${t} `.includes(` ${k} `) || ` ${k} `.includes(` ${t} `); });
  });
}

/** Dollar amounts in a text that are neither an offer's price nor in the inputs' evidence. */
export function strayPrices(text: string, offers: { price?: string }[], context = ""): string[] {
  const ok = new Set([...offers.flatMap(o => (o.price ? [...o.price.matchAll(MONEY)].map(m => moneyKey(m[0])) : [])),
    ...[...context.matchAll(MONEY)].map(m => moneyKey(m[0]))]);
  return [...text.matchAll(MONEY)].map(m => m[0].trim()).filter(m => !ok.has(moneyKey(m)));
}

export function inputUrls(i: MessagesInput): string[] {
  return [...i.edges.map(e => e.url), ...(i.cEdges ?? []).map(e => e.url), ...i.hooks.map(h => h.url), ...(i.org ? [i.org.url] : []), ...(i.cOrg ? [i.cOrg.url] : [])];
}

/** Checks one path's messages against the rubric and the inputs they were written from. */
export function lintMessages(m: Messages, i: MessagesInput): LintResult {
  const issues: LintIssue[] = [];
  const add = (field: LintField, rule: LintRule, detail: string) => issues.push({ field, rule, detail });
  const people = nameToks(i.aName, i.b?.name, i.c?.name, i.d.name);
  const bodies: [LintField, string | undefined][] = [["toB", m.toB], ["forwardable", m.forwardable], ["forwardableToD", m.forwardableToD], ["toD", m.toD], ["subjectLine", m.subjectLine]];
  const points: [LintField, string][] = [
    ...m.talkingPoints.withB.map(p => ["withB", p] as [LintField, string]),
    ...m.talkingPoints.withD.map(p => ["withD", p.point] as [LintField, string]),
  ];

  for (const f of ["toB", "forwardable", "forwardableToD", "toD"] as const) {
    const n = words(m[f]);
    if (n > WORD_LIMITS[f]) add(f, "length", `${n} words, limit ${WORD_LIMITS[f]}: cut at least ${n - WORD_LIMITS[f]} words`);
  }
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    for (const b of BANNED_PHRASES) if (b.re.test(norm(text))) add(f, "banned", b.label);
  }
  const flat = norm(m.toD).match(FLATTERY);
  if (flat) add("toD", "flattery", flat[0]);
  for (const [f, text] of [["toD", m.toD], ["subjectLine", m.subjectLine]] as const) {
    const e = text && norm(text).match(ENDORSEMENT);
    if (e) add(f, "endorsement", e[0]);
  }
  for (const [f, text] of [...bodies, ...points]) {
    const ph = text?.match(PLACEHOLDER);
    if (ph) add(f, "placeholder", ph[0]);
    const j = text ? jargonIn(text) : null;
    if (j) add(f, "jargon", j);
  }
  for (const f of ["toB", "toD"] as const) {
    const n = sentences(m[f]).filter(x => HEDGE.test(norm(x))).length;
    if (n > 1) add(f, "double_hedge", `${n} easy-out sentences`);
  }
  // A hook that already happened is never written as upcoming (seen live: a Nov 25 workshop on Dec 5).
  const today = i.today ?? new Date().toISOString().slice(0, 10);
  for (const h of i.hooks) {
    const when = hookWhen(h, today).when;
    if (when !== "past" && when !== "old") continue;
    const a = anchors(h.hook, nameToks(i.aName, i.b?.name, i.d.name));
    for (const [f, text] of bodies) {
      const bad = sentences(text).find(x => FUTURE.test(norm(x)) && tok(norm(x)).filter(t => a.has(t)).length >= Math.min(2, a.size));
      if (bad) add(f, "past_as_future", bad.trim());
    }
  }

  // A's offers (D44 follow-up): only real ones, one per message, no stray prices, and not to a B who knows A well.
  const offers = i.offers ?? [];
  const ctx = offerContext(i);
  const evidence = [...i.edges.map(e => e.quote), ...(i.cEdges ?? []).map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? "", i.cOrg?.quote ?? ""].join("\n");
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    for (const u of unknownOffers(text, offers, ctx)) add(f, "offer_unknown", `"${u}" isn't one of A's offers`);
    for (const p of strayPrices(text, offers, evidence)) add(f, "offer_price", `${p} isn't an offer's price`);
  }
  for (const [f, text] of bodies) {
    const named = text ? offersIn(text, offers) : [];
    if (named.length >= 2) add(f, "offer_count", `names ${named.length} offers; at most one`);
  }
  if (i.closeness === 3 && m.toB && offersIn(m.toB, offers).length) add("toB", "offer_to_b", "B knows A well and already knows what A sells");

  // Facts about people: gendered pronouns only where the inputs use them, no invented audience
  // details, no first-person claims or A–B history the inputs don't state (round four). BLOCKING.
  const src = pronounSources(i);
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    // The forward is about A in the third person: only A's own inputs may give A a pronoun.
    for (const p of badPronouns(text, f === "forwardable" || f === "forwardableToD" ? src.a : src.all)) {
      add(f, "pronoun", `"${p.hit}": the inputs never use ${p.set}; use the name or they`);
    }
    for (const x of inventedAudience(text, src.a, src.all)) add(f, "invented_fact", `"${x}" isn't in the inputs`);
    for (const x of inventedClaims(text, i)) {
      add(f, "invented_fact", `"${x}" claims something A never said (A watched/read/follows it, or a past conversation); say what they did: "you released…", "your episode with…"`);
    }
    for (const x of inventedDeeds(text, f, i)) {
      add(f, "invented_fact", `"${x}" says ${firstName(i.aName)} did something (wrote, posted, shared, reached out, met, attended) that A's own words never say; a hook is what the other person did`);
    }
  }

  // Courtesy (round four): toB and toD greet the person by name; one "!" per message at most.
  for (const [f, to] of [["toB", i.b?.name], ["toD", i.d.name]] as const) {
    const text = m[f];
    if (text && to && !greetsByName(text, to)) add(f, "greeting", `doesn't open with a greeting that names ${firstName(to)}`);
  }
  for (const [f, text] of bodies) {
    const n = (text?.match(/!/g) ?? []).length;
    if (n > 1) add(f, "exclaim", `${n} exclamation marks; at most one`);
  }
  if (!askIsQuestion(m.toD)) add("toD", "ask_question", "the ask isn't a question: end with one direct question");
  for (const [f, text] of [...bodies, ...points]) {
    for (const y of yearlessMentions(text ?? "", i, today)) add(f, "hook_year", `"${y.sentence}": say ${y.month} ${y.year}, it was over ${YEAR_MONTHS} months ago`);
  }

  // Round five: one ask, links told as the evidence tells them, no "recently" on an old hook,
  // no job ad as the opener, a named sign-off, B in the first person in B's forward, closed brackets.
  const dbl = doubleAsk(m.toD);
  if (dbl) add("toD", "double_ask", `"${dbl}": one ask only; drop the second request ("and would you…", "in return")`);
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    for (const x of overstatedLinks(text, f, i)) {
      add(f, "overstated_link", `"${x}": describe each link only with its own verb (${linkVerbs(i)}); never collaboration, partnership or a working relationship the evidence doesn't state`);
    }
    for (const x of staleRecent(text, i, today)) add(f, "stale_recent", `"${x}": that was over ${RECENT_DAYS} days ago; drop "recently"/"just" and give the month and year`);
    for (const x of unbalanced(text)) add(f, "parens", `"${x}": unclosed parenthesis`);
  }
  // Round seven: the ask is the real ask, never permission to ask ("Could I send a pitch to ask for a chat?").
  const ata = askToAsk(m.toD);
  if (ata) add("toD", "ask_to_ask", `"${ata}": that asks permission to ask; ask the real thing ("Would you have 20 minutes for a chat about …?")`);
  const top = i.goalTerms?.length ? leadHook(i.hooks, today, i.intent, i.goalTerms) : null;
  if (top && hookRelevance(top, i.goalTerms!) > 0 && !hits(opening(sentenceCore(m.toD), 30), leadAnchors(top, i))) {
    add("toD", "hook_lead", `doesn't lead with the hook that fits the goal: "${top.hook}"`);
  }
  const lead = sentences(sentenceCore(m.toD))[0] ?? "";
  if (HIRING.test(lead) && !JOB_GOAL.test(i.intent)) add("toD", "hook_kind", "opens on a job ad or hiring post; lead with something D made, said or did");
  for (const f of ["toB", "toD"] as const) {
    if (m[f] && bareSignOff(m[f]!) >= 0) add(f, "sign_off", `the sign-off has no name; sign it ${firstName(i.aName)}`);
  }
  if (m.forwardable && i.kind !== "known") {
    for (const x of bThirdPerson(m.forwardable, i)) add("forwardable", "b_third_person", `"${x}": the forward is in ${firstName(i.b!.name)}'s own voice; say "me", not "${firstName(i.b!.name)}"`);
  }

  // Round six: a stale D in the past tense, B's employer only from B's own profile, closeness never
  // stated, nobody speaking as D's company, no "liked a post" as a topic or the opener.
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    for (const x of stalePresent(text, f, i)) add(f, "stale_present", `"${x}": ${firstName(i.d.name)} may have moved on (${i.d.stale!.reason}); say it in the past tense with that reason`);
    for (const x of bOrgClaims(text, f, i)) add(f, "b_org", `"${x}": ${i.b ? firstName(i.b.name) : "B"}'s own profile says ${i.b?.org || i.b?.headline || "nothing about where they work"}; never another employer`);
    for (const x of statedCloseness(text)) add(f, "closeness", `"${x}": closeness sets the tone, never say it`);
    for (const x of brandVoice(text, f, i)) add(f, "voice", `"${x}": never speak as ${i.d.org ?? "D's company"} ("like ours", "our brand"); name it`);
  }
  for (const [f, p] of points) if (REACTION_HOOK.test(p)) add(f, "hook_kind", `"${p}": D only liked or commented on it; not a topic`);
  if (REACTION_LEAD.test(lead)) add("toD", "hook_kind", "opens on a post D only liked or commented on; lead with something D made, said or did");

  // Ask to B opens with the shared thing: what the B–D evidence is about (the org on a company path).
  const bigOrg = i.kind === "company" && !!i.org && BIG_ORG.test(i.org.name);
  if (bigOrg && m.toB) {
    const first = sentences(m.toB.replace(/^\s*(hi|hey|hello|dear)\b[^,\n]{0,40}[,\n]/i, ""))[0] ?? "";
    if (hits(first, anchors(i.org!.name))) add("toB", "big_org_lead", `opens on ${i.org!.name}, which is too big to be the link`);
  }
  if (i.kind !== "known" && m.toB && !bigOrg) {
    const ref = (i.kind === "company" || (i.kind === "chain" && !i.edges.length)) && i.org
      ? anchors(i.org.name)
      : anchors(i.edges.map(e => e.quote).join(" "), new Set([...people, ...nameToks(i.d.org ?? "")]));
    if (ref.size && !hits(opening(m.toB, 45), ref)) add("toB", "shared_ref", `doesn't open with the shared thing (${[...ref].slice(0, 4).join(", ")})`);
  }

  // Forward to D: names A and ties A to D's actual work (the hooks, else the evidence and headline).
  const dWork = anchors(
    i.hooks.length ? i.hooks.map(h => h.hook).join(" ") : [...i.edges.map(e => e.quote), ...(i.cEdges ?? []).map(e => e.quote), i.d.headline ?? ""].join(" "),
    people,
  );
  if (i.kind !== "known" && m.forwardable) {
    if (i.aName.trim() && !hits(m.forwardable, nameToks(i.aName))) add("forwardable", "a_name", `doesn't name ${i.aName}`);
    if (dWork.size && !hits(m.forwardable, dWork)) add("forwardable", "d_work", "doesn't say why A fits D's work");
  }
  // A chain (D50): the ask names C, the note C passes on names A, and nothing says B knows D.
  if (i.kind === "chain" && i.c) {
    if (m.toB && !hits(m.toB, nameToks(i.c.name))) add("toB", "c_name", `doesn't name ${firstName(i.c.name)}, who the intro is to`);
    if (m.forwardableToD && i.aName.trim() && !hits(m.forwardableToD, nameToks(i.aName))) add("forwardableToD", "a_name", `doesn't name ${i.aName}`);
    for (const [f, text] of bodies) for (const x of bKnowsD(text ?? "", f, i)) add(f, "b_knows_d", `"${x}": ${firstName(i.b!.name)} has no public link to ${firstName(i.d.name)}; only ${firstName(i.c.name)} does`);
  }

  // The opener leads with D's own recent thing.
  // A job ad is never the opener (round five), so it doesn't count as D's recent thing either.
  const real = i.hooks.filter(h => !isHiringHook(h, i.intent));
  const fresh = (real.length ? real : i.hooks).filter(h => hookWhen(h, today).when !== "old");
  const hookWords = anchors((fresh.length ? fresh : i.hooks).map(h => h.hook).join(" "), people);
  if (hookWords.size && !hits(opening(m.toD, 25), hookWords)) add("toD", "hook_first", "doesn't lead with D's recent thing");

  // Things to talk about: concrete and tied to a source.
  const sources = anchors([
    ...i.edges.map(e => e.quote), ...(i.cEdges ?? []).map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? "", i.org?.name ?? "",
    i.cOrg?.quote ?? "", i.sharedContext ?? "", i.aboutA, i.intent, i.d.headline ?? "", i.b?.headline ?? "", i.c?.headline ?? "",
    ...(i.offers ?? []).map(o => o.title), i.audience ?? "",
  ].join(" "));
  const hookUrls = new Set(i.hooks.map(h => urlKey(h.url).full));
  for (const [f, p] of points) {
    if (GENERIC_POINTS.test(norm(p))) { add(f, "generic_point", p); continue; }
    if (INSTRUCTION.test(norm(p))) { add(f, "instruction_point", p); continue; }
    if (f === "withB" && hits(p, people)) continue;     // "the intro to Maya" is the exact ask
    if (!hits(p, sources)) add(f, "untied_point", p);
  }
  for (const p of m.talkingPoints.withD) {
    if (p.url && !hookUrls.has(urlKey(p.url).full)) add("withD", "unknown_url", p.url);
  }
  // Sourced points only (round four): at least two, when the inputs have two sources to draw on.
  const sourced = m.talkingPoints.withD.filter(p => p.url || pointSource(p.point, i) !== null).length;
  const want = Math.min(2, hookUrls.size + (i.edges.length || i.org ? 1 : 0));
  if (sourced < want) add("withD", "few_points", `${sourced} sourced; give ${want} or more, each from a hook or the evidence with its url, never a generic one`);

  // Every url or domain a message cites must be one of the inputs' receipts.
  const known = inputUrls(i).map(urlKey);
  const hosts = new Set(known.map(k => k.host)), fulls = new Set(known.map(k => k.full));
  for (const [f, text] of [...bodies, ...points]) {
    for (const u of citedUrls(text ?? "")) {
      const k = urlKey(u);
      const ok = k.full === k.host ? hosts.has(k.host) : fulls.has(k.full);
      if (!ok) add(f, "unknown_url", u);
    }
  }
  return { ok: issues.length === 0, issues };
}

// ---- Round four: invented first-person claims, courtesy, asks, dated hooks, sourced points.

// "I watched your interview", "Kay also read Oyéta's interview": a hook is evidence that D did
// something, never that A consumed it. Only A's own words (ABOUT A, the voice note) can say so.
const CONSUME = String.raw`(?:also |really |just |recently |actually |even |finally )?(?:watched|listened to|listened|read|saw|seen|devoured|binged|caught|came across|stumbled (?:on|upon|across)|(?:keep|kept) (?:thinking|coming back)|(?:have |has |had |'ve )?been (?:thinking|following|watching|listening|reading|loving|enjoying)|(?:have |has |'ve )?followed|follow your|(?:lov(?:e|ed)|enjoy(?:ed)?|admire[ds]?) (?:your|the|this|that|how|what|his|her|their|it|seeing|reading|watching|listening|hearing))\b`;
const CONSUME_ANY = new RegExp(`\\b${CONSUME}`);
// The same claim with the thing as the subject ("your episode stuck with me", seen live after the fix).
const OPINION = /\s*,?\s*\b(?:really |has |have )?(?:stuck with me|stayed with me|resonated with me|caught my eye|blew me away|made me think|got me thinking|inspired me)\b/i;
// History between A and B (or D) that nothing in the inputs states (round four: "Jennifer and Sam's
// existing connection and recent conversations").
const HISTORY = /\b(recent|ongoing|our last|our past|past|previous|earlier) (conversations?|chats?|talks?|calls?|catch-?ups?|exchanges?)\b|\bexisting (working )?(connection|relationship)\b|\bas we (discussed|talked about|spoke about|chatted about)\b|\bwhen we (last )?(spoke|talked|chatted|met|caught up)\b|\blast time we\b|\b(we've|we have) been (talking|chatting|speaking)\b|\bwe (spoke|talked|chatted) (about|last|recently)\b|\byou mentioned\b|\blike you said\b/;
const HISTORY_OK = /\b(talk|spoke|speak|chat|convers|discuss|met|meet|call|catch|mention)/;

const firstName = (name: string) => name.replace(/["“”][^"“”]*["“”]/g, " ").split(/\s+/)
  .find(p => p && !/^(dr|prof|mr|mrs|ms|mx|sir)\.?$/i.test(p)) ?? name;

/** Sentences that claim A consumed something, or a history with B or D, that A's own inputs don't state. */
export function inventedClaims(text: string, i: MessagesInput): string[] {
  const aSaid = norm(`${i.aboutA}\n${i.sharedContext ?? ""}`);
  const names = [...new Set([i.aName, firstName(i.aName)].map(n => escapeRe(norm(n))))].filter(Boolean).map(n => `|${n}`).join("");
  const subject = new RegExp(`\\b(?:i|we|i've|we've|i have|we have${names})\\s+${CONSUME}`);
  const consumeOk = CONSUME_ANY.test(aSaid);
  const historyOk = HISTORY_OK.test(norm(i.sharedContext ?? ""));
  return sentences(text).filter(x => {
    const n = norm(x);
    return (!consumeOk && (subject.test(n) || OPINION.test(n))) || (!historyOk && HISTORY.test(n));
  }).map(x => x.trim());
}

// D50 live: C's note to D said Kenny "wrote about your Shopify Foundations role". The hook was
// D's own post; A wrote nothing. Like consuming, a deed of A's (wrote, posted, commented, shared,
// reached out, messaged, met, spoke with, attended) is only said when A's own words say it.
const DEEDS: { family: string; verb: string; own: RegExp }[] = [
  { family: "wrote", verb: String.raw`wrote|written`, own: /\b(wrote|written|write|writes|writing|blog)/ },
  { family: "posted", verb: String.raw`posted|blogged`, own: /\b(post|posted|posting|blog)/ },
  { family: "commented", verb: String.raw`commented|replied`, own: /\b(comment|replied|reply)/ },
  { family: "shared", verb: String.raw`shared|reshared|reposted|retweeted`, own: /\b(shared|reshared|reposted|retweeted)\b/ },
  { family: "reached out", verb: String.raw`reached out|messaged|dm'?e?d|emailed|pinged|wrote to`, own: /\b(reached out|messaged|dm'?e?d|emailed|pinged|wrote to)\b/ },
  { family: "met", verb: String.raw`met|spoke (?:with|to)|talked (?:with|to)|chatted (?:with|to)|caught up with|connected with`, own: /\b(met|meet|spoke|talked|chatted|caught up|connected)\b/ },
  { family: "attended", verb: String.raw`attended|went to|showed up at`, own: /\b(attend|went to|showed up)/ },
];
// The aux and adverbs between the subject and the verb: "Kenny has also written", "I've just posted".
const DEED_AUX = String.raw`(?:'s|'ve|'d|,? who|\s+(?:has|have|had|also|recently|just|actually|already|once|even|previously|personally|really|did))*`;
// "I've written a short note below", "I shared a blurb you can forward": about this message, not a claim.
const ABOUT_THIS = /^\s*(?:you\s+)?(?:a |an |the |this |my |our )?(?:short |quick |brief |little )?(?:note|blurb|message|intro|summary|draft|below|above|here)\b/;
const PRONOUN_SUBJ = /\b(he|she|they)(?='s|'ve|'d|\s)/g;

const voiceOfA = (f: LintField) => f === "toB" || f === "toD" || f === "subjectLine" || f === "withB" || f === "withD";
const forwardField = (f: LintField) => f === "forwardable" || f === "forwardableToD";

/**
 * Sentences that say A did something (wrote, posted, commented, shared, reached out, met, spoke
 * with, attended) that A's own words (aOwn, else ABOUT A; HOW A KNOWS and the voice note) don't
 * say. A is "I"/"we" in A's own fields, A's name anywhere, and he/she/they in a forward when the
 * last person named before it is A. Sentences come back as splitSentences gives them, trimmed.
 */
export function inventedDeeds(text: string, f: LintField, i: MessagesInput): string[] {
  const own = norm(`${i.aOwn ?? i.aboutA}\n${i.sharedContext ?? ""}`);
  const families = DEEDS.filter(d => !d.own.test(own));
  if (!families.length || !text.trim()) return [];
  const aNames = [...new Set([i.aName, firstName(i.aName)].map(n => norm(n)).filter(Boolean))];
  const subjects = [...aNames.map(escapeRe), ...(voiceOfA(f) ? ["i", "we"] : [])];
  if (!subjects.length) return [];
  const verbs = families.map(d => d.verb).join("|");
  const re = (subj: string) => new RegExp(`(?:^|[^\\p{L}'])(?:${subj})${DEED_AUX}\\s+(?:${verbs})\\b(.*)$`, "u");
  const named = re(subjects.join("|"));
  const pron = re("he|she|they");
  const others = [i.b?.name, i.c?.name, i.d.name].filter((n): n is string => !!n).flatMap(n => [norm(n), norm(firstName(n))]);
  const lastIsA = (before: string) => {
    const at = (ns: string[]) => Math.max(-1, ...ns.map(n => before.lastIndexOf(n)));
    const a = at(aNames);
    return a >= 0 && a >= at(others);
  };
  const deed = (n: string, rx: RegExp) => { const m = n.match(rx); return !!m && !ABOUT_THIS.test(m[1]); };
  const out: string[] = [];
  let before = "";
  for (const line of text.split("\n")) {
    for (const s of line.split(SENTENCE_END)) {
      const n = norm(s);
      let bad = deed(n, named);
      if (!bad && forwardField(f)) {
        for (const m of n.matchAll(PRONOUN_SUBJ)) {
          if (lastIsA(`${before} ${n.slice(0, m.index)}`) && deed(n.slice(m.index), pron)) { bad = true; break; }
        }
      }
      if (bad && s.trim()) out.push(s.trim());
      before += ` ${n}`;
    }
  }
  return out;
}

const RAW_CONSUME = CONSUME.replace(/'/g, "['’]");

/**
 * Removes an invented consumption claim from one sentence: "I saw that you were named…" and "I saw
 * you were named…" keep their clause ("You were named…"); anything else ("I watched X's interview")
 * has no claim-free reading, so the sentence is dropped (null). A history claim is always dropped.
 */
export function unclaim(sentence: string, i: MessagesInput): string | null {
  if (!inventedClaims(sentence, i).length) return sentence;
  if (HISTORY.test(norm(sentence))) return null;
  // "Your episode with Oyéta stuck with me." keeps the observation: "Your episode with Oyéta."
  if (OPINION.test(sentence)) {
    const out = sentence.replace(OPINION, "").replace(/\s+([.!?])/g, "$1");
    return inventedClaims(out, i).length ? null : out;
  }
  const names = [...new Set([i.aName, firstName(i.aName)])].filter(Boolean).map(n => `|${escapeRe(n)}`).join("");
  const re = new RegExp(`\\b(?:I|we|I['’]ve|we['’]ve|I have|we have${names})\\s+${RAW_CONSUME}\\s*(?:that\\s+|about\\s+)?`, "iu");
  const m = sentence.match(re);
  if (!m) return null;
  const prefix = sentence.slice(0, m.index), rest = sentence.slice(m.index! + m[0].length);
  const clause = /that\s+$/i.test(m[0]) || /^you\s+(?!r)\p{L}/iu.test(rest);
  if (!clause || !rest.trim()) return null;
  const out = prefix.trim() ? `${prefix}${rest}` : rest[0].toUpperCase() + rest.slice(1);
  return inventedClaims(out, i).length ? null : out;
}

/** The texts a field may draw pronouns from: the forward is about A, so only A's own inputs. */
// Round six: "she's looking" in a forward, from the model's own "She also runs…" in ABOUT A. With
// A's own words given (aOwn), the model-written about and intent are not a source of A's pronoun.
function pronounSources(i: MessagesInput): { a: string; all: string } {
  const own = i.aOwn !== undefined;
  const a = [own ? i.aOwn! : i.aboutA, i.audience ?? "", i.sharedContext ?? "", ...(i.offers ?? []).map(o => o.title)].join("\n");
  const ctx = offerContext(own ? { ...i, aboutA: "", intent: "" } : i);
  return { a, all: [a, own ? "" : i.intent, i.b?.headline ?? "", i.c?.headline ?? "", i.d.headline ?? "", i.d.org ?? "", ctx].join("\n") };
}

/** The gendered pronoun sets a field may not use, with the first hit of each. */
function badPronouns(text: string, src: string): { set: string; hit: string; re: RegExp }[] {
  return PRONOUNS.flatMap(p => {
    const hit = text.match(p.re);
    return hit && !p.re.test(src) ? [{ set: p.set, hit: hit[0], re: p.re }] : [];
  });
}

const sentenceCore = (text: string) => {
  // The greeting and sign-off lines are not sentences of the message.
  const lines = text.split("\n");
  const short = (l: string) => !l.trim() || (words(l) <= 3 && !/[.!?]$/.test(l.trim()));
  let a = 0, z = lines.length;
  while (a < z && short(lines[a])) a++;
  while (z > a && short(lines[z - 1])) z--;
  return lines.slice(a, z).join(" ");
};

/** The opener's ask is a question: one of its last two sentences has a "?" (round four: "…, if it fits."). */
export function askIsQuestion(toD: string): boolean {
  const s = sentences(sentenceCore(toD));
  return s.slice(-2).some(x => x.includes("?"));
}

/** Whether the first few words greet the person by name ("Hi Glen,", "Hey Dr. Hoffman", "Glen,"). */
export function greetsByName(text: string, name: string): boolean {
  const want = nameToks(name.replace(/["“”]/g, " "));
  return tok(norm(opening(text, 6))).some(t => want.has(t.replace(/'s$/, "")));
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Round five: "December 19" for a Dec 2025 post, a year back less two weeks: 6 months, not 12.
export const YEAR_MONTHS = 6;

/** Dated hooks more than YEAR_MONTHS back: a mention of their month must carry the year. */
function yearHooks(i: MessagesInput, today: string): { hook: Hook; year: string; month: string; words: Set<string> }[] {
  const t = new Date(`${today}T00:00:00Z`);
  t.setUTCMonth(t.getUTCMonth() - YEAR_MONTHS);
  const cut = t.toISOString().slice(0, 10);
  const people = nameToks(i.aName, i.b?.name, i.d.name);
  return i.hooks.flatMap(h => {
    const d = hookWhen(h, today).date;
    if (!d || !/^\d{4}-\d\d/.test(d) || d >= cut) return [];
    return [{ hook: h, year: d.slice(0, 4), month: MONTHS[Number(d.slice(5, 7)) - 1], words: anchors(h.hook, people) }];
  });
}

const monthRe = (month: string) => new RegExp(`\\b(${month}|${month.slice(0, 3)}\\.?)(\\s+\\d{1,2}(?:st|nd|rd|th)?)?\\b(?!,?\\s+\\d{4})(?!\\s*'\\d\\d)`, "g");

/** Sentences naming an old hook's month without its year ("in August" for Aug 2025). */
function yearlessMentions(text: string, i: MessagesInput, today: string): { sentence: string; month: string; year: string }[] {
  const out: { sentence: string; month: string; year: string }[] = [];
  for (const y of yearHooks(i, today)) {
    for (const x of sentences(text)) {
      if (!monthRe(y.month).test(x)) continue;
      if (tok(norm(x)).filter(t => y.words.has(t)).length < Math.min(2, y.words.size)) continue;
      out.push({ sentence: x.trim(), month: y.month, year: y.year });
    }
  }
  return out;
}

/**
 * withD points keep their source (round four: 10 of 27 had none, several generic). A point with no
 * url gets the url of the hook it plainly comes from (two distinctive words shared); a point from
 * the B–D (or A–D) evidence or A's voice note stays without one, since links are hooks only (the
 * card's rule); anything else is dropped. Never padded.
 */
export function sourcedPoints(points: Messages["talkingPoints"]["withD"], i: MessagesInput): Messages["talkingPoints"]["withD"] {
  return points.flatMap(p => {
    if (p.url) return [p];
    const s = pointSource(p.point, i);
    return s === null ? [] : [{ point: p.point, url: s || null }];
  });
}

/** Where a talking point comes from: a hook's url, "" for the evidence or the voice note, null for nowhere. */
function pointSource(point: string, i: MessagesInput): string | null {
  // Names and D's org don't tie a point to a source: "How Glow Recipe works with a startup" is generic.
  const people = nameToks(i.aName, i.b?.name, i.c?.name, i.d.name, i.d.org, i.org?.name);
  const t = new Set(tok(norm(point)).map(w => w.replace(/'s$/, "")));
  const tied = (text: string) => {
    const w = anchors(text, people);
    return w.size > 0 && [...w].filter(x => t.has(x)).length >= Math.min(2, w.size);
  };
  const hook = i.hooks.find(h => tied(h.hook));
  if (hook) return hook.url;
  if ([...i.edges.map(e => e.quote), ...(i.cEdges ?? []).map(e => e.quote), i.org?.quote ?? "", i.cOrg?.quote ?? ""].some(tied)) return "";
  return hits(point, anchors(i.sharedContext ?? "", people)) ? "" : null;
}

const splitSentences = (line: string) => line.split(SENTENCE_END);

/** Drops whole sentences matching `bad`, keeping the line structure (greeting, paragraphs, sign-off). */
function dropSentences(text: string, bad: (s: string) => boolean): string {
  return text.split("\n").map(l => splitSentences(l).filter(x => !bad(x)).join(" "))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const SET_FORMS: Record<string, RegExp> = {
  "she/her": /\b(she's|she|hers|herself|her)\b/gi,
  "he/him": /\b(he's|he|him|his|himself)\b/gi,
};
// After these "her" is the object ("introduce her to"), otherwise it is possessive ("her show").
const NOT_NOUN = new Set(["and", "or", "to", "for", "about", "at", "in", "on", "with", "from", "by", "the", "a", "an", "if", "as", "that", "this", "too", "know", "again", "directly", "first"]);

/**
 * Replaces a pronoun the inputs never use with the name of the last person named before it (the
 * forward is about A, so `fallback` is A's name there); a sentence with no one to refer to is dropped.
 */
export function fixPronouns(text: string, sets: string[], people: string[], fallback?: string): string {
  if (!sets.length) return text;
  const alts = people.flatMap(n => {
    const first = firstName(n);
    return [...new Set([n.replace(/["“”]/g, ""), first, n.split(/\s+/).at(-1)!])].filter(x => x.length > 1).map(x => ({ x, first }));
  }).sort((p, q) => q.x.length - p.x.length);
  const forms = sets.map(s => SET_FORMS[s].source.replace(/^\\b\(|\)\\b$/g, "")).join("|");
  const re = new RegExp(`\\b(${alts.map(a => escapeRe(a.x)).join("|")})\\b|\\b(${forms})\\b(\\s+[\\p{L}'’-]+)?`, "giu");
  let last = fallback;
  const out = text.split("\n").map(line => splitSentences(line).map(sentence => {
    let orphan = false;
    let named = "";       // the subject a pronoun in this sentence became: "Erin is looking for Erin's deal" reads "their deal"
    const own = (who: string, rest: string) => (named === who ? `their${rest}` : `${who}'s${rest}`);
    const fixed = sentence.replace(re, (m, name: string | undefined, pro: string | undefined, next: string | undefined, at: number, all: string) => {
      if (name) { last = alts.find(a => a.x.toLowerCase() === name.toLowerCase())?.first ?? name; return m; }
      if (!last) { orphan = true; return m; }
      const p = pro!.toLowerCase(), rest = next ?? "";
      const who = last;
      // her: possessive before a noun, else the object.
      const w = rest.trim().toLowerCase();
      // "looking for her first paid deal": "her first" before a noun is possessive ("introduce her first." is not).
      const after = all.slice(at + m.length).match(/^\s+([\p{L}'’-]+)/u)?.[1]?.toLowerCase();
      const noun = w && /^[\p{L}]/u.test(w) && (!NOT_NOUN.has(w) || (w === "first" && !!after && !NOT_NOUN.has(after)));
      if (p === "his" || p === "hers" || (p === "her" && noun)) return own(who, rest);
      if (p === "he" || p === "she" || p === "he's" || p === "she's") named = who;
      // "he's been" is "has", "he's looking" is "is".
      if (p === "he's" || p === "she's") return `${who} ${/^\s+(been|got|gotten|had|done|made|shipped|built|launched|worked)\b/i.test(rest) ? "has" : "is"}${rest}`;
      return `${who}${rest}`;
    });
    return orphan ? "" : fixed;
  }).filter(Boolean).join(" ")).join("\n");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

// A style card learned from sales copy ran three "!" into one ask (round four): one per message.
const capExclaim = (s: string) => {
  let seen = false;
  return s.replace(/!+/g, () => (seen ? "." : ((seen = true), "!"))).replace(/([?!])\s*\.(?=\s|$)/g, "$1");
};

function addYears(text: string, i: MessagesInput, today: string): string {
  let out = text;
  for (const y of yearlessMentions(text, i, today)) {
    const fixed = y.sentence.replace(monthRe(y.month), (m, mon: string, day?: string) => `${mon}${day ?? ""}${day ? "," : ""} ${y.year}`);
    out = out.replace(y.sentence, fixed);
  }
  return out;
}

// The first talking point is the hook that fits the goal (round seven), when the model wrote one from it.
function leadFirst(points: Messages["talkingPoints"]["withD"], i: MessagesInput, today: string): Messages["talkingPoints"]["withD"] {
  const top = i.goalTerms?.length ? leadHook(i.hooks, today, i.intent, i.goalTerms) : null;
  if (!top || hookRelevance(top, i.goalTerms!) === 0) return points;
  const k = points.findIndex(p => p.url && urlKey(p.url).full === urlKey(top.url).full);
  return k > 0 ? [points[k], ...points.slice(0, k), ...points.slice(k + 1)] : points;
}

/**
 * The deterministic pass after the regeneration (round four). Always: a greeting that names the
 * person on toB and toD, at most one "!" per message, no "?.", the year on an old hook's month.
 * The BLOCKING rules: a sentence with an invented claim or an invented audience detail is dropped,
 * a pronoun the inputs never use becomes the name, a talking point that breaks either is dropped.
 * Round five: the opener keeps its first ask, "recently" goes from an old hook, an upgraded link
 * loses its clause (a point making one is dropped), B's forward says "me" for B, an unclosed
 * bracket loses its fragment, and a bare sign-off gets A's first name.
 */
export function repairMessages(m: Messages, i: MessagesInput, greeting = "Hi"): Messages {
  const today = i.today ?? new Date().toISOString().slice(0, 10);
  // Round seven: Your voice follows the card; no sign-off in A's writing: none. Generic keeps
  // "Hi Leonice," and "Thanks,\nKenny". Round eight: no greeting in A's writing used to mean the
  // bare name ("Ricky,"), which read curt; now it's "Hey Ricky," to B and "Hi John," to D.
  const card = i.style === "mine" ? i.styleCard : undefined;
  const warm = !!card && !card.greeting;
  const noSignOff = !!card && !card.signOff;
  const src = pronounSources(i);
  const people = [i.aName, ...(i.b ? [i.b.name] : []), ...(i.c ? [i.c.name] : []), i.d.name];
  const invented = (s: string, f: LintField) => inventedClaims(s, i).length > 0
    || inventedAudience(s, src.a, f === "forwardable" || f === "forwardableToD" ? src.a : src.all).length > 0
    || bKnowsD(s, f, i).length > 0
    || inventedDeeds(s, f, i).length > 0;
  const body = (f: "toB" | "forwardable" | "forwardableToD" | "toD", text: string): string => {
    const aboutA = f === "forwardable" || f === "forwardableToD";
    let t = text.split("\n").map(l => splitSentences(l).flatMap(x => unclaim(x, i) ?? []).join(" ")).join("\n");
    // A pronoun's deed needs the sentences before it ("Kenny is… He wrote about…"), so whole-text.
    const deeds = new Set(inventedDeeds(t, f, i));
    t = roundSix(dropSentences(t, s => deeds.has(s.trim()) || invented(s, f)), f, i);
    const sets = badPronouns(t, aboutA ? src.a : src.all).map(x => x.set);
    t = fixPronouns(t, sets, people, aboutA ? firstName(i.aName) : undefined);
    t = addYears(capExclaim(t), i, today);
    if (f === "toD") t = realAsk(oneAsk(t));
    t = balanceParens(dropOverstated(unrecent(t, i, today), f, i));
    if (f === "forwardable") t = bFirstPerson(t, i);
    if (f !== "forwardable" && f !== "forwardableToD") t = noSignOff ? dropSignOff(t, i.aName) : signOffName(t, i.aName);
    const to = f === "toB" ? i.b?.name : f === "toD" ? i.d.name : undefined;
    const word = warm && f === "toB" ? "Hey" : greeting;
    if (to && t && !greetsByName(t, to)) {
      const rest = t.replace(/^\s*(hi|hey|hello|dear)\b[ \t]*[,!.]?[ \t]*\n*/i, "");
      t = `${word} ${firstName(to)},\n\n${rest}`;
    } else if (to && t && !/^\s*(hi|hey|hello|dear)\b/i.test(t)) t = `${word} ${t.trimStart()}`;   // "Ricky," → "Hey Ricky,"
    return t;
  };
  const point = (f: LintField, raw: string): string | null => {
    const p = balanceParens(unrecent(raw, i, today));
    if (invented(p, f) || overstatedLinks(p, f, i).length) return null;
    // Round six: a reaction is no topic; a point that puts a stale D at their old org, states closeness or gives B another employer goes.
    if (REACTION_HOOK.test(p) || stalePresent(p, f, i).length || statedCloseness(p).length) return null;
    const sets = badPronouns(p, src.all).map(x => x.set);
    const t = fixPronouns(p, sets, people);
    return t && !badPronouns(t, src.all).length ? addYears(t, i, today) : null;
  };
  const out: Messages = { ...m, toD: body("toD", m.toD) || m.toD };
  if (m.toB) out.toB = body("toB", m.toB) || m.toB;
  if (m.forwardable) out.forwardable = body("forwardable", m.forwardable) || m.forwardable;
  if (m.forwardableToD) out.forwardableToD = body("forwardableToD", m.forwardableToD) || m.forwardableToD;
  if (m.subjectLine) {
    // Round six: the subject line is linted for pronouns like every field, so it is repaired like one.
    const sets = badPronouns(m.subjectLine, src.all).map(x => x.set);
    const s = fixPronouns(capExclaim(m.subjectLine), sets, people);
    if (s && !badPronouns(s, src.all).length) out.subjectLine = s;
    else delete out.subjectLine;
  }
  out.talkingPoints = {
    withB: m.talkingPoints.withB.flatMap(p => point("withB", p) ?? []),
    withD: leadFirst(m.talkingPoints.withD.flatMap(p => { const t = point("withD", p.point); return t ? [{ ...p, point: t }] : []; }), i, today),
  };
  return out;
}

// ---- Round six: a stale D in the past tense, B's real employer, closeness never stated, nobody
// speaking as D's company, no "liked a post" as a topic or an opener.

// "Liking LipDub AI's lip-sync launch post in July 2023" was a talking point: a reaction is not a topic.
export const REACTION_HOOK = /^\s*(?:liking|liked|reacted to|reacting to|commented on|commenting on|left a comment on)\b/i;
const REACTION_LEAD = /\byou (?:liked|reacted to|commented on|left a comment on)\b/i;

/** Whether a stale D's workplace may not be told in the present: every kind but "stopped_segment" (they may still be there). */
export const stalePast = (i: Pick<MessagesInput, "d">) => !!i.d.stale && i.d.stale.kind !== "stopped_segment";

const PAST = /\b(?:was|were|used to|until|formerly|former|previously|left|held|had been|past|no longer)\b/i;
const PRESENT_AT = String.raw`(?:work|works|working|is|are|['’]s|['’]re|both|also|still|currently|now|lead|leads|run|runs|manage|manages|head|heads|handle|handles)`;
const dAlts = (name: string) => nameAlt(name);

/** Sentences that put D at `org` in the present; `you` when "you" means D. */
function presentAt(text: string, dName: string, org: string, you: boolean): string[] {
  const O = escapeRe(org), D = dAlts(dName);
  const present = new RegExp(String.raw`\b(?:${you ? `${D}|you` : D})\b[^.;!?]{0,40}?\b${PRESENT_AT}\b[^.;!?]{0,40}?\b(?:at|with|for)\s+(?:the\s+)?${O}\b`, "i");
  const withD = new RegExp(String.raw`\b${O}\b[^.;!?]{0,15}?\bwith\s+(?:${D})\b`, "i");
  return sentences(text).filter(x => !PAST.test(x) && (withD.test(x) || present.test(x))).map(x => x.trim());
}

/** Sentences that put a stale D at their old org in the present ("You're at Province Apothecary with Dina"). */
export function stalePresent(text: string, f: LintField, i: MessagesInput): string[] {
  const org = i.d.org?.trim();
  if (!stalePast(i) || !org) return [];
  // "you" is D in the opener and the forward; in the ask to B it is B.
  return presentAt(text, i.d.name, org, f === "toD" || f === "forwardable");
}

/**
 * Why text for a path to a stale D (round six: "Dina Lipton … also works at Province Apothecary, so
 * both work at the same company"): the present-tense claim, or null. For the eval and the docs; step 6
 * gets the rule through the prompt.
 */
export function whyStale(text: string, p: { nodes: { name: string; org: string | null }[]; stale?: { kind: string } }): string | null {
  const d = p.nodes.at(-1);
  if (!p.stale || p.stale.kind === "stopped_segment" || !d) return null;
  const hit = (d.org ? presentAt(text, d.name, d.org, false) : [])[0]
    ?? sentences(text).find(x => !PAST.test(x) && /\bboth (?:work|are)\b/i.test(x));
  return hit?.trim() ?? null;
}

/** "at Province Apothecary with Dina" becomes "at Province Apothecary, where Dina used to work"; any other present claim is dropped. */
function pastStale(text: string, f: LintField, i: MessagesInput): string {
  const bad = new Set(stalePresent(text, f, i));
  if (!bad.size) return text;
  const O = escapeRe(i.d.org!.trim()), D = dAlts(i.d.name);
  const withD = new RegExp(String.raw`(\b${O}\b[^.;!?]{0,15}?)\s+with\s+(${D})\b`, "i");
  const out = text.split("\n").map(l => splitSentences(l).map(x => {
    if (!bad.has(x.trim())) return x;
    const fixed = x.replace(withD, "$1, where $2 used to work").replace(/,\s*,/g, ",");
    return stalePresent(fixed, f, i).length ? "" : fixed;
  }).filter(x => x.trim()).join(" ")).join("\n");
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

const ORG_RUN = String.raw`((?:the\s+)?\p{Lu}[\p{L}\d&'’.-]*(?:\s+(?:\p{Lu}[\p{L}\d&'’.-]*|of|and|&))*)`;
// B is "you" in the ask to B and "I" in B's own forward.
const B_AT: Partial<Record<LintField, RegExp>> = {
  toB: new RegExp(String.raw`\b(?:you(?:['’]re| are)(?: both)?|you both(?: work)?|you work|you two are|you(?:['’]re| are) now)\s+(?:at|for)\s+${ORG_RUN}`, "gu"),
  forwardable: new RegExp(String.raw`\b(?:i(?:['’]m| am)|i work|we(?:['’]re| are)(?: both)?|we both(?: work)?)\s+(?:at|for)\s+${ORG_RUN}`, "giu"),
};

/** Whether an org is where B works by B's own profile (people[B].org or headline). */
export function bWorksAt(i: Pick<MessagesInput, "b">, org: string): boolean {
  const k = offerKey(org.replace(/^the\s+/i, ""));
  if (!k || !i.b) return false;
  return ` ${offerKey(`${i.b.org ?? ""} ${i.b.headline ?? ""}`)} `.includes(` ${k} `);
}

/** Sentences that give B an employer B's own profile doesn't ("You're at Province Apothecary" to a Barclay Media founder). */
export function bOrgClaims(text: string, f: LintField, i: MessagesInput): string[] {
  const re = B_AT[f];
  if (!re || !i.b || i.kind === "known") return [];
  return sentences(text).filter(x => [...x.matchAll(re)].some(m => !bWorksAt(i, m[1]))).map(x => x.trim());
}

/** "Since you're at X, would you…" loses its clause; any other sentence with the claim is dropped. */
function dropBOrg(text: string, f: LintField, i: MessagesInput): string {
  const bad = new Set(bOrgClaims(text, f, i));
  if (!bad.size) return text;
  const lead = /^((?:hi|hey|hello|dear)\s+[^,\n]{1,40},\s*)?(?:since|as|because)\s+[^,]{3,90},\s*(.+)$/i;
  return text.split("\n").map(l => splitSentences(l).map(x => {
    if (!bad.has(x.trim())) return x;
    const m = x.trim().match(lead);
    if (m && !bOrgClaims(m[2], f, i).length) return `${m[1] ?? ""}${m[1] ? m[2] : m[2][0].toUpperCase() + m[2].slice(1)}`;
    return keepGreeting(x);
  }).filter(x => x.trim()).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n\n /g, "\n\n").trim();
}

// "Hi Arina, I know you well, so I'll keep this short." (round six): the tap's closeness is for the tone.
const CLOSENESS = /\b(?:i know you (?:well|really well|pretty well|so well|a bit|a little|slightly)|(?:since |as |because )?we(?:['’]re| are) (?:close|good friends)|(?:since|because|as) i know you(?: well)?|given (?:how well )?we know each other)\b/i;

/** Sentences that state how well A knows B. */
export function statedCloseness(text: string): string[] {
  return sentences(text).filter(x => CLOSENESS.test(x)).map(x => x.trim());
}

/** A sentence that goes, minus a greeting that opens it ("Hi Arina, I know you well…" keeps "Hi Arina,"). */
function keepGreeting(x: string): string {
  const g = x.match(/^\s*((?:hi|hey|hello|dear)\s+[^,\n]{1,40},)/i);
  return g ? `${g[1]}\n\n` : "";
}

function dropCloseness(text: string): string {
  if (!statedCloseness(text).length) return text;
  return text.split("\n").map(l => splitSentences(l).map(x => (CLOSENESS.test(x) ? keepGreeting(x) : x))
    .filter(x => x.trim()).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").replace(/\n\n /g, "\n\n").trim();
}

// "an indie skincare brand like ours" in a note about Erin (round six): A, or B in the forward,
// speaking as D's brand. A may say "ours" only when A is at D's org; the forward is about A, never in the brand's voice.
const OURS = /\b(?:like ours|our brand)\b/gi;

/** Sentences of toB, toD or the forward that speak as D's company. */
export function brandVoice(text: string, f: LintField, i: MessagesInput): string[] {
  if (f !== "toB" && f !== "toD" && f !== "forwardable") return [];
  const aAtD = !!i.d.org && norm(`${i.aOwn ?? ""} ${i.aboutA}`).includes(norm(i.d.org));
  if (f !== "forwardable" && aAtD) return [];
  return sentences(text).filter(x => new RegExp(OURS.source, "i").test(x)).map(x => x.trim());
}

/** "like ours" becomes "like Province Apothecary", "our brand" the org's name; with no org, the sentence goes. */
function nameBrand(text: string, f: LintField, i: MessagesInput): string {
  if (!brandVoice(text, f, i).length) return text;
  const org = i.d.org?.trim();
  if (org) return text.replace(OURS, m => (/^like/i.test(m) ? `like ${org}` : org));
  return dropSentences(text, x => new RegExp(OURS.source, "i").test(x));
}

/** The round-six pass on one message body. */
function roundSix(text: string, f: LintField, i: MessagesInput): string {
  let t = dropCloseness(text);
  t = dropBOrg(t, f, i);
  t = pastStale(t, f, i);
  t = nameBrand(t, f, i);
  if (f === "toD") t = dropSentences(t, x => REACTION_LEAD.test(x));
  return t;
}

// ---- Round five: one ask, no upgraded links, dated recency, real openers, signed, balanced.

// "Could I send a pitch, and would you share your creator brief in return?" (2 of 9 live): the
// second clause is a second ask. A question joined by "and would you", or "in return", or two
// questions near the end, or two interrogative clauses in the ask sentence.
// "…, and would that be useful to look at?" (round five, live after the fix) is the same tail.
const SECOND_ASK = /,?\s+(?:and|or|but)\s+(?:would|could|can|will|may|might)\s+(?:you|i|we|that|it|this)\b|,?\s*\bin return\b/i;
const INTERROGATIVE = /\b(?:would|could|can|will|may|might|do|does|should|shall)\s+(?:you|i|we)\b/gi;

/** The opener's ask sentence when it asks two things, or null. */
export function doubleAsk(text: string): string | null {
  const s = sentences(sentenceCore(text));
  const last3 = s.slice(-3);
  if ((last3.join(" ").match(/\?/g) ?? []).length >= 2) return last3.filter(x => x.includes("?")).join(" ").trim();
  const ask = [...s].reverse().find(x => x.includes("?"));
  if (!ask) return null;
  return SECOND_ASK.test(ask) || (ask.match(INTERROGATIVE) ?? []).length >= 2 ? ask.trim() : null;
}

// "Could I send a two-line pitch this week to ask for a 20-minute chat?" (round seven): the ask is
// permission to ask. The real ask goes in the question ("Would you have 20 minutes for …?").
const ASK_TO_ASK = /\b(?:to ask (?:you )?(?:for|about|if|whether)|(?:could|can|may|might) i (?:ask (?:you )?(?:if|whether)|(?:send|share) (?:you )?(?:a|an|my)\b[^?]{0,40}?\bpitch)|(?:would|will|is) (?:it|that) be (?:ok|okay|alright|all right|fine) (?:if i|to) (?:ask|send|pitch)|is it (?:ok|okay|alright|fine) (?:if i|to) (?:ask|send|pitch)|(?:do|would) you mind if i (?:ask|asked|send|sent|pitch)|(?:could|can|may) i pitch you)\b/i;

/** The opener's ask sentence when it asks permission to ask, or null. */
export function askToAsk(text: string): string | null {
  const ask = [...sentences(sentenceCore(text))].reverse().find(x => x.includes("?"));
  return ask && ASK_TO_ASK.test(norm(ask)) ? ask.trim() : null;
}

/** The ask-to-ask rewritten as the real ask, where it names one ("… to ask for a 20-minute chat?" → "Would you be open to a 20-minute chat?"). */
export function realAsk(text: string): string {
  const ask = askToAsk(text);
  if (!ask) return text;
  const want = ask.match(/\bto ask (?:you )?(?:for|about) (.+?)\s*\?\s*$/i);
  const ifYou = ask.match(/\bask (?:you )?(?:if|whether) you(?:'d| would)? (.+?)\s*\?\s*$/i);
  const fixed = want ? `Would you be open to ${want[1]}?` : ifYou ? `Would you ${ifYou[1]}?` : null;
  return fixed ? text.replace(ask, fixed) : text;
}

/** Keeps the first ask: cuts the ask sentence at its second clause, drops an earlier question near the end. */
export function oneAsk(text: string): string {
  if (!doubleAsk(text)) return text;
  const lines = text.split("\n").map(l => splitSentences(l));
  const flat = lines.flatMap((ss, li) => ss.map((x, si) => ({ li, si, x })));
  const qs = flat.filter(q => q.x.includes("?"));
  const ask = qs.at(-1);
  if (!ask) return text;
  const cut = ask.x.match(SECOND_ASK);
  if (cut) {
    lines[ask.li][ask.si] = `${ask.x.slice(0, cut.index).replace(/[\s,;:—–-]+$/, "")}?`;
  } else {
    // Two questions near the end: the last one is the ask, the earlier one goes.
    const near = flat.filter(q => /[.!?]$/.test(q.x.trim()) || words(q.x) > 3).slice(-3);
    for (const q of qs.slice(0, -1)) if (near.some(n => n.li === q.li && n.si === q.si)) lines[q.li][q.si] = "";
  }
  return lines.map(ss => ss.filter(x => x.trim()).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// "Alec and Sam's existing working relationship" from a tap; "including the OLIPOP collaboration"
// when D was only tagged in someone else's post (round five). These words describe a link only
// when an edge, or a hook that is D's own, or A's voice note says so.
const UPGRADE = /\b(collaborat\w*|collabs?|partner(?:ship|ships|ed)|worked (?:together|with)|work(?:ing)? together|working relationship|teamed up|co-?created)\b/i;
// The ask itself ("a paid collaboration", "would you be open to a partnership?") is not a claim.
const WANT = /\?|\b(would|could|can|might|may|possible|potential|future|hope|hoping|love to|like to|want|wants|wanting|looking (?:for|to)|seeking|interested in|open to|pitch|paid|first|next)\b/i;
export const COLLAB_RELATIONS = new Set(["collaborated", "worked_with", "cofounded", "coauthored", "same_team"]);
// A hook where D was only tagged or mentioned is about someone else's work.
export const MENTION_HOOK = /^\s*(?:was |got |been )?(?:tagged|mentioned|named|cited|quoted|referenced|shouted out) (?:in|by|on)\b/i;
const WORK_NOTE = /\b(work\w*|colleagues?|co-?workers?|team\w*|projects?|collab\w*|partner\w*|built|lab|co-?founded|startup|company|job|intern\w*|class|course|band|clients?)\b/i;

/** The stored relation of each edge, as the words the messages may use ("hosted", "was a guest of"). */
export function linkVerbs(i: MessagesInput): string {
  const v = [...new Set([...i.edges, ...(i.cEdges ?? [])].map(e => e.says ?? e.relation.replace(/_/g, " ")))];
  return v.length ? v.join("; ") : i.org ? `both work at ${i.org.name}` : "no public link";
}

/** Sentences of a field that call a link a collaboration (or working relationship…) the inputs don't support. */
export function overstatedLinks(text: string, f: LintField, i: MessagesInput): string[] {
  const has = (x: string, ...names: (string | undefined)[]) => {
    const want = nameToks(...names.map(n => n?.replace(/["“”]/g, " ")));
    return tok(norm(x)).some(t => want.has(t.replace(/'s$/, "")));
  };
  const collabEdge = [...i.edges, ...(i.cEdges ?? [])].some(e => COLLAB_RELATIONS.has(e.relation));
  const ownHook = i.hooks.some(h => !MENTION_HOOK.test(h.hook) && UPGRADE.test(h.hook));
  const noteSays = WORK_NOTE.test(i.sharedContext ?? "");
  const you = f === "toD" || f === "forwardable";          // "you" is D there; in toB it is B
  return sentences(text).filter(x => {
    // The clause that makes the claim, not the sentence: "…, including the OLIPOP collaboration, I thought
    // Kay might fit" claims a collaboration whatever the rest of the sentence wants.
    if (!x.split(/,\s|;\s|\s[—–]\s/).some(c => UPGRADE.test(c) && !WANT.test(c))) return false;
    const d = has(x, i.d.name) || (you && /\byou(r|rs)?\b/i.test(x));
    const b = !!i.b && (has(x, i.b.name) || (f === "toB" && /\byou(r|rs)?\b/i.test(x)));
    const a = has(x, i.aName) || /\b(we|our|us|we've|we're|i|me|my)\b/i.test(x);
    if (b && d) return !collabEdge;                         // B–D: only the stored relation
    if (d) return !(collabEdge || ownHook || (i.kind === "known" && noteSays));
    if (a && b) return !noteSays;                           // A–B: only A's own note
    return false;
  }).map(x => x.trim());
}

/** Drops the comma clause that makes the claim ("…, including the OLIPOP collaboration,"); else leaves it to the lint. */
function dropOverstated(text: string, f: LintField, i: MessagesInput): string {
  const bad = new Set(overstatedLinks(text, f, i));
  if (!bad.size) return text;
  return text.split("\n").map(l => splitSentences(l).map(x => {
    if (!bad.has(x.trim())) return x;
    const parts = x.split(/(?=,\s)/);
    const kept = parts.filter((p, k) => k === 0 || !UPGRADE.test(p));
    if (kept.length === parts.length || UPGRADE.test(kept.join(""))) return x;
    const out = kept.join("").replace(/[\s,]+$/, "");
    return /[.!?]$/.test(out) ? out : `${out}${x.trim().match(/[.!?]$/)?.[0] ?? "."}`;
  }).join(" ")).join("\n");
}

// "your campaign was recently picked apart" for a post 10 months back (round five).
export const RECENT_DAYS = 90;
const RECENT_ALT = String.raw`recently|lately|last week|this week|this month|the other day|just (?=posted|launched|released|published|shared|announced|wrote|dropped|hosted|opened|started|joined|hired|finished|put out|went live)`;
const RECENT = new RegExp(`\\b(?:${RECENT_ALT})`, "i");
const daysBetween = (from: string, to: string) => (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 864e5;

/** Sentences that call a hook more than 90 days old recent ("recently", "just posted", "last week"). */
export function staleRecent(text: string, i: MessagesInput, today: string): string[] {
  const people = nameToks(i.aName, i.b?.name, i.d.name);
  const dated = i.hooks.map(h => ({ h, date: hookWhen(h, today).date })).filter(x => x.date && /^\d{4}-\d\d/.test(x.date));
  const aged = (x: { date: string | null }) => daysBetween(x.date!.length === 7 ? `${x.date}-01` : x.date!, today);
  const old = dated.filter(x => aged(x) > RECENT_DAYS).map(x => anchors(x.h.hook, people));
  const fresh = dated.filter(x => aged(x) <= RECENT_DAYS && aged(x) >= 0).map(x => anchors(x.h.hook, people));
  const about = (x: string, a: Set<string>) => a.size > 0 && tok(norm(x)).filter(t => a.has(t)).length >= Math.min(2, a.size);
  return sentences(text).filter(x => RECENT.test(x) && old.some(a => about(x, a)) && !fresh.some(a => about(x, a))).map(x => x.trim());
}

function unrecent(text: string, i: MessagesInput, today: string): string {
  let out = text;
  for (const x of staleRecent(text, i, today)) {
    const fixed = x.replace(new RegExp(`\\s*\\b(?:${RECENT_ALT})\\s*`, "i"), " ").replace(/\s+([,.!?])/g, "$1").replace(/\s{2,}/g, " ").trim();
    out = out.replace(x, fixed);
  }
  return out;
}

// A job ad is not an opener for a pitch (round five: Maggie's design hiring post, twice), unless the goal is a job.
export const HIRING = /\b(hiring|job (?:post(?:ing)?|opening|ad|listing)s?|open (?:roles?|positions?)|(?:we'?re|we are|is|are) looking for an?|now accepting applications|apply (?:now|here|today)|applications? (?:open|close))\b/i;
export const JOB_GOAL = /\b(job|jobs|role|hire|hired|hiring|position|intern(ship)?|apply|employ\w*|career|referral)\b/i;
export const isHiringHook = (h: Pick<Hook, "hook">, intent: string) => HIRING.test(h.hook) && !JOB_GOAL.test(intent);

// Sign-offs with no name ("…no worries. Thanks," round five: b2 twice).
const SIGN_WORDS = "thanks|thank you|many thanks|thanks so much|thanks again|best|best wishes|all the best|cheers|warmly|warm regards|kind regards|regards|talk soon|take care|gratefully|appreciate it";
const SIGN_OFF = new RegExp(`^(?:${SIGN_WORDS})[,.!]*$`, "i");
const INLINE_SIGN_OFF = new RegExp(`(?<=[.!?])[ \\t]+((?:${SIGN_WORDS})[,.!]*)[ \\t]*$`, "i");

/** A sign-off at the end of the last sentence's line ("…no worries. Thanks,") on its own line. */
function ownLineSignOff(text: string): string {
  const lines = text.split("\n");
  let k = lines.length - 1;
  while (k >= 0 && (!lines[k].trim() || /^\s*p\.?\s?s\b/i.test(lines[k]))) k--;
  if (k < 0 || !INLINE_SIGN_OFF.test(lines[k])) return text;
  lines[k] = lines[k].replace(INLINE_SIGN_OFF, "\n\n$1");
  return lines.join("\n");
}

/** Index of a sign-off line with no name after it, or -1 (a trailing P.S. is skipped). */
function bareSignOff(raw: string): number {
  const lines = ownLineSignOff(raw).split("\n");
  let k = lines.length - 1;
  while (k >= 0 && (!lines[k].trim() || /^\s*p\.?\s?s\b/i.test(lines[k]))) k--;
  return k >= 0 && SIGN_OFF.test(lines[k].trim()) ? k : -1;
}

/** Without a sign-off in A's own writing (round seven): "Thanks,\nKenny", "Best, Kenny" or "— Kenny" at the end goes. */
export function dropSignOff(raw: string, aName: string): string {
  const lines = ownLineSignOff(raw).split("\n");
  const name = new RegExp(`^(?:[—–-]\\s*)?(?:${escapeRe(firstName(aName))}|${escapeRe(aName.trim())})[.!]?$`, "i");
  const named = new RegExp(`^(?:${SIGN_WORDS})[,.!]*\\s+(?:${escapeRe(firstName(aName))}|${escapeRe(aName.trim())})[.!]?$`, "i");
  while (lines.length && !lines.at(-1)!.trim()) lines.pop();
  const last = () => lines.at(-1)?.trim() ?? "";
  if (aName.trim() && name.test(last()) && lines.length > 1) {
    lines.pop();
    while (lines.length && !lines.at(-1)!.trim()) lines.pop();
    if (SIGN_OFF.test(last())) lines.pop();
  } else if (SIGN_OFF.test(last()) || (aName.trim() && named.test(last()))) lines.pop();
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function signOffName(raw: string, aName: string): string {
  if (bareSignOff(raw) < 0) return raw;
  const text = ownLineSignOff(raw);
  const k = bareSignOff(text);
  const lines = text.split("\n");
  lines.splice(k + 1, 0, firstName(aName));
  return lines.join("\n");
}

// The forward is in B's voice: "your podcast has featured game creators like Glen" when Glen sends it.
const bAlts = (b: string) => [...new Set([b.replace(/["“”][^"“”]*["“”]/g, " ").replace(/\s+/g, " ").trim(), firstName(b)])]
  .filter(x => x.length > 1).sort((x, y) => y.length - x.length).map(escapeRe).join("|");
const forwardCore = (text: string) => {
  const lines = text.split("\n");
  const last = lines.at(-1)?.trim() ?? "";
  // A closing "— Glen" or "Best, Glen" is B signing, not B in the third person.
  return lines.length > 1 && words(last) <= 3 && !/[.!?]$/.test(last) ? lines.slice(0, -1).join("\n") : text;
};

/** Sentences of the forward (B's voice) that name B. */
export function bThirdPerson(text: string, i: MessagesInput): string[] {
  if (!i.b) return [];
  const re = new RegExp(`\\b(?:${bAlts(i.b.name)})\\b`, "u");
  return sentences(forwardCore(text)).filter(x => re.test(x)).map(x => x.trim());
}

/** B named in B's own forward becomes "me" / "my" / "I"; a sentence that can't be turned is dropped. */
export function bFirstPerson(text: string, i: MessagesInput): string {
  if (!i.b || !bThirdPerson(text, i).length) return text;
  const n = `(?:${bAlts(i.b.name)})`;
  const tail = forwardCore(text) === text ? "" : text.slice(forwardCore(text).length);
  let t = forwardCore(text)
    .replace(new RegExp(`\\b(like|with|to|for|from|by|about|than|including|thanks to)\\s+${n}(?!['’]s)\\b`, "giu"), "$1 me")
    .replace(new RegExp(`\\b${n}['’]s\\b`, "gu"), "my")
    .replace(new RegExp(`\\b${n}\\s+and\\s+I\\b`, "gu"), "I");
  const still = new Set(bThirdPerson(t, i));
  if (still.size) t = dropSentences(t, s => still.has(s.trim()));
  return `${t}${tail}`;
}

/** Sentences with an unclosed "(" or a stray ")". */
export function unbalanced(text: string): string[] {
  return sentences(text).filter(x => (x.match(/\(/g) ?? []).length !== (x.match(/\)/g) ?? []).length).map(x => x.trim());
}

/** Drops the fragment after an unclosed "(" (to the sentence end) and any stray ")". */
export function balanceParens(text: string): string {
  return text.split("\n").map(l => splitSentences(l).map(x => {
    let depth = 0, open = -1, out = "";
    for (const c of x) {
      if (c === "(") { if (depth === 0) open = out.length; depth++; out += c; }
      else if (c === ")") { if (depth > 0) { depth--; out += c; } }
      else out += c;
    }
    if (depth === 0) return out;
    const end = x.trim().match(/[.!?]$/)?.[0] ?? "";
    return `${out.slice(0, open).replace(/[\s,;:—–-]+$/, "")}${end}`;
  }).join(" ")).join("\n");
}

/** Why text: no internal vocabulary. Used by step 6, which falls back to its template on a hit. */
export function jargonIn(text: string): string | null {
  return norm(text).match(JARGON)?.[0] ?? text.match(LETTER_REF)?.[0] ?? null;
}

// ---- Why text: each link stated the right way round (round three: "Ale … was a guest of Glen
// Schofield" when Ale hosted Glen).

// The ways a sentence says "{subject} {relation} {object}", per relation; guest_of is hosted reversed.
const SAYS: Record<string, string[]> = {
  hosted: ["hosted", "interviewed", "featured", "welcomed"],
  guest_of: ["was (?:a |the )?guest (?:of|on)", "(?:was|appeared|went) on"],
  mentored: ["mentored", "mentors", "supervised", "supervises"],
  invested_in: ["invested in", "backed"],
  sponsored: ["sponsored", "sponsors"],
};
const INVERSE: Record<string, string> = { hosted: "guest_of", guest_of: "hosted" };

const nameAlt = (name: string) => {
  const parts = name.replace(/["“”]/g, "").split(/\s+/).filter(p => p.length > 1);
  return [...new Set([name, parts.join(" "), parts[0], parts.at(-1)!])].filter(Boolean).map(escapeRe).join("|");
};

/** The first clause of a why that states one of `links` backwards, or null. */
export function whyInverted(text: string, links: { from: string; relation: string; to: string }[]): string | null {
  for (const l of links) {
    const F = nameAlt(l.from), T = nameAlt(l.to);
    // Backwards: the object as the subject of the same relation, or the subject of the inverse one.
    const wrong: [string, string, string[]][] = [[T, F, SAYS[l.relation] ?? []]];
    if (INVERSE[l.relation]) wrong.push([F, T, SAYS[INVERSE[l.relation]]]);
    for (const [subj, obj, verbs] of wrong) {
      if (!verbs.length) continue;
      const re = new RegExp(`\\b(?:${subj})\\b[^.;]{0,80}?\\b(?:${verbs.join("|")})\\b[^.;]{0,25}?\\b(?:${obj})\\b`, "i");
      const m = text.match(re);
      if (m) return m[0];
    }
  }
  return null;
}

/**
 * Why text: a gendered pronoun that no quote, role or shared context uses (round four: "both she
 * and Aleksandrina Goeva work at…"). The problem in words for step 6's regeneration, or null.
 */
export function whyPronoun(text: string, p: { nodes: { role: string | null }[]; edges: { quote: string }[]; orgEvidence: string | null; sharedContext: string | null }): string | null {
  const src = [...p.edges.map(e => e.quote), ...p.nodes.map(n => n.role ?? ""), p.orgEvidence ?? "", p.sharedContext ?? ""].join("\n");
  const bad = badPronouns(text, src)[0];
  return bad ? `"${bad.hit}": nothing given uses ${bad.set} for anyone; repeat the name instead` : null;
}

/** One line per issue, for the regeneration prompt and the debug event. */
export function lintLines(r: LintResult): string[] {
  return r.issues.map(x => `${x.field}: ${x.rule} (${x.detail})`);
}

// ---- D50: a chain A → B → C → D. B has no public link to D, so no message may say B knows D.

const KNOW_VERB = String.raw`(?:know|knew|met|worked with|work with|work closely with|collaborated with|are friends with|are close with)`;

/**
 * Sentences that claim or ask for a B–D link on a chain: in the ask to B, "you know Leonice", "your
 * colleague Leonice", "you and Leonice", "introduce me to Leonice"; in B's note, "I know Leonice";
 * in C's note and the opener, "{B} knows you". Empty for any other kind of path.
 */
export function bKnowsD(text: string, f: LintField, i: MessagesInput): string[] {
  if (i.kind !== "chain" || !i.b || !text) return [];
  const D = dAlts(i.d.name), B = bAlts(i.b.name);
  const res: RegExp[] = f === "toB" ? [
    new RegExp(String.raw`\byou(?:['’]ve| have)?\s+${KNOW_VERB}\s+(?:${D})\b`, "iu"),
    new RegExp(String.raw`\byour (?:friend|colleague|contact|teammate|co-?worker|connection)\s+(?:${D})\b`, "iu"),
    new RegExp(String.raw`\byou and (?:${D})\b|\b(?:${D}) and you\b`, "iu"),
    new RegExp(String.raw`\b(?:introduce|intro|connect) me (?:directly )?(?:to|with) (?:${D})\b`, "iu"),
  ] : f === "forwardable" ? [
    new RegExp(String.raw`\bI(?:['’]ve| have)?\s+${KNOW_VERB}\s+(?:${D})\b`, "u"),
    new RegExp(String.raw`\bmy (?:friend|colleague|contact|teammate|co-?worker|connection)\s+(?:${D})\b`, "iu"),
  ] : f === "forwardableToD" || f === "toD" || f === "subjectLine" ? [
    new RegExp(String.raw`\b(?:${B})\s+(?:knows|met|worked with|works with|is friends with|suggested|recommended)\s+you\b`, "iu"),
    new RegExp(String.raw`\byou and (?:${B})\b|\b(?:${B}) and you\b|\byour (?:friend|colleague|contact) (?:${B})\b`, "iu"),
  ] : [];
  return sentences(text).filter(x => res.some(re => re.test(x))).map(x => x.trim());
}
