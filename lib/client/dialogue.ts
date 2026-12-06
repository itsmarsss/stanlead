// The dialogue that collects the user's answers (D34): Bridge's guide asks one question at a
// time, the user types or picks an answer, and earlier answers stay as a transcript they can
// click to edit. Pure: the components keep this state in a useReducer.
//
// Rules: nothing is lost going back (every value is kept per step); Next validates and commits
// the current step; Back moves one step; a jump (clicking an earlier answer) remembers where
// you were, so the next Next takes you straight back there once the edit is valid. Editing an
// answer clears only the steps that declare they depend on it, and only when its value changed.

import { LIMITS } from "./limit";
import type { VouchLevel } from "../types";

export type DialogueStep = {
  id: string;
  optional?: boolean;
  dependsOn?: string[];                                  // cleared when one of these changes
  validate?: (value: string, values: Record<string, string>) => string | null;
};

export type DialogueState = {
  index: number;
  values: Record<string, string>;                         // what's in each step's field now
  committed: Record<string, string>;                      // the value each step was last answered with
  furthest: number;                                       // the furthest step reached
  returnTo?: number;                                      // set by a jump: where Next goes back to
  dir: 1 | -1;                                            // the last move, for the bubble's entrance
  error?: string;
};

export type DialogueAction =
  | { type: "set"; value: string; id?: string }           // edit a step's field (default: the current one)
  | { type: "next" }
  | { type: "back" }
  | { type: "jump"; index: number }
  | { type: "skip" }                                      // an optional step, left empty
  | { type: "fill"; values: Record<string, string>; commit?: boolean }   // a prefill (remembered profile, ?demo=)
  | { type: "error"; message?: string };

export function startDialogue(steps: DialogueStep[], values: Record<string, string> = {}): DialogueState {
  return { index: 0, values: { ...Object.fromEntries(steps.map(s => [s.id, ""])), ...values }, committed: {}, furthest: 0, dir: 1 };
}

const isAnswered = (s: DialogueState, id: string) => Object.prototype.hasOwnProperty.call(s.committed, id);

// Steps whose answers depend on `id`, directly or through another step.
function dependents(steps: DialogueStep[], id: string): string[] {
  const out = new Set<string>();
  const walk = (src: string) => {
    for (const s of steps) if (s.dependsOn?.includes(src) && !out.has(s.id)) { out.add(s.id); walk(s.id); }
  };
  walk(id);
  return [...out];
}

function commit(steps: DialogueStep[], s: DialogueState, id: string, value: string): DialogueState {
  const prev = s.committed[id];
  const changed = prev !== undefined && prev !== value;
  const values = { ...s.values, [id]: value };
  const committed = { ...s.committed, [id]: value };
  let furthest = s.furthest;
  if (changed) {
    const gone = dependents(steps, id);
    for (const d of gone) { values[d] = ""; delete committed[d]; }
    // A cleared step can't be skipped over: the furthest reachable step is the first cleared one.
    const firstGone = steps.findIndex(st => gone.includes(st.id));
    if (firstGone >= 0) furthest = Math.min(furthest, firstGone);
  }
  return { ...s, values, committed, furthest };
}

export function dialogueReducer(steps: DialogueStep[]) {
  return (s: DialogueState, a: DialogueAction): DialogueState => {
    const step = steps[s.index];
    switch (a.type) {
      case "set":
        return { ...s, values: { ...s.values, [a.id ?? step.id]: a.value }, error: undefined };
      case "error":
        return { ...s, error: a.message };
      case "fill": {
        let n: DialogueState = { ...s, values: { ...s.values, ...a.values } };
        if (a.commit) {
          for (const st of steps) {
            if (!(st.id in a.values) || validateStep(st, n.values) !== null) continue;
            n = { ...n, committed: { ...n.committed, [st.id]: n.values[st.id] } };
          }
        }
        return n;
      }
      case "next":
      case "skip": {
        const value = a.type === "skip" ? "" : (s.values[step.id] ?? "");
        if (a.type === "skip" && !step.optional) return s;
        const error = a.type === "skip" ? null : validateStep(step, s.values);
        if (error) return { ...s, error };
        let n = commit(steps, s, step.id, value);
        const last = steps.length - 1;
        // Back to where you were after an edit, unless a step in between was cleared.
        const back = s.returnTo !== undefined && s.returnTo > s.index && steps.slice(s.index + 1, s.returnTo).every(st => isAnswered(n, st.id))
          ? s.returnTo : undefined;
        const index = back ?? Math.min(s.index + 1, last);
        n = { ...n, index, furthest: Math.max(n.furthest, index), returnTo: undefined, dir: 1, error: undefined };
        return n;
      }
      case "back":
        if (s.index === 0) return s;
        // Remember the furthest point you stepped back from, so Next after a fix returns there.
        return { ...s, index: s.index - 1, dir: -1, error: undefined, returnTo: Math.max(s.returnTo ?? 0, s.index) };
      case "jump": {
        // Ahead of the furthest step only when every step before it (bar this one) is answered:
        // a returning user's remembered profile lets them jump straight to "your name".
        const reachable = a.index <= s.furthest || steps.slice(0, a.index).every((st, i) => i === s.index || isAnswered(s, st.id));
        if (a.index < 0 || a.index >= steps.length || !reachable || a.index === s.index) return s;
        return { ...s, index: a.index, furthest: Math.max(s.furthest, a.index), dir: a.index < s.index ? -1 : 1, error: undefined, returnTo: a.index < s.index ? s.index : undefined };
      }
    }
  };
}

