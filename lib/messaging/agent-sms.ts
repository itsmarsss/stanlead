// Texting StanLead is the chat agent (D66): the same chatTurn and tools as /chat and the extension
// (D55), so a text is read by the model, not by a fixed step machine ("Hey stanlead" was stored as
// a goal). STOP / START / HELP are answered before this (pingram.ts). One turn per text, one at a
// time per number; the number's last CHAT_HISTORY_MAX turns live in sms_chats. SMS has no browser:
// browse and the LinkedIn tools are left out, and cards are texted as plain text.
import { createCard, isCardError } from "../cards";
import { CHAT_HISTORY_MAX, chatTurn, type Card, type ChatCtx, type ChatDeps, type ChatEvent, type ToolDef } from "../chat";
import { defaultDeps, TOOLS } from "../chat-tools";
import { loadConversation, loadSmsChat, saveConversation, saveSmsChat, type SmsTurn } from "../db";
import { getEnv } from "../env";
import { ownerKeyFor } from "../memory";
import { profileOf } from "../owners";
import "../runner";   // registers the SQLite run loader
import { splitText } from "./text";
import type { Transport } from "./transport";

export type AgentSmsDeps = {
  send(to: string, text: string): Promise<void>;
  tools: ToolDef[];
  chat: Pick<ChatDeps, "startRun" | "now"> & Partial<ChatDeps>;
  /** A Path Card link for a path (creates the card), or undefined. */
  cardUrl(runId: string, pathId: string): string | undefined;
  /** How long one turn may take before it is stopped. */
  turnMs: number;
};

export const SMS_TURN_MS = 12 * 60_000;
export const SMS_FALLBACK = "Sorry, I hit a problem answering that. Try again in a minute.";
const PEOPLE_LINES = 5, PATH_LINES = 3;

// Tools that take a minute or more: the texter gets an ack first, then the result.
export const SLOW_ACK: Record<string, string> = {
  start_run: "On it — finding the people who can say yes. This takes a few minutes; I'll text you when it's done.",
  find_paths: "On it — ranking your warm paths and writing the messages. About a minute.",
  go_deeper: "Looking one step further out. About a minute.",
  web_leads: "On it — searching the web for the right people.",
  scout_refresh: "Checking your people for news. About a minute.",
};

// Browser-only tools (they go through ctx.client); SMS has no browser.
const NO_BROWSER = new Set(["browse"]);
export const smsTools = (tools: ToolDef[]): ToolDef[] => tools.filter(t => !t.linkedin && !NO_BROWSER.has(t.name));

// ---- Cards as plain text (pure) ----

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

export function cardText(c: Card, cardUrl?: (runId: string, pathId: string) => string | undefined): string {
  switch (c.kind) {
    case "person": {
      const head = c.role ?? c.org;
      return `${c.name}${head ? ` — ${clip(head, 80)}` : ""}${c.why ? ` (${clip(c.why, 100)})` : ""}`;
    }
    case "path": {
      const url = cardUrl?.(c.runId, c.pathId);
      return `${c.nodes.join(" → ")}${url ? `\nPath Card: ${url}` : ""}`;
    }
    case "messages": return c.items.map(i => `${i.label}:\n${i.text}`).join("\n\n");
    case "nudge": return `${c.name}: ${clip(c.text, 120)}`;
  }
}

/** The reply and the turn's cards as one text (people and paths capped). Pure. */
export function renderTurn(reply: string, cards: Card[], cardUrl?: (runId: string, pathId: string) => string | undefined): string {
  const people = cards.filter(c => c.kind === "person").slice(0, PEOPLE_LINES);
  const paths = cards.filter(c => c.kind === "path").slice(0, PATH_LINES);
  const rest = cards.filter(c => c.kind === "messages" || c.kind === "nudge");
  const blocks = [reply.trim()];
  if (people.length) blocks.push(people.map(c => `• ${cardText(c)}`).join("\n"));
  if (paths.length) blocks.push(paths.map(c => cardText(c, cardUrl)).join("\n"));
  for (const c of rest) blocks.push(cardText(c));
  return blocks.filter(Boolean).join("\n\n");
}

// ---- One text → one turn ----

