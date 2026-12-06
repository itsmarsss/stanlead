// The chat's pure parts (D55), tested in Node: the safe text formatter, the history the server
// sees, how events change the conversation, and what is stored.
import type { Card, ChatEvent, HistoryItem, Item } from "./types";

export const HISTORY_MAX = 20;
export const HISTORY_TEXT_MAX = 4_000;
export const STORE_MAX = 150;
export const MESSAGE_MAX = 2_000;
export const chatKey = (owner: string) => `chat:${owner.trim().toLowerCase()}`;

export const SUGGESTIONS = [
  "Find casting producers at MrBeast",
  "Who do I know at Shopify?",
  "Get me a 20-minute chat with a PM at Shopify",
  "Check mutuals for my targets",
  "What changed in my network this week?",
];

// ---- Text: **bold**, line breaks and bare http(s) links, as tokens; the view builds DOM from them ----

export type Token = { t: "text"; s: string } | { t: "bold"; s: string } | { t: "link"; s: string; href: string } | { t: "br" };

const LINK = /https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/g;

function linkify(s: string, bold: boolean, out: Token[]) {
  let at = 0;
  for (const m of s.matchAll(LINK)) {
    if (m.index! > at) out.push({ t: bold ? "bold" : "text", s: s.slice(at, m.index) });
    out.push({ t: "link", s: m[0], href: m[0] });
    at = m.index! + m[0].length;
  }
  if (at < s.length) out.push({ t: bold ? "bold" : "text", s: s.slice(at) });
}

/** Server text → tokens. Never HTML: every token becomes a text node or an <a> with a checked href. */
export function formatText(text: string): Token[] {
  const out: Token[] = [];
  text.replace(/\r\n/g, "\n").split("\n").forEach((line, i) => {
    if (i > 0) out.push({ t: "br" });
    const parts = line.split(/\*\*(.+?)\*\*/g);   // odd indexes were inside **…**
    parts.forEach((p, j) => { if (p) linkify(p, j % 2 === 1, out); });
  });
  return out;
}

/** A link from the server is opened only when it's http(s). */
export const safeHref = (u?: string) => { try { const x = new URL(u ?? ""); return x.protocol === "https:" || x.protocol === "http:" ? x.href : undefined; } catch { return undefined; } };

// ---- What the server sees of the conversation ----

/** One line per card, so "tap the second one" has something to point at (ids included). */
export function cardLine(c: Card): string {
  switch (c.kind) {
    case "person": return `[person] ${c.name}${c.role ? `, ${c.role}` : ""}${c.org ? ` at ${c.org}` : ""}${c.runId && c.personId ? ` (runId ${c.runId}, personId ${c.personId})` : c.personKey ? ` (personKey ${c.personKey})` : ""}`;
    case "path": return `[path] ${c.nodes.join(" → ")} (runId ${c.runId}, pathId ${c.pathId})`;
    case "messages": return `[messages] for path ${c.pathId}`;
    case "nudge": return `[nudge] ${c.text}`;
  }
}

/**
 * The last HISTORY_MAX user and assistant turns, oldest first, each ≤ HISTORY_TEXT_MAX. Cards and
 * interim lines fold into the assistant text before them; working rows, errors and permission
 * prompts aren't sent.
 */
export function historyForServer(items: Item[]): HistoryItem[] {
  const out: HistoryItem[] = [];
  const add = (role: HistoryItem["role"], text: string) => {
    const last = out.at(-1);
    if (role === "assistant" && last?.role === "assistant") last.text = `${last.text}\n${text}`;
    else out.push({ role, text });
  };
  for (const it of items) {
    if (it.kind === "user") add("user", it.text);
    else if (it.kind === "assistant") add("assistant", it.text);
    else if (it.kind === "card") add("assistant", cardLine(it.card) + (it.done ? ` · ${it.done}` : ""));
  }
  return out.slice(-HISTORY_MAX).map(h => ({ role: h.role, text: h.text.length > HISTORY_TEXT_MAX ? h.text.slice(-HISTORY_TEXT_MAX) : h.text }));
}

// ---- Events → conversation ----

let n = 0;
export const newId = (p = "i") => `${p}_${Date.now().toString(36)}_${(n++).toString(36)}`;

/**
 * Applies one server event to the conversation. `work` is the id of this turn's working row
 * (created on the first progress line). Returns the new list; never mutates.
 */
export function applyEvent(items: Item[], e: ChatEvent, work: string): Item[] {
  switch (e.type) {
    case "progress": {
      const i = items.findIndex(x => x.id === work);
      if (i < 0) return [...items, { id: work, kind: "work", steps: [e.text], state: "working" }];
      const w = items[i] as Extract<Item, { kind: "work" }>;
      if (w.steps.at(-1) === e.text) return items;
      return items.map((x, j) => (j === i ? { ...w, steps: [...w.steps, e.text].slice(-40) } : x));
    }
    case "say": return [...items, { id: newId("a"), kind: "assistant", text: e.text }];
    case "card": return [...items, { id: newId("c"), kind: "card", card: e.card }];
    case "reply": return [...finish(items, work, "done"), { id: newId("a"), kind: "assistant", text: e.text, ...(e.suggestions?.length ? { suggestions: e.suggestions.slice(0, 4) } : {}) }];
    case "error": return [...finish(items, work, "error"), { id: newId("e"), kind: "error", text: e.message }];
    case "done": return finish(items, work, "done");
    default: return items;
  }
}

/** Ends this turn's working row (if any and still working). */
export function finish(items: Item[], work: string, state: "done" | "stopped" | "error"): Item[] {
  return items.map(x => (x.id === work && x.kind === "work" && x.state === "working" ? { ...x, state } : x));
}

/** The collapsed working row's label. */
export function workLabel(w: Extract<Item, { kind: "work" }>): string {
  const k = w.steps.length;
  if (w.state === "working") return w.steps.at(-1) ?? "Working…";
  if (w.state === "stopped") return `Stopped · ${k} step${k === 1 ? "" : "s"}`;
  if (w.state === "error") return `Stopped on an error · ${k} step${k === 1 ? "" : "s"}`;
  return `Done · ${k} step${k === 1 ? "" : "s"}`;
}

/** What is stored: the newest STORE_MAX rows, any working row marked stopped (the panel closed). */
export function forStorage(items: Item[]): Item[] {
  return items.slice(-STORE_MAX).map(x => (x.kind === "work" && x.state === "working" ? { ...x, state: "stopped" as const } : x));
}

/** Reads a stored conversation back, dropping anything malformed. */
export function fromStorage(v: unknown): Item[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Item => !!x && typeof x === "object" && typeof (x as Item).id === "string"
    && ["user", "assistant", "work", "card", "error", "perm"].includes((x as Item).kind)).slice(-STORE_MAX);
}

/** "Good morning" etc. by local hour (the server says it too; this is the fallback). */
export const greeting = (hour: number) => (hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
