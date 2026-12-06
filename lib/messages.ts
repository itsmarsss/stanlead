// Messages and things to talk about for one path (dev/docs/05-pipeline.md § Step 7, D27, #16).
// Shared by step 7 (top 3 paths) and POST /api/messages (regenerate, paths 4–5, generic style).
// After writing, every proper noun must appear in the inputs and the messages must pass the
// rubric (lib/messages.lint.ts, D38): one regeneration with "Do not mention: …" and the broken
// rules, then the better of the two drafts is kept. Unknown words come back as `flagged`. The
// kept draft then gets a deterministic pass (repairMessages, round four): invented claims and
// pronouns never ship, toB and toD greet the person by name, one "!" at most; round five adds one
// ask, no upgraded link, no stale "recently", B in the first person and a named sign-off; round six
// a stale D in the past tense, B's employer from B's own profile, no stated closeness, nobody
// speaking as D's company, no reaction as a topic; round seven the hook that fits the goal leads,
// the real ask (never permission to ask), and Your voice's greeting and sign-off from the style
// card ("Leonice," with no "Hi" when A never writes one). Any other lint
// failure is only logged (a debug event), never blocks the run.
import { isPlaceholderName } from "./handles";
import { hooksWithPlaces } from "./hooks";
import { llm } from "./llm";
import { BLOCKING, goalTerms, lintLines, lintMessages, repairMessages, sourcedPoints, WORD_LIMITS, type LintResult } from "./messages.lint";
import { messagesPrompt, VOICE_SAMPLES, type MessagesInput, type MessagesOut } from "./prompts/messages";
import { orientLinks } from "./prompts/why";
import { styleCardPrompt, type StyleCardOut } from "./prompts/styleCard";
import type { RunHandle } from "./registry";
import { finalCloseness, hopEdges } from "./score";
import { canonicalUrl } from "./search";
import type { Hook, Messages, Offer, Path, RunSnapshot, StyleCard } from "./types";
import { norm, tok } from "./verify";

export const WRITE_TEMPERATURE = 0.4;

export const msgKey = (pathId: string, style: Messages["style"]) => style === "generic" ? `${pathId}#generic` : pathId;

const COMMON_CAPS = new Set(["I", "I'm", "I'd", "I've", "I'll", "Hi", "Hey", "Hello", "Thanks", "Thank", "Best", "Cheers",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
  "LinkedIn", "Instagram", "TikTok", "YouTube", "Twitter", "X", "Zoom", "Google", "Gmail", "Stan"]);

/** Capitalised words (not starting a sentence) that never appear in the prompt's inputs. */
export function unknownProperNouns(m: Messages, inputs: string): string[] {
  const allowed = new Set(tok(norm(inputs)));
  const tp = [...m.talkingPoints.withB, ...m.talkingPoints.withD.map(p => p.point)];
  const text = [m.toB, m.forwardable, m.forwardableToD, m.toD, m.subjectLine, ...tp].filter(Boolean).join("\n");
  const out = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
    sentence.split(/\s+/).forEach((w, i) => {
      const clean = w.replace(/[^\p{L}\p{N}'@-]/gu, "").replace(/['’]s$/u, "");   // "Maya's" is Maya
      if (i === 0 || !/^\p{Lu}/u.test(clean) || COMMON_CAPS.has(clean)) return;
      if (!allowed.has(norm(clean))) out.add(clean);
    });
  }
  return [...out];
}

const aNameOf = (snap: RunSnapshot) => {
  const name = snap.people.a?.name ?? snap.profile.name;
  return isPlaceholderName(name) ? "" : name;
};

