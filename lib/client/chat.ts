// The web chat's pure parts (/chat, D55 in the web app): the wire types, the safe text formatter,
// the history the server sees, how events change the conversation, what is stored, and what the
// page does with a client tool. Mirrors extension/src/chat/model.ts (the extension builds on its
// own and can't share this file); the web adds the "install" row and the Path Card link.
import type { Card, ChatEvent, ClientTool, NudgeCard, PersonAction, PersonCard } from "../chat";

export type { Card, ChatEvent, ClientTool, MessagesCard, NudgeCard, PathCard, PersonAction, PersonCard } from "../chat";

export const HISTORY_MAX = 20;
export const HISTORY_TEXT_MAX = 4_000;
export const STORE_MAX = 150;
export const MESSAGE_MAX = 2_000;

/** localStorage keys: the owner link, and one conversation per owner. */
export const OWNER_KEY = "stanlead.chat.owner";
export const chatKey = (owner: string) => `stanlead.chat:${owner.trim().toLowerCase()}`;

export const SUGGESTIONS = [
  "Find casting producers at MrBeast",
  "Who do I know at Shopify?",
  "Get me a 20-minute chat with a PM at Shopify",
  "Check mutuals for my targets",
  "What changed in my network this week?",
];

export interface HistoryItem { role: "user" | "assistant"; text: string }
export interface Hello { text: string; cards: NudgeCard[]; suggestions: string[] }

/** One row of the conversation, as the page shows and stores it. */
export type Item =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "assistant"; text: string; suggestions?: string[]; hello?: string }
  | { id: string; kind: "work"; steps: string[]; state: "working" | "done" | "stopped" | "error" }
  | { id: string; kind: "card"; card: Card; done?: string; error?: string; copied?: number; cardUrl?: string }
  | { id: string; kind: "error"; text: string }
  | { id: string; kind: "install"; tool: ClientTool };
export type CardItem = Extract<Item, { kind: "card" }>;
export type WorkItem = Extract<Item, { kind: "work" }>;

// ---- The owner: the link the extension calls "Your StanLead link" ----

/**
 * The owner as typed, cleaned, or null when StanLead wouldn't accept it (lib/memory.ts
 * ownerKeyForClaim: a link with a dotted host, an email or a phone number). The server checks again.
 */
export function cleanOwner(raw: string): string | null {
  const o = raw.trim();
  if (!o || o.length > 300) return null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o) || /^\+?[\d\s().-]{7,20}$/.test(o)) return o;
  const link = /^https?:\/\//i.test(o) ? o : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(o) ? `https://${o}` : null;
  if (!link) return null;
  try { return new URL(link).hostname.includes(".") ? link : null; } catch { return null; }
}

// ---- Text: **bold**, line breaks and bare http(s) links, as tokens (never HTML) ----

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

export function formatText(text: string): Token[] {
  const out: Token[] = [];
  text.replace(/\r\n/g, "\n").split("\n").forEach((line, i) => {
    if (i > 0) out.push({ t: "br" });
    line.split(/\*\*(.+?)\*\*/g).forEach((p, j) => { if (p) linkify(p, j % 2 === 1, out); });
  });
  return out;
}

/** A link from the server is opened only when it's http(s). */
export const safeHref = (u?: string) => { try { const x = new URL(u ?? ""); return x.protocol === "https:" || x.protocol === "http:" ? x.href : undefined; } catch { return undefined; } };
export const hostOf = (u?: string) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : ""; } catch { return ""; } };
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]!.toUpperCase()).join("");

// ---- What the server sees of the conversation ----

export function cardLine(c: Card): string {
  switch (c.kind) {
    case "person": return `[person] ${c.name}${c.role ? `, ${c.role}` : ""}${c.org ? ` at ${c.org}` : ""}${c.runId && c.personId ? ` (runId ${c.runId}, personId ${c.personId})` : c.personKey ? ` (personKey ${c.personKey})` : ""}`;
    case "path": return `[path] ${c.nodes.join(" → ")} (runId ${c.runId}, pathId ${c.pathId})`;
    case "messages": return `[messages] for path ${c.pathId}`;
    case "nudge": return `[nudge] ${c.text}`;
  }
}

/** The last HISTORY_MAX user and assistant turns, oldest first; cards fold into the assistant text. */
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

