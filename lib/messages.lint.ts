// The message rubric, enforced offline (dev/docs/05-pipeline.md § Step 7 → Rubric and linter, D38).
// Pure: no network or I/O. A failing message is regenerated once by writeMessages(); the run is
// never blocked on a lint result.
import { hookAge } from "./hooks";
import type { MessagesInput } from "./prompts/messages";
import type { Hook, Messages } from "./types";
import { escapeRe, norm, tok } from "./verify";

export type LintField = "toB" | "forwardable" | "toD" | "subjectLine" | "withB" | "withD";
export type LintRule = "length" | "banned" | "flattery" | "shared_ref" | "a_name" | "d_work"
  | "hook_first" | "generic_point" | "untied_point" | "instruction_point" | "unknown_url"
  | "endorsement" | "placeholder" | "double_hedge" | "jargon" | "past_as_future"
  | "offer_unknown" | "offer_count" | "offer_price" | "offer_to_b"
  | "pronoun" | "invented_fact" | "big_org_lead";
export type LintIssue = { field: LintField; rule: LintRule; detail: string };
export type LintResult = { ok: boolean; issues: LintIssue[] };

export const WORD_LIMITS = { toB: 90, forwardable: 70, toD: 60 } as const;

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
  { label: "I'll be direct", re: /\bi'?ll be (direct|brief|honest)\b/ },
  { label: "crossed paths", re: /\bcrossed paths\b/ },
  { label: "that's partly why I'm writing", re: /\b(partly|part of) why i'?m (writing|asking)\b/ },
  { label: "thank you for considering", re: /\bthank(s| you) for (considering|your consideration)\b/ },
  { label: "what days work for you", re: /\bwhat (days?|times?) works? (for|best for) you\b/ },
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

const sentences = (s?: string) => (s ? s.split(/(?<=[.!?])\s+|\n+/).filter(x => x.trim()) : []);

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
  return [...i.edges.map(e => e.url), ...i.hooks.map(h => h.url), ...(i.org ? [i.org.url] : [])];
}

/** Checks one path's messages against the rubric and the inputs they were written from. */
export function lintMessages(m: Messages, i: MessagesInput): LintResult {
  const issues: LintIssue[] = [];
  const add = (field: LintField, rule: LintRule, detail: string) => issues.push({ field, rule, detail });
  const people = nameToks(i.aName, i.b?.name, i.d.name);
  const bodies: [LintField, string | undefined][] = [["toB", m.toB], ["forwardable", m.forwardable], ["toD", m.toD], ["subjectLine", m.subjectLine]];
  const points: [LintField, string][] = [
    ...m.talkingPoints.withB.map(p => ["withB", p] as [LintField, string]),
    ...m.talkingPoints.withD.map(p => ["withD", p.point] as [LintField, string]),
  ];

  for (const f of ["toB", "forwardable", "toD"] as const) {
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
  const evidence = [...i.edges.map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? ""].join("\n");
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

  // Facts about people: gendered pronouns only where the inputs use them, no invented audience details.
  const aInputs = [i.aboutA, i.audience ?? "", i.sharedContext ?? "", ...(i.offers ?? []).map(o => o.title)].join("\n");
  const allInputs = [aInputs, i.intent, i.b?.headline ?? "", i.d.headline ?? "", i.d.org ?? "", ctx].join("\n");
  for (const [f, text] of [...bodies, ...points]) {
    if (!text) continue;
    // The forward is about A in the third person: only A's own inputs may give A a pronoun.
    const src = f === "forwardable" ? aInputs : allInputs;
    for (const p of PRONOUNS) {
      const hit = text.match(p.re);
      if (hit && !p.re.test(src)) add(f, "pronoun", `"${hit[0]}": the inputs never use ${p.set}; use the name or they`);
    }
    for (const x of inventedAudience(text, aInputs, allInputs)) add(f, "invented_fact", `"${x}" isn't in the inputs`);
  }

  // Ask to B opens with the shared thing: what the B–D evidence is about (the org on a company path).
  const bigOrg = i.kind === "company" && !!i.org && BIG_ORG.test(i.org.name);
  if (bigOrg && m.toB) {
    const first = sentences(m.toB.replace(/^\s*(hi|hey|hello|dear)\b[^,\n]{0,40}[,\n]/i, ""))[0] ?? "";
    if (hits(first, anchors(i.org!.name))) add("toB", "big_org_lead", `opens on ${i.org!.name}, which is too big to be the link`);
  }
  if (i.kind !== "known" && m.toB && !bigOrg) {
    const ref = i.kind === "company" && i.org
      ? anchors(i.org.name)
      : anchors(i.edges.map(e => e.quote).join(" "), new Set([...people, ...nameToks(i.d.org ?? "")]));
    if (ref.size && !hits(opening(m.toB, 45), ref)) add("toB", "shared_ref", `doesn't open with the shared thing (${[...ref].slice(0, 4).join(", ")})`);
  }

  // Forward to D: names A and ties A to D's actual work (the hooks, else the evidence and headline).
  const dWork = anchors(
    i.hooks.length ? i.hooks.map(h => h.hook).join(" ") : [...i.edges.map(e => e.quote), i.d.headline ?? ""].join(" "),
    people,
  );
  if (i.kind !== "known" && m.forwardable) {
    if (!hits(m.forwardable, nameToks(i.aName))) add("forwardable", "a_name", `doesn't name ${i.aName}`);
    if (dWork.size && !hits(m.forwardable, dWork)) add("forwardable", "d_work", "doesn't say why A fits D's work");
  }

  // The opener leads with D's own recent thing.
  const fresh = i.hooks.filter(h => hookWhen(h, today).when !== "old");
  const hookWords = anchors((fresh.length ? fresh : i.hooks).map(h => h.hook).join(" "), people);
  if (hookWords.size && !hits(opening(m.toD, 25), hookWords)) add("toD", "hook_first", "doesn't lead with D's recent thing");

  // Things to talk about: concrete and tied to a source.
  const sources = anchors([
    ...i.edges.map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? "", i.org?.name ?? "",
    i.sharedContext ?? "", i.aboutA, i.intent, i.d.headline ?? "", i.b?.headline ?? "",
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

/** One line per issue, for the regeneration prompt and the debug event. */
export function lintLines(r: LintResult): string[] {
  return r.issues.map(x => `${x.field}: ${x.rule} (${x.detail})`);
}