const g = globalThis as { __smsAgentQueues?: Map<string, Promise<void>>; __smsAgentOn?: boolean };
const queues: Map<string, Promise<void>> = (g.__smsAgentQueues ??= new Map());

async function say(d: Pick<AgentSmsDeps, "send">, to: string, text: string) {
  for (const part of splitText(text)) await d.send(to, part);
}

/** One sender's texts run one at a time, in order. Resolves when this text's turn is done. */
export function handleAgentText(d: AgentSmsDeps, from: string, text: string): Promise<void> {
  const next = (queues.get(from) ?? Promise.resolve()).then(() => turn(d, from, text.trim())).catch((err: unknown) => {
    console.error(`sms agent: ${err instanceof Error ? err.message : String(err)}`);
  });
  queues.set(from, next);
  return next;
}

async function turn(d: AgentSmsDeps, from: string, message: string) {
  if (!message) return;
  const ownerKey = ownerKeyFor({ handle: from });
  if (!ownerKey) return say(d, from, SMS_FALLBACK);
  const history = loadSmsChat(from).slice(-CHAT_HISTORY_MAX);
  const legacy = loadConversation(from);
  const prof = profileOf(ownerKey);   // D67: the same identity she signs in with on the web
  const name = prof.name ?? (legacy?.profile?.name && legacy.profile.name !== "You" ? legacy.profile.name : undefined);

  let acked = false;
  const ack = async (tool: string) => {
    if (acked || !SLOW_ACK[tool]) return;
    acked = true;
    await say(d, from, SLOW_ACK[tool]).catch(() => {});
  };
  const tools = smsTools(d.tools).map(t => (SLOW_ACK[t.name]
    ? { ...t, run: async (c: ChatCtx, a: never) => { await ack(t.name); return t.run(c, a); } }
    : t));

  let reply = "";
  const cards: Card[] = [];
  const signal = AbortSignal.timeout(d.turnMs);
  const ctx: ChatCtx = {
    ownerKey, links: prof.links, ...(name ? { name } : {}), linkedin: false, sms: true, signal,
    emit: (e: ChatEvent) => {
      if (e.type === "card") cards.push(e.card);
      else if (e.type === "reply") reply = e.text;
      else if (e.type === "error") reply = e.message;
    },
    client: async () => ({ ok: false, error: "Not available over text: there's no browser. Tell the user to use the web app or extension for that." }),
    deps: {
      ...d.chat,
      // A run started by text is this number's run, so a vouch on its Path Card texts them (textVouch).
      startRun: async (body, key) => {
        const h = await d.chat.startRun(body, key);
        if (h) saveConversation({ handle: from, state: "done", runId: h.snap.id, profile: h.snap.profile, goal: h.snap.goal, updatedAt: Date.now() });
        return h;
      },
    },
  };
  try {
    await chatTurn(ctx, { message, history }, tools);
  } catch (err) {
    console.error(`sms agent: ${err instanceof Error ? err.message : String(err)}`);
  }
  const out = renderTurn(reply || (cards.length ? "Here's what I found." : SMS_FALLBACK), cards, d.cardUrl);
  saveSmsChat(from, [...history, { role: "user", text: message.slice(0, 2000) }, { role: "assistant", text: out.slice(0, 4000) }].slice(-CHAT_HISTORY_MAX) as SmsTurn[]);
  await say(d, from, out);
}

// ---- Wiring ----

export function agentSmsDeps(t: Transport): AgentSmsDeps {
  const base = getEnv().PUBLIC_BASE_URL;
  return {
    send: (to, text) => t.send(to, text),
    tools: TOOLS,
    chat: defaultDeps,
    cardUrl: (runId, pathId) => {
      const card = createCard(runId, pathId, base);
      return isCardError(card) ? undefined : card.bridgeUrl;
    },
    turnMs: SMS_TURN_MS,
  };
}

/** Hooks the agent to the transport once per process. Inbound never waits for the turn. */
export function startSmsAgent(t: Transport) {
  if (g.__smsAgentOn) return;
  g.__smsAgentOn = true;
  const d = agentSmsDeps(t);
  t.onInbound(async (from, text) => { void handleAgentText(d, from, text); });
}

export function resetSmsAgentForTests() { queues.clear(); g.__smsAgentOn = undefined; }