export function validateStep(step: DialogueStep, values: Record<string, string>): string | null {
  const v = values[step.id] ?? "";
  if (!step.optional && !v.trim()) return step.validate?.(v, values) ?? "Add an answer to go on.";
  return step.validate?.(v, values) ?? null;
}

// The first step that isn't valid yet, or -1 when every step is.
export function firstInvalid(steps: DialogueStep[], values: Record<string, string>): number {
  return steps.findIndex(st => validateStep(st, values) !== null);
}

// Answered steps before the current one: the transcript.
export function transcript(steps: DialogueStep[], s: DialogueState) {
  return steps.map((st, i) => ({ id: st.id, index: i, answer: s.committed[st.id] }))
    .filter(t => t.index < s.index && t.answer !== undefined);
}

// Whether every step after `index` already has an answer (so the current step can submit).
export const restAnswered = (steps: DialogueStep[], s: DialogueState, index = s.index) =>
  steps.slice(index + 1).every(st => isAnswered(s, st.id) && validateStep(st, s.values) === null);

// ---- The input screen's steps: who you are first (first and last name, about), then the goal, links, and people you know ----

const isUrl = (s: string) => { try { return /^https?:$/.test(new URL(s).protocol); } catch { return false; } };
// "Kay R. Brooks" ↔ { first: "Kay", last: "R. Brooks" }: a remembered one-word name has no last.
export const joinName = (first: string, last: string) => [first.trim(), last.trim()].filter(Boolean).join(" ");
export function splitName(name: string) {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return { first, last: rest.join(" ") };
}
export const linkList = (links: string) => links.split(/\s+/).map(l => l.trim()).filter(Boolean);
// The names the user already knows (D49), one per line.
export const MAX_KNOWS = 10;
export const nameList = (names: string) => names.split("\n").map(n => n.trim().replace(/\s+/g, " ")).filter(Boolean);

export const INPUT_STEPS: DialogueStep[] = [
  // First and last name, asked apart so we know who you are; together they make Profile.name.
  { id: "first", validate: (v, all) => {
    if (!v.trim()) return "Add your first name to go on.";
    if (joinName(v, all.last ?? "").length > LIMITS.name) return `Keep your name under ${LIMITS.name} characters.`;
    return null;
  } },
  { id: "last", validate: (v, all) => {
    if (!v.trim()) return "Add your last name to go on.";
    if (joinName(all.first ?? "", v).length > LIMITS.name) return `Keep your name under ${LIMITS.name} characters.`;
    return null;
  } },
  { id: "about", optional: true, validate: v => v.length > LIMITS.about ? `Keep this under ${LIMITS.about} characters.` : null },
  { id: "goal", validate: v => {
    const g = v.trim();
    if (g.length < 5) return "Your goal needs at least 5 characters.";
    if (g.length > LIMITS.goal) return `Keep the goal under ${LIMITS.goal} characters.`;
    return null;
  } },
  { id: "links", optional: true, validate: v => {
    const list = linkList(v);
    return list.length > 5 || !list.every(isUrl) ? "Up to 5 links, each starting with https://" : null;
  } },
  // "Anyone you already know in this world?" (D49): full names, searched against each target's world.
  { id: "knows", optional: true, validate: v => {
    const list = nameList(v);
    if (list.length > MAX_KNOWS) return `Up to ${MAX_KNOWS} names.`;
    if (list.some(n => n.length < 3 || n.length > LIMITS.knowName)) return `Each name between 3 and ${LIMITS.knowName} characters.`;
    return null;
  } },
];

// ---- Free-text answers that map onto a choice ----

// "Do you know Maya?" answered in words. 3 = know well, 2 = know a bit, null = can't tell.
export function parseCloseness(text: string): 2 | 3 | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/^1$|\b(well|very|close|closely|best|good friends?|great|a lot|really)\b/.test(t)) return 3;
  if (/^2$|\b(a bit|bit|little|kind of|kinda|sort of|sorta|once|met|somewhat|barely|a few)\b/.test(t)) return 2;
  if (/^(yes|yeah|yep|yup|sure|i do)\b/.test(t)) return 2;
  return null;
}

// The bridge's vouch, answered in words.
export function parseVouch(text: string): VouchLevel | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  if (/\b(not now|no|nope|pass|rather not|can'?t|cannot|busy|later)\b/.test(t) && !/\bno problem\b/.test(t)) return "not_now";
  if (/\b(advice|tips?|suggest)\b/.test(t)) return "advice";
  if (/\b(mention|use my name|name[- ]drop|say i sent)\b/.test(t)) return "mention";
  if (/\b(intro|introduce|connect|yes|sure|happy to|of course|absolutely)\b/.test(t)) return "intro";
  return null;
}
