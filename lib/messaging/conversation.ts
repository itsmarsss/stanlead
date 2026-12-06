// Text StanLead (#58), the original fixed-step engine. Since D66 inbound texts go to the chat agent
// (agent-sms.ts); this engine is kept for the vouch text (textVouch) and as BridgeDeps for its tests.
// One conversation per sender, new → profile → knows → researching → numbers → done,
// stored in the conversations table. The profile is kept across goals: once StanLead has it, a new
// goal (texted after a result, or after "new") starts straight away; "profile" changes it. It drives the runner the way scripts/run-cli.ts does
// (startOrReplay, applyKnow, phase2) and only ever texts the sender back: never B or D.
import { cardLinks, createCard, isCardError } from "../cards";
import { handlesForRun, loadConversation, saveConversation, type Conversation } from "../db";
import { getEnv } from "../env";
import { memoryOn, ownerKeyFor } from "../memory";
import { getRun, type RunHandle } from "../registry";
import { applyKnow, canStartDeeper, deeper, phase2, startOrReplay, type KnowResult } from "../runner";
import type { KnowBody, RunRequest } from "../schemas";
import type { KnownName, Profile, PublicCard, VouchLevel } from "../types";
import { startSmsAgent } from "./agent-sms";
import { getTransport, type Transport } from "./transport";
import {
  ASK_GOAL, ASK_KNOWS, ASK_KNOWS_AGAIN, ASK_PROFILE, ASK_PROFILE_AGAIN, DEEPER_NOTHING, DEEPER_WORKING, NEXT_GOAL, deeperList,
  deeperListText, isAck, isDeeper, isProfileWord, isReset, isSkip, listText, newGoalLine, orbitList, parseKnows,
  parseProfile, parseReply, resolveId, resultTexts, splitText, vouchText,
} from "./text";

export type BridgeDeps = {
  send(to: string, text: string): Promise<void>;
  start(req: RunRequest, ownerKey?: string): Promise<RunHandle | null>;   // ownerKey: the sender's network memory (D40)
  getRun(id: string): RunHandle | undefined;
  know(h: RunHandle, body: KnowBody): KnowResult;
  rank(h: RunHandle): Promise<void>;
  // The go-deeper pass (D50): false when it can't start (busy, or nothing to look around). Optional:
  // without it, results never offer "deeper".
  deeper?(h: RunHandle): Promise<boolean>;
  cardUrl(runId: string, pathId: string): string | undefined;
  base: string;
  listAfterMs: number;     // send the people early once research has run this long…
  minPeople: number;       // …and found at least this many
};

export { ASK_GOAL, ASK_KNOWS, ASK_PROFILE } from "./text";
export const LOOKING = "Looking for who can say yes…";

// Live watchers per handle (a run's events → texts). In memory: after a restart the next text
// re-attaches them from the stored run.
type Watch = { kind: "research" | "result"; stop: () => void };
const g = globalThis as { __bridgeWatches?: Map<string, Watch>; __bridgeQueues?: Map<string, Promise<void>>; __bridgeOn?: boolean; __bridgeVouched?: Set<string>; __bridgeDeeper?: Set<string> };
const watches: Map<string, Watch> = (g.__bridgeWatches ??= new Map());
const queues: Map<string, Promise<void>> = (g.__bridgeQueues ??= new Map());
const deepening: Set<string> = (g.__bridgeDeeper ??= new Set());     // senders whose go-deeper pass is running

const fresh = (handle: string): Conversation => ({ handle, state: "new", updatedAt: Date.now() });
// A fresh conversation that keeps the profile StanLead already has.
const freshKeeping = (c: Conversation): Conversation => ({ ...fresh(c.handle), ...(c.profile ? { profile: c.profile } : {}) });
const save = (c: Conversation) => saveConversation({ ...c, updatedAt: Date.now() });

async function say(d: Pick<BridgeDeps, "send">, to: string, text: string) {
  for (const part of splitText(text)) await d.send(to, part);
}

function stopWatch(handle: string) {
  watches.get(handle)?.stop();
  watches.delete(handle);
}

// Everything for one sender (their texts and the run's replies) runs one at a time, in order.
function enqueue(handle: string, fn: () => Promise<void>): Promise<void> {
  const next = (queues.get(handle) ?? Promise.resolve()).then(fn).catch((err: unknown) => {
    console.error(`text bridge: ${err instanceof Error ? err.message : String(err)}`);
  });
  queues.set(handle, next);
  return next;
}

export const handleText = (d: BridgeDeps, from: string, text: string) => enqueue(from, () => step(d, from, text.trim()));