/** The prompt inputs for one path, from the run snapshot. */
export function messagesInput(
  snap: RunSnapshot, path: Path, style: Messages["style"], tone?: "casual" | "formal",
  today = new Date().toISOString().slice(0, 10),
): MessagesInput {
  const [, second] = path.nodes;
  const dId = path.nodes.at(-1)!;
  const d = snap.people[dId];
  const b = path.kind === "known" ? undefined : snap.people[second];
  const n = snap.normalized;
  const stale = snap.targets.find(t => t.person.id === dId)?.stale;
  const samples = n?.styleSamples ?? [];
  const mine = style === "mine" && samples.length > 0;
  const chain = path.kind === "chain";
  // A chain's (D50) B-side evidence is B–C; C–D goes in cEdges.
  const linkEdges = chain ? hopEdges(path, 1) : path.edges.filter(e => path.kind === "known"
    ? [e.from, e.to].includes("a") && [e.from, e.to].includes(dId)
    : [e.from, e.to].includes(second) && [e.from, e.to].includes(dId));
  const c = chain ? snap.people[path.nodes[2]] : undefined;
  const ev = path.orgEvidence;
  const org = path.kind === "company" && ev ? { name: b?.org ?? d?.org ?? "", quote: ev.quote, url: ev.url }
    : chain && path.orgLink === 1 && ev ? { name: b?.org ?? c?.org ?? "", quote: ev.quote, url: ev.url }
    : undefined;
  const says = (e: Path["edges"][number]) => ({ relation: e.relation, quote: e.evidenceQuote, url: e.evidenceUrl, says: linkSays(snap, path, e) });
  return {
    pathId: path.id,
    // No name was given or read (D48): "" rather than "You" in a message someone else reads.
    aName: aNameOf(snap),
    aboutA: n?.aboutA ?? snap.profile.about ?? "",
    // Round six: the model's ABOUT A said "She", and a forward shipped "she's looking". Only A's own words give A a pronoun.
    aOwn: [snap.profile.about ?? "", snap.goal].filter(Boolean).join("\n"),
    intent: n?.goal.intent ?? snap.goal,
    ...(n?.goal.domain ? { domain: n.goal.domain } : {}),
    // Round seven: the hooks are ranked by these for the opener (Paul's careers post over a Flow API bump).
    goalTerms: goalTerms({
      intent: n?.goal.intent ?? snap.goal, domain: n?.goal.domain, roles: snap.spec?.roles, aOwn: snap.profile.about,
      exclude: [d?.name ?? "", d?.org ?? "", b?.name ?? "", aNameOf(snap)],
    }),
    today,
    kind: path.kind,
    b: b ? { name: b.name, headline: b.headline, ...(b.org ? { org: b.org } : {}) } : undefined,
    ...(c ? {
      c: { name: c.name, headline: c.headline, ...(c.org ? { org: c.org } : {}) },
      cEdges: [...hopEdges(path, 2)].sort((x, y) => y.confidence - x.confidence).map(says),
      ...(path.orgLink === 2 && ev ? { cOrg: { name: c.org ?? d?.org ?? "", quote: ev.quote, url: ev.url } } : {}),
    } : {}),
    d: { name: d?.name ?? dId, headline: d?.headline, org: d?.org, ...(stale ? { stale: { kind: stale.kind, reason: stale.reason } } : {}) },
    sharedContext: snap.parsedNotes[second]?.sharedContext ?? null,
    closeness: snap.knows[second] ? finalCloseness(snap.knows[second], snap.parsedNotes[second]) : undefined,
    edges: [...linkEdges].sort((x, y) => y.confidence - x.confidence).map(says),
    org,
    hooks: hooksWithPlaces(snap, dId),     // shared places too (D39), so talking points can cite them
    // With no samples, "Your voice" has nothing to copy: it is the generic prompt (and so the
    // same cache entry as the Generic tab), not a voice made up from nothing.
    styleSamples: mine ? samples.slice(0, VOICE_SAMPLES) : [],
    ...(mine && n?.styleCard ? { styleCard: n.styleCard } : {}),
    style: mine ? "mine" : "generic", tone,
    ...(n?.offers?.length ? { offers: topOffers(n.offers) } : {}),
    ...(n?.audience?.trim() ? { audience: n.audience!.trim() } : {}),
  };
}

// Round five: "including the OLIPOP collaboration" for a tag. Each link goes to the prompt as the
// one sentence it may be told with, the right way round (orientLinks, as the why does).
function linkSays(snap: RunSnapshot, path: Path, e: Path["edges"][number]): string {
  const name = (id: string) => (id === "a" ? snap.people.a?.name ?? snap.profile.name : snap.people[id]?.name ?? id);
  const nodes = path.nodes.map(id => ({ name: name(id), role: snap.people[id]?.headline ?? null, org: null }));
  const [l] = orientLinks({ nodes, edges: [{ between: [name(e.from), name(e.to)], relation: e.relation, quote: e.evidenceQuote }] });
  return l?.says ?? `${name(e.from)} ${e.relation} ${name(e.to)}`;
}

export const MAX_OFFERS = 3;

/** A's offers for a prompt (D44): at most 3, title, kind and price, freebies last. */
export function topOffers(offers: Offer[]): Pick<Offer, "title" | "kind" | "price">[] {
  return [...offers].sort((x, y) => Number(x.kind === "freebie") - Number(y.kind === "freebie"))
    .slice(0, MAX_OFFERS).map(o => ({ title: o.title, kind: o.kind, ...(o.price ? { price: o.price } : {}) }));
}

/** Whether "Your voice" has anything to go on: A's links gave verified writing samples. */
export const hasVoice = (snap: RunSnapshot) => (snap.normalized?.styleSamples.length ?? 0) > 0;

export const WEAK_VOICE = { samples: 2, chars: 200 };

