// Pure helpers for Text StanLead (#58): reading the user's texts and writing StanLead's replies.
// No I/O, so the parsing and formatting are unit-tested on their own.
import { RELATION_LABEL, domainOf, firstName } from "../client/labels";
import { RELATION_VERB } from "../prompts/why";
import type { RunEvent } from "../events";
import type { Edge, KnownName, Person, Profile, Ring, RunSnapshot, Target, VouchLevel } from "../types";

export const MAX_TEXT = 600;

// Creator-first copy (D45): the engine takes any goal, but the questions are asked the way a
// creator thinks about it, and a Stan Store link is the best profile StanLead can get.
export const ASK_GOAL = "What do you want to land: a brand deal, a podcast slot, a collab? Tell me the goal in one line.";
export const ASK_PROFILE = "On it. Send your Stan Store or link-in-bio, or tell me who you are in one line.";
// True because the Path Card's target view shows "What {A} sells" (PathCardView Sells).
export const KIT_LINE = "Your Path Card shows what you sell and who it's for.";
export const NEXT_GOAL = "Text me your next goal anytime.";
export const ASK_PROFILE_AGAIN = "Send your Stan Store or link-in-bio, or tell me who you are in one line.";
// D49: asked once, after a new profile. Optional: "skip" moves on.
export const ASK_KNOWS = "Anyone you already know in this world? Send names, or 'skip'.";
export const ASK_KNOWS_AGAIN = `Send full names separated by commas (e.g. "Arina Hemati, Sam Lee"), or "skip".`;
const RESET = new Set(["new", "reset", "start over"]);
const PROFILE_WORDS = new Set(["profile", "change profile", "new profile", "update profile"]);
// Thanks and okays after a result are not a new goal.
const ACKS = new Set(["thanks", "thank you", "thx", "ty", "ok", "okay", "cool", "great", "nice", "got it", "awesome", "perfect", "sounds good", "amazing", "love it"]);

const norm = (text: string) => text.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
export const isReset = (text: string) => RESET.has(norm(text));
export const isProfileWord = (text: string) => PROFILE_WORDS.has(norm(text));
// D50: after a weak result, one more step out on request.
export const DEEPER_BELOW = 0.2;      // offer "deeper" when the best path scores under this (or there is none)
export const DEEPER_LINE = "Reply 'deeper' and I'll look one step further.";
export const DEEPER_WORKING = "Looking one step further out. This takes about 30 seconds…";
export const DEEPER_NOTHING = "I looked one step further and found nobody new with a link I could prove.";
const DEEPER_WORDS = new Set(["deeper", "go deeper", "look deeper", "dig deeper", "further", "go further", "look further"]);
export const isDeeper = (text: string) => DEEPER_WORDS.has(norm(text));
export const isAck = (text: string) => ACKS.has(norm(text).replace(/[!.]+$/, "").replace(/\s*(so much|a lot|!)+$/, ""));

// Live round 4: a goal texted after the card was dropped, and "new" asked for the profile again.
export const newGoalLine = (goal: string) => `New goal: ${clip(goal, 120)}. Using your saved profile. Reply "profile" to change it.`;

// ---- Splitting long replies ----

// Texts stay under ~600 characters: pack whole lines, then sentences, then words.
export function splitText(text: string, max = MAX_TEXT): string[] {
  const t = text.trim();
  if (t.length <= max) return t ? [t] : [];
  const pieces = t.split("\n").flatMap(line => line.length <= max ? [line] : bySentence(line, max));
  const out: string[] = [];
  let cur = "";
  for (const p of pieces) {
    const next = cur ? `${cur}\n${p}` : p;
    if (next.length <= max) { cur = next; continue; }
    if (cur.trim()) out.push(cur.trim());
    cur = p;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function bySentence(line: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const s of line.split(/(?<=[.!?])\s+/).flatMap(x => x.length <= max ? [x] : byWord(x, max))) {
    const next = cur ? `${cur} ${s}` : s;
    if (next.length <= max) { cur = next; continue; }
    if (cur) out.push(cur);
    cur = s;
  }
  if (cur) out.push(cur);
  return out;
}

function byWord(s: string, max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of s.split(/\s+/)) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= max) { cur = next; continue; }
    if (cur) out.push(cur);
    cur = w.length > max ? w.slice(0, max) : w;
  }
  if (cur) out.push(cur);
  return out;
}