async function step(d: BridgeDeps, from: string, text: string) {
  if (!text) return;
  const c = loadConversation(from) ?? fresh(from);
  // "new" starts over but keeps the profile; "profile" is the only way to change it.
  if (isReset(text)) {
    stopWatch(from);
    save(freshKeeping(c));
    return say(d, from, `Fresh start. ${ASK_GOAL}`);
  }
  if (isProfileWord(text)) return onChangeProfile(d, c);
  switch (c.state) {
    case "new": return onGoal(d, c, text);
    case "profile": return askingKnows(c) ? onKnows(d, c, text) : onProfile(d, c, text);
    case "researching": return onWaiting(d, c);
    case "numbers": return onNumbers(d, c, text);
    // After a result, any text that isn't a reset word is the next goal (thanks and okays aside).
    case "done":
      if (isDeeper(text) && d.deeper) return onDeeper(d, c);
      return isAck(text) ? say(d, from, `Anytime. ${NEXT_GOAL}`) : onGoal(d, c, text);
  }
}

async function onGoal(d: BridgeDeps, c: Conversation, text: string) {
  if (text.length < 5) return say(d, c.handle, ASK_GOAL);
  const goal = text.slice(0, 500);
  if (!c.profile) {
    save({ ...fresh(c.handle), state: "profile", goal });
    return say(d, c.handle, ASK_PROFILE);
  }
  stopWatch(c.handle);
  return startRun(d, { ...freshKeeping(c), goal }, c.profile, newGoalLine(goal));
}

// The knows question (D49) is stored as state "profile" with the new profile saved: the
// conversations table's states are fixed in lib/db.ts. A saved profile there means "asked".
const askingKnows = (c: Conversation) => c.state === "profile" && !!c.profile;

// A new profile, then one optional question: who do you already know in this area?
async function onProfile(d: BridgeDeps, c: Conversation, text: string) {
  save({ ...c, state: "profile", profile: parseProfile(text) });
  return say(d, c.handle, ASK_KNOWS);
}

// Names become the run's knows (searched against each target, tapped when found); "skip" moves on.
async function onKnows(d: BridgeDeps, c: Conversation, text: string) {
  const knows = isSkip(text) ? [] : parseKnows(text);
  if (!knows) return say(d, c.handle, ASK_KNOWS_AGAIN);
  return startRun(d, c, c.profile!, LOOKING, knows);
}

// "profile": forget the saved one. While a goal is in progress (the run just started from the
// saved profile), that run is dropped and the goal waits for the new profile.
async function onChangeProfile(d: BridgeDeps, c: Conversation) {
  stopWatch(c.handle);
  if (!c.goal || c.state === "done") {
    save(fresh(c.handle));
    return say(d, c.handle, `OK, I'll ask for your profile with your next goal. ${ASK_GOAL}`);
  }
  save({ ...fresh(c.handle), state: "profile", goal: c.goal });
  return say(d, c.handle, ASK_PROFILE_AGAIN);
}

async function startRun(d: BridgeDeps, c: Conversation, profile: Profile, first: string, knows: KnownName[] = []) {
  const h = await d.start({ profile, goal: c.goal!, mode: "auto", ...(knows.length ? { knows } : {}) }, ownerKeyFor({ handle: c.handle }));
  if (!h) return say(d, c.handle, `I couldn't start that one. Text "new" to try again.`);
  save({ ...c, state: "researching", profile, runId: h.snap.id });
  await say(d, c.handle, first === LOOKING ? LOOKING : `${first}\n${LOOKING}`);
  watchResearch(d, c.handle, h);
}

async function onWaiting(d: BridgeDeps, c: Conversation) {
  const h = c.runId ? d.getRun(c.runId) : undefined;
  if (!h) return lost(d, c);
  if (!watches.has(c.handle)) watchResearch(d, c.handle, h);
  return say(d, c.handle, "Still looking. I'll text you the people as soon as I have them.");
}

async function lost(d: BridgeDeps, c: Conversation) {
  save({ ...c, state: "done" });
  return say(d, c.handle, `I lost track of that run. Text "new" to start again.`);
}

// Phase 1 → the numbered list: when research is done, or after listAfterMs with minPeople found.
function watchResearch(d: BridgeDeps, handle: string, h: RunHandle) {
  stopWatch(handle);
  let over = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsub = () => {};
  const stop = () => { over = true; if (timer) clearTimeout(timer); unsub(); };
  const finish = (fn: () => Promise<void>) => {
    if (over) return;
    stop();
    if (watches.get(handle)?.stop === stop) watches.delete(handle);
    void enqueue(handle, fn);
  };
  watches.set(handle, { kind: "research", stop });
  unsub = h.subscribe(-1, e => {
    if (e.type === "research.done") finish(() => sendList(d, handle, h));
    if (e.type === "error" && !e.recoverable) finish(() => failed(d, handle, h, e.message));
  });
  if (over) { unsub(); return; }
  const check = () => {
    if (orbitList(h.events).count >= d.minPeople) finish(() => sendList(d, handle, h));
    else timer = setTimeout(check, 1_000);
  };
  timer = setTimeout(check, d.listAfterMs);
}