/**
 * How much "Your voice" has to go on (round seven: two GitHub repo blurbs, 305 characters): "weak"
 * with 2 or fewer samples or under 200 characters in all, so the UI can say "voice from 2 short
 * samples". null with no samples (Your voice is the generic style then).
 */
export function voiceStrength(snap: RunSnapshot): { strength: "weak" | "ok"; samples: number; chars: number } | null {
  const samples = snap.normalized?.styleSamples ?? [];
  if (!samples.length) return null;
  const chars = samples.reduce((n, x) => n + x.length, 0);
  const strength = samples.length <= WEAK_VOICE.samples || chars < WEAK_VOICE.chars ? "weak" : "ok";
  return { strength, samples: samples.length, chars };
}

// One style card per run; the three paths written in parallel share the call.
const cards = new WeakMap<RunSnapshot, Promise<StyleCard | null>>();

/** A's style card (fast, temperature 0), stored in snap.normalized. null with no samples or on failure. */
export function styleCardFor(snap: RunSnapshot, h?: RunHandle, signal?: AbortSignal): Promise<StyleCard | null> {
  const n = snap.normalized;
  if (!n?.styleSamples.length) return Promise.resolve(null);
  if (n.styleCard) return Promise.resolve(n.styleCard);
  const running = cards.get(snap);
  if (running) return running;
  const p = llm({
    tier: "fast", tag: "styleCard", temperature: 0, signal, schema: styleCardPrompt.schema,
    prompt: styleCardPrompt.build({ name: snap.people.a?.name ?? snap.profile.name, samples: n.styleSamples }),
  }, h).then(out => {
    if (!out) return null;
    const c = toStyleCard(out, n.styleSamples);
    if (snap.normalized) snap.normalized.styleCard = c;
    return c;
  }).finally(() => cards.delete(snap));
  cards.set(snap, p);
  return p;
}

/** Model card → StyleCard: phrases are kept only if they are in A's samples (at most 3). */
export function toStyleCard(out: StyleCardOut, samples: string[]): StyleCard {
  const str = (s?: string | null) => (s?.trim() ? s.trim() : null);
  return {
    sentenceLength: out.sentenceLength, formality: out.formality,
    greeting: str(out.greeting), signOff: str(out.signOff), emoji: out.emoji,
    punctuation: out.punctuation.trim(),
    phrases: out.phrases.map(p => p.trim()).filter(p => p && samples.some(s => norm(s).includes(norm(p)))).slice(0, 3),
  };
}

/** Model output → Messages: drops the B-side fields on known paths and any talking-point url that isn't a hook. */
export function toMessages(out: MessagesOut, kind: Path["kind"], style: Messages["style"], hooks: Hook[]): Messages {
  const hookUrls = new Set(hooks.map(h => canonicalUrl(h.url)));
  const known = kind === "known";
  const str = (s?: string | null) => (s?.trim() ? s.trim() : undefined);
  const m: Messages = {
    toD: out.toD.trim(),
    talkingPoints: {
      withB: known ? [] : (out.talkingPoints.withB ?? []).map(s => s.trim()).filter(Boolean),
      withD: (out.talkingPoints.withD ?? []).filter(p => p.point.trim()).map(p => ({
        point: p.point.trim(),
        url: p.url && hookUrls.has(canonicalUrl(p.url)) ? p.url : null,
      })),
    },
    style,
  };
  const subject = str(out.subjectLine);
  if (subject) m.subjectLine = subject;
  if (!known) {
    const toB = str(out.toB), fw = str(out.forwardable), fwD = str(out.forwardableToD);
    if (toB) m.toB = toB;
    if (fw) m.forwardable = fw;
    if (fwD && kind === "chain") m.forwardableToD = fwD;     // C's note to D (D50)
  }
  return m;
}

// A sentence ends at . ! or ? and a space, but not after "Nov." or "Dr." ("on Nov. 17").
const SENTENCE_END = /(?<!\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Dr|Mr|Mrs|Ms|Prof|St|vs|No|e\.g|i\.e))(?<=[.!?])\s+/;
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

/**
 * Cuts a message to `limit` words at sentence boundaries (round three kept two openers at 69 and
 * 61 words). The greeting and sign-off lines stay; middle sentences go first, from the end, so the
 * hook (first sentence) and the ask (last) survive; if those alone are over, it keeps the longest
 * run of whole sentences from the start that fits. Never cuts inside a sentence.
 */
