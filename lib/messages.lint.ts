// The message rubric, enforced offline (dev/docs/05-pipeline.md § Step 7 → Rubric and linter, D38).
// Pure: no network or I/O. A failing message is regenerated once by writeMessages(); the run is
// never blocked on a lint result.
import type { MessagesInput } from "./prompts/messages";
import type { Hook, Messages } from "./types";
import { norm, tok } from "./verify";

export type LintField = "toB" | "forwardable" | "toD" | "subjectLine" | "withB" | "withD";
export type LintRule = "length" | "banned" | "flattery" | "shared_ref" | "a_name" | "d_work"
  | "hook_first" | "generic_point" | "untied_point" | "instruction_point" | "unknown_url"
  | "endorsement" | "placeholder" | "double_hedge" | "jargon" | "past_as_future";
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

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";

/** The first explicit date in a text ("November 25, 2026", "25 Nov 2026", "2026-11-25"), as YYYY-MM-DD. */
export function dateIn(text: string): string | null {
  const t = text.toLowerCase();
  const iso = t.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const pad = (n: number) => String(n).padStart(2, "0");
  const mon = (m: string) => MONTHS.findIndex(x => x.startsWith(m.slice(0, 3))) + 1;
  const mdy = t.match(new RegExp(`\\b${MON} (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)\\b`));
  if (mdy) return `${mdy[3]}-${pad(mon(mdy[1]))}-${pad(+mdy[2])}`;
  const dmy = t.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? ${MON},? (20\\d\\d)\\b`));
  if (dmy) return `${dmy[3]}-${pad(mon(dmy[2]))}-${pad(+dmy[1])}`;
  return null;
}

export type HookWhen = { date: string | null; when: "past" | "upcoming" | "unknown" };

/** When a hook happened, relative to today (YYYY-MM-DD): a date in its text wins over its page date. */
export function hookWhen(h: Pick<Hook, "hook" | "date">, today: string): HookWhen {
  const fromText = dateIn(h.hook);
  const date = fromText ?? (/^\d{4}-\d\d-\d\d/.test(h.date) ? h.date.slice(0, 10) : null);
  if (!date) return { date: null, when: "unknown" };
  return { date, when: date < today ? "past" : date > today ? "upcoming" : "unknown" };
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
    if (n > WORD_LIMITS[f]) add(f, "length", `${n} words, limit ${WORD_LIMITS[f]}`);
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
    if (hookWhen(h, today).when !== "past") continue;
    const a = anchors(h.hook, nameToks(i.aName, i.b?.name, i.d.name));
    for (const [f, text] of bodies) {
      const bad = sentences(text).find(x => FUTURE.test(norm(x)) && tok(norm(x)).filter(t => a.has(t)).length >= Math.min(2, a.size));
      if (bad) add(f, "past_as_future", bad.trim());
    }
  }

  // Ask to B opens with the shared thing: what the B–D evidence is about (the org on a company path).
  if (i.kind !== "known" && m.toB) {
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
  const hookWords = anchors(i.hooks.map(h => h.hook).join(" "), people);
  if (hookWords.size && !hits(opening(m.toD, 25), hookWords)) add("toD", "hook_first", "doesn't lead with D's recent thing");

  // Things to talk about: concrete and tied to a source.
  const sources = anchors([
    ...i.edges.map(e => e.quote), ...i.hooks.map(h => h.hook), i.org?.quote ?? "", i.org?.name ?? "",
    i.sharedContext ?? "", i.aboutA, i.intent, i.d.headline ?? "", i.b?.headline ?? "",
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

/** One line per issue, for the regeneration prompt and the debug event. */
export function lintLines(r: LintResult): string[] {
  return r.issues.map(x => `${x.field}: ${x.rule} (${x.detail})`);
}