// Only acts while the conversation still points at this run (a reset moves it on).
const current = (handle: string, h: RunHandle) => {
  const c = loadConversation(handle);
  return c && c.runId === h.snap.id ? c : undefined;
};

async function failed(d: BridgeDeps, handle: string, h: RunHandle, message: string) {
  const c = current(handle, h);
  if (!c) return;
  save({ ...c, state: "done" });
  return say(d, handle, `Something went wrong: ${message.replace(/[.\s]+$/, "")}. Text "new" to try again.`);
}

async function sendList(d: BridgeDeps, handle: string, h: RunHandle) {
  const c = current(handle, h);
  if (!c || c.state !== "researching") return;
  const l = orbitList(h.events);
  if (!l.target) {
    save({ ...c, state: "done" });
    return say(d, handle, `I couldn't find who can say yes to that. Text "new" to try a different goal.`);
  }
  save({ ...c, state: "numbers", picks: l.picks.map(p => p.personId) });
  if (!l.picks.length) {
    return say(d, handle, `Best person to say yes: ${l.target.person.name}. I couldn't find anyone around them yet. Reply "none" for ways to earn a link.`);
  }
  await say(d, handle, listText(l));
  await say(d, handle, `Prefer tapping? ${d.base.replace(/\/+$/, "")}/?run=${h.snap.id}`);
}

async function onNumbers(d: BridgeDeps, c: Conversation, text: string) {
  const h = c.runId ? d.getRun(c.runId) : undefined;
  if (!h) return lost(d, c);
  if (watches.get(c.handle)?.kind === "result") return say(d, c.handle, "Still working out your path…");
  const picks = c.picks ?? [];
  const r = parseReply(text, picks.length);
  if (!r.none && !r.taps.length) {
    return say(d, c.handle, `Reply with the numbers of anyone you know (e.g. 1, 4), or "none".`);
  }
  const named: string[] = [];
  for (const t of r.taps) {
    const personId = resolveId(h.events, picks[t.n - 1]);
    const res = d.know(h, { personId, closeness: t.closeness, ...(t.voiceNote ? { voiceNote: t.voiceNote } : {}) });
    if (!res.ok) return say(d, c.handle, `I couldn't use that: ${res.error}.`);
    named.push(`${h.snap.people[personId]?.name ?? personId}${t.closeness === 3 ? " (know well)" : ""}`);
  }
  await say(d, c.handle, named.length ? `Got it: ${named.join(", ")}. Finding your best path…` : "Got it. Working out how to reach them…");
  watchResult(d, c.handle, h);
  void d.rank(h);
}

// Phase 2 → the result texts. Subscribed before phase 2 starts, so no event is missed.
function watchResult(d: BridgeDeps, handle: string, h: RunHandle) {
  stopWatch(handle);
  let over = false;
  let unsub = () => {};
  const stop = () => { over = true; unsub(); };
  const finish = (fn: () => Promise<void>) => {
    if (over) return;
    stop();
    if (watches.get(handle)?.stop === stop) watches.delete(handle);
    void enqueue(handle, fn);
  };
  watches.set(handle, { kind: "result", stop });
  unsub = h.subscribe(h.lastSeq, e => {
    if (e.type === "run.completed") finish(() => sendResult(d, handle, h));
    if (e.type === "error" && !e.recoverable) finish(() => failed(d, handle, h, e.message));
  });
}

async function sendResult(d: BridgeDeps, handle: string, h: RunHandle) {
  const c = current(handle, h);
  if (!c) return;
  const best = h.snap.paths?.[0];
  const card = best ? d.cardUrl(h.snap.id, best.id) : undefined;
  save({ ...c, state: "done" });
  const remembered = h.snap.ownerKey && memoryOn() ? Object.keys(h.snap.knows).map(id => h.snap.people[id]?.name).filter((n): n is string => !!n) : [];
  for (const t of resultTexts(h.snap, card, remembered, !!d.deeper)) await d.send(handle, t);
}

// ---- Go deeper (D50) ----