// ---- The profile line ----

// A link with its scheme, or a bare one as people text it ("stan.store/kay", "kaybrooks.com"):
// a known top-level domain, so "Node.js" or "e.g." is not a link, and not an email address.
const URL_RE = /https?:\/\/[^\s<>"]+|(?<![@\w.\/])(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|co|ai|dev|app|ca|me|tv|store|ee|xyz|gg|so|fm|us|uk|link|bio|to|be|page|site|art|studio|blog|shop)\b(?:\/[^\s<>"]*)?(?![@\w])/gi;
const withScheme = (u: string) => /^https?:\/\//i.test(u) ? u : `https://${u}`;

// "Kay Brooks, beauty creator https://linktr.ee/kay" → name, about and links. A first part that
// doesn't look like a name leaves the name as "You" (one word, so research never searches it):
// a bare link is the whole profile (D48), and step 1 reads the name from its page.
export function parseProfile(text: string): Profile {
  const links = [...new Set((text.match(URL_RE) ?? []).map(u => withScheme(u.replace(/[).,;!?]+$/, ""))))].slice(0, 5);
  const rest = text.replace(URL_RE, " ").replace(/\s+/g, " ").trim().replace(/^[,.;:\-–—\s]+|[,.;:\-–—\s]+$/g, "");
  const line = rest.replace(/^(hi|hey|hello)[,!.\s]+/i, "").replace(/^(i'?m|i am|my name is|this is|it'?s)\s+/i, "");
  const m = /^([^,.;:–—(]+?)\s*(?:[,.;:–—(]|\s-\s)\s*(.*)$/.exec(line);
  const head = (m?.[1] ?? line).trim();
  const looksLikeName = /^\p{Lu}[\p{L}'’-]*(\s+\p{Lu}[\p{L}'’.-]*){0,3}$/u.test(head);
  const name = looksLikeName ? head : "You";
  const about = (looksLikeName ? (m?.[2] ?? "") : rest).trim().slice(0, 200);
  return { name, ...(about ? { about } : {}), links };
}

// ---- Names the sender already knows (D49) ----

export const MAX_KNOWS = 10;
const SKIP = new Set(["skip", "no", "none", "nope", "nobody", "no one", "noone", "not really", "pass", "n/a", "na"]);
export const isSkip = (text: string) => SKIP.has(norm(text));

// A full name: 2-5 capitalised words ("de", "van" and the like may be lowercase), so a sentence
// ("maybe a couple people") is not read as a name.
const FULL_NAME = /^\p{Lu}[\p{L}'’.-]*(\s+(?:\p{Lu}[\p{L}'’.-]*|(?:de|da|del|der|di|du|la|le|van|von|bin|al|el)\b)){1,4}$/u;