/** Applies one server event; `work` is this turn's working row id. Never mutates. */
export function applyEvent(items: Item[], e: ChatEvent, work: string): Item[] {
  switch (e.type) {
    case "progress": {
      const i = items.findIndex(x => x.id === work);
      if (i < 0) return [...items, { id: work, kind: "work", steps: [e.text], state: "working" }];
      const w = items[i] as WorkItem;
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

export function finish(items: Item[], work: string, state: "done" | "stopped" | "error"): Item[] {
  return items.map(x => (x.id === work && x.kind === "work" && x.state === "working" ? { ...x, state } : x));
}

export function workLabel(w: WorkItem): string {
  const k = w.steps.length;
  const steps = `${k} step${k === 1 ? "" : "s"}`;
  if (w.state === "working") return w.steps.at(-1) ?? "Working…";
  if (w.state === "stopped") return `Stopped · ${steps}`;
  if (w.state === "error") return `Stopped on an error · ${steps}`;
  return `Done · ${steps}`;
}

/** Incremental SSE parsing: feed it text chunks, it calls back with each `data:` payload's JSON. */
export function sseFeed(onEvent: (e: ChatEvent) => void): (chunk: string) => void {
  let buf = "";
  return chunk => {
    buf += chunk.replace(/\r\n/g, "\n");
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = block.split("\n").filter(l => l.startsWith("data:")).map(l => l.slice(5).replace(/^ /, "")).join("\n");
      if (!data) continue;   // `: ping` comments
      try {
        const e = JSON.parse(data) as ChatEvent;
        if (e && typeof e === "object" && typeof e.type === "string") onEvent(e);
      } catch { /* not ours */ }
    }
  };
}

// ---- Storage ----

/** What is stored: the newest STORE_MAX rows, a working row marked stopped (the page closed). */
export function forStorage(items: Item[]): Item[] {
  return items.slice(-STORE_MAX).map(x => (x.kind === "work" && x.state === "working" ? { ...x, state: "stopped" as const } : x));
}

const KINDS = ["user", "assistant", "work", "card", "error", "install"];
export function fromStorage(v: unknown): Item[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Item => !!x && typeof x === "object" && typeof (x as Item).id === "string" && KINDS.includes((x as Item).kind)).slice(-STORE_MAX);
}

/** A stored conversation ({ chatId, items }), read back safely. */
export function readChat(raw: string | null): { chatId: string; items: Item[] } {
  try {
    const v = raw ? JSON.parse(raw) as { chatId?: unknown; items?: unknown } : null;
    return { chatId: typeof v?.chatId === "string" ? v.chatId : newId("chat"), items: fromStorage(v?.items) };
  } catch { return { chatId: newId("chat"), items: [] }; }
}

// ---- Card buttons → POST /api/chat/act ----

export const ACTION_LABEL: Record<PersonAction, string> = { save: "Save", know_well: "Know well", know_bit: "Know a bit", dismiss: "Dismiss" };
export const STATUS_LABEL: Record<NonNullable<PersonCard["status"]>, string> = { lead: "Lead", target: "Target", near: "Near them", known: "You know them", saved: "In your network" };
export const DONE_LABEL: Record<PersonAction, string> = { save: "Saved as someone you want to meet", know_well: "Marked: you know them well", know_bit: "Marked: you know them a bit", dismiss: "Dismissed" };

/** The act body for a person card's button (the extension's rules), or an error in words. */
export function personAct(c: PersonCard, a: PersonAction): Record<string, unknown> | { error: string } {
  if (a === "dismiss") return { act: "dismiss", ...(c.runId ? { runId: c.runId } : {}), ...(c.personId ? { personId: c.personId } : {}), ...(c.personKey ? { personKey: c.personKey } : {}) };
  if (a !== "save" && c.runId && c.personId) return { act: "tap", runId: c.runId, personId: c.personId, closeness: a === "know_well" ? 3 : 2 };
  if (!c.sourceUrl && !c.personKey) return { error: "StanLead has no page for this person to save" };
  return {
    act: "save", person: { name: c.name, ...(c.role ? { headline: c.role } : {}), ...(c.org ? { org: c.org } : {}), url: c.sourceUrl ?? "" },
    ...(c.personKey ? { personKey: c.personKey } : {}),
    ...(a === "save" ? { wantToMeet: true } : { closeness: a === "know_well" ? 3 : 2 }),
  };
}

/** Where a run opens in the app (the results view hydrates ?run=). */
export const runHref = (runId: string) => `/?run=${encodeURIComponent(runId)}`;

// ---- Client tools from the web page ----

/** The extension's content script marks the app's <html> with this attribute when it's installed. */
export const EXTENSION_ATTR = "data-stanlead-extension";
export const extensionPresent = (root?: { hasAttribute(n: string): boolean } | null) => !!root?.hasAttribute(EXTENSION_ATTR);

/** What the user should read when a browser tool can't run here. */
export const NEEDS_EXTENSION = "That needs the StanLead extension: install it to let me browse and check LinkedIn.";

/** The tool result the model reads when the page can't run a client tool. */
export function noExtensionResult(tool: ClientTool, present: boolean): { ok: false; error: string } {
  const why = present
    ? `The StanLead extension is in this browser, but the web app can't hand it ${tool} yet: only the extension's side panel can browse.`
    : `The user is in StanLead's web app, which can't open pages or read LinkedIn (${tool}); that runs in the StanLead extension, which isn't in this browser.`;
  return { ok: false, error: `${why} Don't retry. Tell the user, in these words: "${present ? "That needs the StanLead side panel: open it from the extension's icon to let me browse and check LinkedIn." : NEEDS_EXTENSION}" Then answer with what you can do without browsing.` };
}

/** Adds the install hint once per conversation (after the newest user message, if not already there). */
export function withInstallHint(items: Item[], tool: ClientTool): Item[] {
  const lastUser = items.map(x => x.kind).lastIndexOf("user");
  if (items.slice(lastUser + 1).some(x => x.kind === "install")) return items;
  return [...items, { id: newId("x"), kind: "install", tool }];
}

/** "Good morning" etc. by local hour (the server says it too; this is the fallback). */
export const greeting = (hour: number) => (hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening");