// "deeper" after a weak result: one bounded pass one step further out (the same as the web's button),
// then the new people as a numbered list (a reply taps them and ranks again), or the better path it
// found through someone already tapped, or one line saying it found nothing.
async function onDeeper(d: BridgeDeps, c: Conversation) {
  const h = c.runId ? d.getRun(c.runId) : undefined;
  if (!h) return lost(d, c);
  if (deepening.has(c.handle)) return say(d, c.handle, "Still looking one step further…");
  if (h.snap.deeper) return say(d, c.handle, `I've already looked one step further for this goal. ${NEXT_GOAL}`);
  const before = h.snap.paths?.[0];
  deepening.add(c.handle);
  const from = h.lastSeq;
  const started = await d.deeper!(h).catch(() => false);
  if (!started) { deepening.delete(c.handle); return say(d, c.handle, `I can't look further right now. ${NEXT_GOAL}`); }
  await say(d, c.handle, DEEPER_WORKING);
  void waitDeeper(h, from).then(() => enqueue(c.handle, () => afterDeeper(d, c.handle, h, before?.id, before?.score ?? 0)));
}

// Resolves once the pass's deeper.done is out (its last event, after any re-rank), even if it already is.
function waitDeeper(h: RunHandle, from: number): Promise<void> {
  return new Promise(resolve => {
    let over = false;
    let unsub: (() => void) | undefined;
    unsub = h.subscribe(from, e => {
      if (e.type !== "deeper.done" || over) return;
      over = true;
      unsub?.();
      resolve();
    });
    if (over) unsub();
  });
}

async function afterDeeper(d: BridgeDeps, handle: string, h: RunHandle, beforeId: string | undefined, beforeScore: number) {
  deepening.delete(handle);
  const c = current(handle, h);
  if (!c) return;
  const best = h.snap.paths?.[0];
  const better = !!best && best.id !== beforeId && best.score > beforeScore;
  if (better) {
    const card = d.cardUrl(h.snap.id, best.id);
    await say(d, handle, "One step further, I found a better way in:");
    for (const t of resultTexts(h.snap, card)) await d.send(handle, t);
  }
  const picks = deeperList(h.snap, h.snap.deeper?.added ?? []);
  if (picks.length) {
    save({ ...c, state: "numbers", picks: picks.map(p => p.personId) });
    return say(d, handle, deeperListText(picks));
  }
  if (!better) return say(d, handle, `${DEEPER_NOTHING} ${NEXT_GOAL}`);
}

// ---- The vouch text ----

// Card id + level already texted, so a repeat vouch (or a flip back to a level) texts once.
const vouched: Set<string> = (g.__bridgeVouched ??= new Set());

// B vouched on a card: text the person who texted StanLead for that run (or for a run the card is
// shared with, D25), never B or D. Web runs have no conversation, so nothing is sent. Never
// throws: the vouch is already stored, and a failed text is only logged.
export function textVouch(card: Pick<PublicCard, "id" | "path" | "people">, runId: string, level: VouchLevel, previous?: VouchLevel, t?: Transport) {
  try {
    const key = `${card.id}:${level}`;
    if (previous === level || vouched.has(key)) return;
    const nodes = card.path.nodes;
    const bName = nodes.length > 2 ? card.people[nodes[1]]?.name : undefined;
    const dName = card.people[nodes.at(-1)!]?.name ?? "them";
    const text = vouchText(bName ?? "Your friend", dName, level, cardLinks(getEnv().PUBLIC_BASE_URL, card.id, "").targetUrl);
    const handles = text ? handlesForRun(runId) : [];
    if (!text || !handles.length) return;
    vouched.add(key);
    const transport = t ?? getTransport();
    for (const h of handles) void enqueue(h, () => say({ send: (to, x) => transport.send(to, x) }, h, text));
  } catch (err) {
    console.error(`text bridge: vouch text: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---- Wiring ----

export function bridgeDeps(t: Transport): BridgeDeps {
  const base = getEnv().PUBLIC_BASE_URL;
  return {
    send: (to, text) => t.send(to, text),
    start: (req, ownerKey) => startOrReplay(req, ownerKey),
    getRun,
    know: applyKnow,
    rank: h => phase2(h),
    deeper: async h => {
      if (!canStartDeeper(h)) return false;
      void deeper(h);
      return true;
    },
    cardUrl: (runId, pathId) => {
      const card = createCard(runId, pathId, base);
      return isCardError(card) ? undefined : card.bridgeUrl;
    },
    base,
    listAfterMs: 25_000,
    minPeople: 6,
  };
}

// Hooks texting to the transport once per process: every text goes to the chat agent (D66).
export function startBridge(t: Transport = getTransport()) {
  if (g.__bridgeOn) return;
  g.__bridgeOn = true;
  startSmsAgent(t);
}