// "Arina Hemati, Sam Lee" or one name per line → names, with "know well" / "close" after one
// meaning closeness 3. Null unless every part is a full name (2+ words, 3-80 characters): a
// sentence or a single first name isn't a list of people to search.
export function parseKnows(text: string): KnownName[] | null {
  const parts = text.split(/\s*(?:,|;|\n|\band\b|&)\s*/i).map(p => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  const out: KnownName[] = [];
  for (const part of parts) {
    const close = CLOSE_RE.test(part);
    const name = part.replace(/\(?\b(i )?(know (them |him |her )?(really |very )?well|close)\b\)?/i, "").replace(/[\s.!-]+$/, "").trim();
    if (name.length < 3 || name.length > 80 || !FULL_NAME.test(name)) return null;
    if (!out.some(k => k.name.toLowerCase() === name.toLowerCase())) out.push({ name, ...(close ? { closeness: 3 as const } : {}) });
  }
  return out.slice(0, MAX_KNOWS);
}

// ---- Number replies ----

export type Tap = { n: number; closeness: 2 | 3; voiceNote?: string };
export type Reply = { taps: Tap[]; none: boolean };

const NONE_RE = /^(none|no one|nobody|noone|nope|0|neither)[.!]?$/i;
const CLOSE_RE = /\b(know (them |him |her )?(really |very )?well|close)\b/i;
const SEP_RE = /(\s*(?:,|;|\n|&|\+|\band\b)\s*)/i;

// A note split at a comma or "and" is glued back with what split it.
const joiner = (sep: string) => {
  const s = sep.trim();
  return !s ? " " : s === "," || s === ";" ? `${s} ` : ` ${s} `;
};

// "1,4", "1 and 4", "1 we did 2 collabs", "1 know well, 3". A number only counts at the start of
// a part (the message, or after a comma / "and"), so "we did 2 collabs" stays in the note. Text
// after a number is that person's note: "know well" or "close" in it means closeness 3.
export function parseReply(text: string, max: number): Reply {
  const t = text.trim().replace(/^(i know|know)\s+/i, "");
  if (NONE_RE.test(t)) return { taps: [], none: true };
  const parts = t.split(SEP_RE);
  const found: { ns: number[]; note: string }[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const part = parts[i].trim();
    if (!part) continue;
    const m = /^#?((?:\d{1,2}\s+)*\d{1,2})(?![\d:/])\.?\)?\s*(.*)$/.exec(part);
    const ns = m ? m[1].split(/\s+/).map(Number).filter(n => n >= 1 && n <= max) : [];
    if (ns.length) { found.push({ ns, note: m![2].trim() }); continue; }
    const cur = found.at(-1);
    if (cur) cur.note = cur.note ? `${cur.note}${joiner(parts[i - 1] ?? "")}${part}` : part;
  }
  const byN = new Map<number, Tap>();
  for (const { ns, note } of found) {
    const close = CLOSE_RE.test(note);
    const voiceNote = note.replace(CLOSE_RE, "").replace(/[\s,.;!-]+/g, "") ? note : undefined;
    for (const n of ns) byN.set(n, { n, closeness: close ? 3 : 2, ...(voiceNote ? { voiceNote } : {}) });
  }
  return { taps: [...byN.values()], none: false };
}

// ---- The numbered people, from the run's events ----

export type Pick = { personId: string; name: string; label: string };
export type OrbitList = { target?: Target; picks: Pick[]; count: number };

type NearInfo = { dId: string; ring: Ring; person: Person; edge?: Edge };

// Follows people.merged so an id texted earlier still finds its person.
export function resolveId(events: RunEvent[], id: string): string {
  const into = new Map<string, string>();
  for (const e of events) if (e.type === "people.merged") for (const f of e.from) into.set(f, e.into);
  let cur = id;
  for (let i = 0; i < 10 && into.has(cur); i++) cur = into.get(cur)!;
  return cur;
}

function clip(s: string, n: number) { return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`; }

// One-way relations read from the listed person's side of the stored edge: "hosted Oyéta" when
// they are the edge's from, "was hosted by Oyéta" when they are its to. The active phrases are
// the why prompt's (RELATION_VERB); "Rose Hamilton: hosted" read as if Rose hosted the target.
const PASSIVE: Partial<Record<Edge["relation"], string>> = {
  hosted: "was hosted by", guest_of: "hosted", sponsored: "was sponsored by", invested_in: "was backed by", mentored: "was mentored by",
};

/** The list label for a person's link to the target, from the stored edge's direction. */
export function relationLabel(edge: { from: string; to: string; relation: Edge["relation"] }, personId: string, targetName?: string, res: (id: string) => string = id => id): string {
  const passive = PASSIVE[edge.relation];
  const other = firstName(targetName);
  if (!passive || !targetName) return RELATION_LABEL[edge.relation];
  if (res(edge.from) === personId) return `${RELATION_VERB[edge.relation]} ${other}`;
  if (res(edge.to) === personId) return `${passive} ${other}`;
  return RELATION_LABEL[edge.relation];
}

function labelOf(x: NearInfo, personId: string, targetName: string | undefined, res: (id: string) => string): string {
  if (x.edge) {
    if (x.edge.evidenceVia === "linkedin") return "LinkedIn mutual";   // D54: from her own LinkedIn, never a public source
    const where = domainOf(x.edge.evidenceUrl);
    return clip(`${relationLabel(x.edge, personId, targetName, res)}${where ? ` (${where})` : ""}`, 48);
  }
  return clip(x.person.headline ?? (x.person.org ? `at ${x.person.org}` : "same org"), 48);
}

// The first target found (the one the orbit opens on) and up to `max` people around it:
// "we think you know them" people first, then linked, then org ring; other targets' people after.
export function orbitList(events: RunEvent[], max = 8): OrbitList {
  const targets: Target[] = [];
  const near = new Map<string, NearInfo>();
  const suggested = new Set<string>();
  for (const e of events) {
    if (e.type === "target.found") targets.push(e.target);
    if (e.type === "person.near") {
      const have = near.get(e.person.id);
      if (!have || (!have.edge && e.edge)) near.set(e.person.id, { dId: e.dId, ring: e.ring, person: e.person, ...(e.edge ? { edge: e.edge } : {}) });
    }
    if (e.type === "person.suggested") suggested.add(e.personId);
  }
  const res = (id: string) => resolveId(events, id);
  const target = targets[0];
  const targetIds = new Set(targets.map(t => res(t.person.id)));
  const top = target ? res(target.person.id) : undefined;
  const rows = new Map<string, NearInfo>();
  for (const [id, x] of near) {
    const rid = res(id);
    if (rid === "a" || targetIds.has(rid)) continue;
    if (!rows.has(rid) || (!rows.get(rid)!.edge && x.edge)) rows.set(rid, x);
  }
  const rank = (id: string, x: NearInfo) =>
    (res(x.dId) === top ? 0 : 10) + (suggested.has(id) ? 0 : x.ring === "linked" ? 1 : 2);
  const sorted = [...rows.entries()].sort((a, b) => rank(a[0], a[1]) - rank(b[0], b[1]));
  const picks = sorted.slice(0, max).map(([id, x]) => {
    const d = targets.find(t => res(t.person.id) === res(x.dId))?.person.name;
    return { personId: id, name: x.person.name, label: labelOf(x, id, d, res) + (res(x.dId) === top ? "" : `, near ${firstName(d)}`) };
  });
  return { ...(target ? { target } : {}), picks, count: rows.size };
}

export function listText(l: OrbitList): string {
  const t = l.target!.person;
  const who = t.headline ? `${t.name}, ${t.headline}` : t.org ? `${t.name} at ${t.org}` : t.name;
  const rows = l.picks.map((p, i) => `${i + 1}. ${p.name}: ${p.label}`).join("\n");
  return `Best person to say yes: ${who}.\n\nPeople around them:\n${rows}\n\n`
    + `Reply with the numbers of anyone you know (e.g. 1, 4 or 1 we did two collabs). Add "know well" if you're close.`;
}

// ---- The result ----

const nameIn = (snap: RunSnapshot, id: string) => (id === "a" ? "You" : snap.people[id]?.name ?? id);

// "I'll remember you know Jordan and Sam next time." for the people StanLead remembered (D40).
export function rememberLine(names: string[]): string | undefined {
  const first = [...new Set(names.map(n => firstName(n)).filter(Boolean))];
  if (!first.length) return undefined;
  const list = first.length === 1 ? first[0] : `${first.slice(0, -1).join(", ")} and ${first.at(-1)}`;
  return `I'll remember you know ${list} next time.`;
}

// The best path, why, 3 things to talk about, the ask (ready to forward) and the card link.
// With no path: the earn-a-link steps. `remembered` adds one line before the sign-off.
/** Whether a result should end by offering the go-deeper pass: a weak or missing path, targets to look around, and no pass yet. */
export const offersDeeper = (snap: RunSnapshot) =>
  !snap.deeper && snap.targets.length > 0 && (snap.paths?.[0]?.score ?? 0) < DEEPER_BELOW;

// With `deeper`, a weak result (offersDeeper) gets DEEPER_LINE just before the sign-off.
export function resultTexts(snap: RunSnapshot, cardUrl?: string, remembered: string[] = [], deeper = false): string[] {
  const out = baseResultTexts(snap, cardUrl, remembered);
  return deeper && offersDeeper(snap) ? [...out.slice(0, -1), DEEPER_LINE, ...out.slice(-1)] : out;
}

function baseResultTexts(snap: RunSnapshot, cardUrl?: string, remembered: string[] = []): string[] {
  const memo = rememberLine(remembered);
  const best = snap.paths?.[0];
  if (!best) return memo ? [...fallbackTexts(snap), memo] : fallbackTexts(snap);
  const m = snap.messages[best.id] ?? snap.messages[`${best.id}#generic`];
  const d = nameIn(snap, best.nodes.at(-1)!);
  const b = best.nodes.length >= 3 ? nameIn(snap, best.nodes[1]) : undefined;
  const c = best.kind === "chain" ? nameIn(snap, best.nodes[2]) : undefined;
  const out = [`${best.nodes.map(id => nameIn(snap, id)).join(" → ")}\n\n${best.why}`];
  if (m) {
    const points = m.talkingPoints.withD.length ? m.talkingPoints.withD.map(p => p.point) : m.talkingPoints.withB;
    if (points.length) out.push(`Things to talk about with ${firstName(d)}:\n${points.slice(0, 3).map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
    if (b && m.toB) out.push(`Your ask to ${firstName(b)}${c ? `, for an intro to ${firstName(c)}` : ""} (ready to forward):\n\n${m.toB}`);
    else out.push(`Your message to ${firstName(d)}:\n\n${m.toD}`);
  }
  if (cardUrl) {
    const kit = snap.normalized?.offers?.length ? `\n${KIT_LINE}` : "";
    out.push(`Path Card${b ? ` (send it to ${firstName(b)} to vouch for you)` : ""}: ${cardUrl}${kit}`);
  }
  const why = snap.rejected?.find(r => r.detail)?.detail; if (why) out.push(`I threw out ${snap.rejected.length} link${snap.rejected.length === 1 ? "" : "s"} I couldn't prove, e.g. ${why}.`);
  out.push(memo ? `${memo} ${NEXT_GOAL}` : NEXT_GOAL);
  return out.flatMap(t => splitText(t));
}

/**
 * The go-deeper pass's people (D50), numbered for a reply: "1. Priya Shah: co-authored with Nikolai,
 * near Lorinda". The label reads from the stored edge to the ring-1 person they were found around.
 */
export function deeperList(snap: RunSnapshot, added: string[], max = 8): Pick[] {
  const near = Object.entries(snap.near).flatMap(([dId, list]) => list.filter(n => n.depth === 2).map(n => ({ dId, ...n })));
  return added.slice(0, max).flatMap(id => {
    const n = near.find(x => x.personId === id);
    const p = snap.people[id];
    if (!n || !p) return [];
    const via = snap.people[n.via ?? ""];
    const e = snap.edges.find(x => (x.from === id && x.to === n.via) || (x.to === id && x.from === n.via));
    const link = !e || !via ? "linked" : PASSIVE[e.relation] ? relationLabel(e, id, via.name) : `${RELATION_VERB[e.relation]} ${firstName(via.name)}`;
    return [{ personId: id, name: p.name, label: clip(`${link}, near ${firstName(nameIn(snap, n.dId))}`, 60) }];
  });
}

export function deeperListText(picks: Pick[]): string {
  const rows = picks.map((p, i) => `${i + 1}. ${p.name}: ${p.label}`).join("\n");
  return `One step further out:\n${rows}\n\nReply with the numbers of anyone you know, or "none".`;
}

function fallbackTexts(snap: RunSnapshot): string[] {
  const f = snap.fallback;
  if (!f?.steps.length) return [`I couldn't find a path this time. ${NEXT_GOAL}`];
  const d = nameIn(snap, f.dId);
  const steps = f.steps.map((s, i) => `${i + 1}. ${s.action}${s.where ? ` (${s.where})` : ""}${s.url ? ` ${s.url}` : ""}`).join("\n");
  return splitText(`No warm path to ${d} yet. Ways to earn a link:\n${steps}\n\n${NEXT_GOAL}`);
}

// ---- The vouch text ----

// Only the levels that make the card Vouched get a text: Advice only and Not now are not a
// vouch D should see. The link is the target view (never the bridge's `?k=` link).
const VOUCH_LABEL: Partial<Record<VouchLevel, string>> = { intro: "intro", mention: "mention me" };

export function vouchText(bName: string, dName: string, level: VouchLevel, targetUrl: string): string | undefined {
  const label = VOUCH_LABEL[level];
  if (!label) return undefined;
  const b = firstName(bName), d = firstName(dName);
  const line = `${b} just vouched for you (${label}). Send ${d} this: ${targetUrl}`;
  return level === "intro" ? `${line}\n${b} offered to introduce you; they'll reach out to ${d}.` : line;
}
