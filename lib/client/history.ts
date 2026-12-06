// What you typed before, kept on this device (localStorage, every access wrapped): your last few
// goals and the people you said you know. The input dialogue offers them back as one-tap chips,
// newest first. Pure helpers plus a thin load/save, so the merge rules are unit-tested.

export type InputHistory = { goals: string[]; names: string[] };

const KEY = "stanlead.history";
export const PROFILE_KEY = "bridge.profile";        // the remembered profile (GoalInput)
export const MAX_GOALS = 5;
export const MAX_NAMES = 12;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Newest first, case-insensitive duplicates dropped (the newer spelling wins), capped.
function front(list: string[], add: string[], max: number): string[] {
  const out: string[] = [];
  for (const v of [...add, ...list].map(s => s.trim()).filter(Boolean)) {
    if (!out.some(o => same(o, v))) out.push(v);
  }
  return out.slice(0, max);
}

export function addToHistory(h: InputHistory, goal: string, names: string[]): InputHistory {
  return { goals: front(h.goals, [goal], MAX_GOALS), names: front(h.names, [...names].reverse(), MAX_NAMES) };
}

// The chips to offer: history entries that aren't already the current value(s).
export function offer(list: string[], current: string[], max: number): string[] {
  return list.filter(v => !current.some(c => same(c, v))).slice(0, max);
}

export function loadHistory(): InputHistory {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<InputHistory> | null;
    const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []);
    return { goals: strings(raw?.goals).slice(0, MAX_GOALS), names: strings(raw?.names).slice(0, MAX_NAMES) };
  } catch { return { goals: [], names: [] }; }
}

export function rememberInputs(goal: string, names: string[]) {
  try { window.localStorage.setItem(KEY, JSON.stringify(addToHistory(loadHistory(), goal, names))); } catch {}
}

// Start fresh: everything the input remembers about you on this device (your profile and recent
// goals and names). The theme and the chat's owner id stay.
export function hasSaved(): boolean {
  try { return !!(window.localStorage.getItem(KEY) || window.localStorage.getItem(PROFILE_KEY)); } catch { return false; }
}
export function forgetInputs() {
  try { window.localStorage.removeItem(KEY); window.localStorage.removeItem(PROFILE_KEY); } catch {}
}