export function fitWords(text: string, limit: number): string {
  if (wordCount(text) <= limit) return text;
  const lines = text.split("\n");
  const short = (l: string) => !l.trim() || (wordCount(l) <= 3 && !/[.!?]$/.test(l.trim()));
  let a = 0, z = lines.length;
  while (a < z && short(lines[a])) a++;
  while (z > a && short(lines[z - 1])) z--;
  const head = lines.slice(0, a).join("\n"), tail = lines.slice(z).join("\n");
  const sents = lines.slice(a, z).join(" ").split(SENTENCE_END).map(x => x.trim()).filter(Boolean);
  const frame = wordCount(head) + wordCount(tail);
  const join = (xs: string[]) => [head, xs.join(" "), tail].filter(x => x.trim()).join("\n").replace(/\n{3,}/g, "\n\n");
  const keep = [...sents];
  for (let k = keep.length - 2; k >= 1 && frame + wordCount(keep.join(" ")) > limit; k--) keep.splice(k, 1);
  if (frame + wordCount(keep.join(" ")) <= limit) return join(keep);
  const run: string[] = [];
  for (const x of sents) {
    if (frame + wordCount([...run, x].join(" ")) > limit) break;
    run.push(x);
  }
  return run.length ? join(run) : text;
}

/** A draft still over a word limit after the regeneration is cut at sentence boundaries, then linted again. */
function fitLengths(d: Draft, input: MessagesInput): Draft {
  const over = d.lint.issues.filter(x => x.rule === "length").map(x => x.field as keyof typeof WORD_LIMITS);
  if (!over.length) return d;
  const messages = { ...d.messages };
  for (const f of over) if (messages[f]) messages[f] = fitWords(messages[f]!, WORD_LIMITS[f]);
  return { ...d, messages, lint: lintMessages(messages, input) };
}

export type Written = { messages: Messages; flagged?: string[]; lint?: LintResult };

type Draft = { messages: Messages; unknown: string[]; lint: LintResult };

// An invented name or claim is worse than a broken style rule.
const cost = (d: Draft) => d.unknown.length * 2 + d.lint.issues.reduce((n, x) => n + (BLOCKING.includes(x.rule) ? 3 : 1), 0);

// The card's greeting word when it is a plain one ("Hey"); otherwise "Hi". The name is always added.
const greetWord = (i: MessagesInput) => {
  const g = i.styleCard?.greeting?.trim().replace(/[,!.]+$/, "");
  return g && /^(hi|hey|hello|dear)$/i.test(g) ? g[0].toUpperCase() + g.slice(1).toLowerCase() : "Hi";
};

/** The deterministic pass on the kept draft, then the word limits again (the greeting adds two words). */
function repaired(d: Draft, input: MessagesInput, prompt: string): Draft {
  const messages = repairMessages(d.messages, input, greetWord(input));
  return fitLengths({ messages, unknown: unknownProperNouns(messages, prompt), lint: lintMessages(messages, input) }, input);
}

/** Writes one path's messages. null when the model call failed (nothing is stored). */
export async function writeMessages(
  h: RunHandle | undefined, snap: RunSnapshot, path: Path,
  o: { style: Messages["style"]; tone?: "casual" | "formal"; signal?: AbortSignal },
): Promise<Written | null> {
  if (o.style === "mine") await styleCardFor(snap, h, o.signal);
  const input = messagesInput(snap, path, o.style, o.tone);
  const prompt = messagesPrompt.build(input);
  const call = async (p: string): Promise<Draft | null> => {
    const out = await llm({
      tier: "strong", tag: "messages", temperature: WRITE_TEMPERATURE, signal: o.signal,
      schema: messagesPrompt.schema, prompt: p,
    }, h);
    if (!out) return null;
    const messages = toMessages(out, path.kind, o.style, input.hooks);
    // A withD point with no source is dropped (round four), never padded with a generic one.
    messages.talkingPoints.withD = sourcedPoints(messages.talkingPoints.withD, input);
    // The avoid and fix lines are not inputs: words are checked against the original prompt only.
    return { messages, unknown: unknownProperNouns(messages, prompt), lint: lintMessages(messages, input) };
  };
  const first = await call(prompt);
  if (!first) return null;
  let best = first;
  if (cost(first) > 0) {
    const second = await call(messagesPrompt.build({
      ...input,
      ...(first.unknown.length ? { avoid: first.unknown } : {}),
      ...(first.lint.ok ? {} : { fix: lintLines(first.lint) }),
    }));
    if (second && cost(second) <= cost(first)) best = second;
  }
  best = repaired(fitLengths(best, input), input, prompt);
  if (!best.lint.ok) {
    h?.emit({ type: "debug", kind: "messages", detail: {
      tag: "messages.lint", cache: false, note: `${path.id} (${o.style}) kept with: ${lintLines(best.lint).join(" | ")}` } });
  }
  const voice = input.style === "mine" ? voiceStrength(snap) : null;
  return {
    messages: voice ? { ...best.messages, voiceStrength: voice.strength } : best.messages,
    ...(best.unknown.length ? { flagged: best.unknown } : {}),
    ...(best.lint.ok ? {} : { lint: best.lint }),
  };
}
