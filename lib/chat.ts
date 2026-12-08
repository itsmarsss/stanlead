// The chat (D55): StanLead as a conversation in the browser side panel. One user message is one
// turn: the strong model picks one tool at a time (at most MAX_TOOL_CALLS), StanLead runs it, and
// the model sees the result and picks again, until it replies. Server tools run here
// (lib/chat-tools.ts); client tools (browse, the LinkedIn reads) go to the extension as a
// `client_tool` event and come back through POST /api/chat/tool-result. The model never writes a
// card: people, paths and messages reach the user as cards built from tool results, each with its
// source (rule 1). The contract is in dev/docs/04-api-and-events.md § Chat.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { listPeople } from "./crm";
import { listRunsByOwner } from "./db";
import { llm } from "./llm";
import { chatPrompt, type ChatInput, type ChatToolSpec } from "./prompts/chat";
import type { RunHandle } from "./registry";
import type { RunRequest } from "./schemas";
import type { Step } from "./steps/types";

// ---- Contract ----

export const MAX_TOOL_CALLS = 8;
export const CHAT_HISTORY_MAX = 20;
export const CHAT_BODY_BYTES = 128 * 1024;
/** How long a client tool may take (a LinkedIn mutuals pass pages through up to 10 result pages). */
export const CLIENT_TOOL_MS = 5 * 60_000;
/** The most of one tool result the model sees. */
export const RESULT_CHARS = 3_500;
/** Runs the model sees by goal (newest of each goal first). */
export const RECENT_RUNS = 5;

export const ChatBody = z.object({
  owner: z.string().max(300).optional(),   // ignored (D67): the session is the owner
  name: z.string().trim().max(100).optional(),
  chatId: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) }).strict()).max(CHAT_HISTORY_MAX).default([]),
  linkedin: z.boolean().default(false),
}).strict();
export type ChatBody = z.infer<typeof ChatBody>;

export const ToolResultBody = z.object({
  owner: z.string().max(300).optional(),   // ignored (D67): the session is the owner
  callId: z.string().trim().min(1).max(80),
  ok: z.boolean(),
  result: z.record(z.unknown()).optional(),
  error: z.string().max(1000).optional(),
}).strict();

export type PersonAction = "save" | "know_well" | "know_bit" | "dismiss";
export type PersonCard = {
  kind: "person"; id: string; name: string; role?: string; org?: string; why?: string; quote?: string;
  sourceUrl?: string; sourceLabel?: string; runId?: string; personId?: string; personKey?: string;
  status?: "lead" | "target" | "near" | "known" | "saved"; actions: PersonAction[];
  /** Their photo (a LinkedIn photo her browser read, D62, or a page's): loaded by her browser, initials when it fails. */
  photoUrl?: string;
};
export type PathCard = { kind: "path"; id: string; runId: string; pathId: string; nodes: string[]; receipt: string; receiptUrl?: string; why?: string; own?: boolean };
export type MessagesCard = { kind: "messages"; id: string; runId: string; pathId: string; items: { label: string; text: string }[] };
export type NudgeCard = { kind: "nudge"; id: string; name: string; text: string; url: string };
export type Card = PersonCard | PathCard | MessagesCard | NudgeCard;

export type ClientTool = "browse" | "linkedin_mutuals" | "linkedin_sync_connections";
export type ChatEvent =
  | { type: "turn"; turnId: string }
  | { type: "progress"; text: string }
  | { type: "say"; text: string }
  | { type: "client_tool"; callId: string; tool: ClientTool; args: Record<string, unknown> }
  | { type: "card"; card: Card }
  | { type: "reply"; text: string; suggestions?: string[] }
  | { type: "error"; message: string }
  | { type: "done" };

// ---- Context and tools ----

/** The runner seams, so the tool wiring is tested on a fake world (lib/chat.test.ts). */
export type ChatDeps = {
  startRun(body: RunRequest, ownerKey: string): Promise<RunHandle | null>;
  phase2Steps?: Step[];
  deeperAfter?: Step[];
  now(): number;
};

export type ChatCtx = {
  ownerKey: string;
  /** The links on her phone identity (D67), a run's `links` when she starts one from the chat. */
  links: string[];
  name?: string;
  linkedin: boolean;
  /** D66: the turn came in as a text message (lib/messaging/agent-sms.ts). */
  sms?: boolean;
  signal: AbortSignal;
  emit(e: ChatEvent): void;
  /** Runs a client tool in the user's browser and waits for its result. */
  client(tool: ClientTool, args: Record<string, unknown>): Promise<ClientResult>;
  deps: ChatDeps;
};

export type ClientResult = { ok: true; result: Record<string, unknown> } | { ok: false; error: string };

export type ToolDef = {
  name: string;
  /** The signature the model sees, e.g. `goal, links?, knows?`. */
  sig: string;
  does: string;
  args: z.ZodTypeAny;
  /** Only offered (and only run) when the user turned on "Use my LinkedIn too" (D54). */
  linkedin?: boolean;
  run(ctx: ChatCtx, args: never): Promise<unknown>;
};

/** A tool's answer the model reads: an error says what went wrong in words. */
export class ToolError extends Error {}

export const toolSpecs = (tools: ToolDef[], linkedin: boolean): ChatToolSpec[] =>
  tools.filter(t => linkedin || !t.linkedin).map(t => ({ name: t.name, args: t.sig, does: t.does }));

export type ParsedCall = { ok: true; tool: ToolDef; args: unknown } | { ok: false; error: string };

/**
 * The model's tool call, checked: a tool that exists, offered to this user (the LinkedIn tools only
 * with LinkedIn on), with arguments its schema accepts. Pure.
 */
export function parseToolCall(tools: ToolDef[], name: string, args: unknown, linkedin: boolean): ParsedCall {
  const tool = tools.find(t => t.name === name);
  if (!tool) return { ok: false, error: `There is no tool named ${name}` };
  if (tool.linkedin && !linkedin) return { ok: false, error: `${name} needs LinkedIn, and the user hasn't turned on "Use my LinkedIn too". Tell them it's in the menu; don't retry.` };
  const v = tool.args.safeParse(args ?? {});
  if (!v.success) return { ok: false, error: `Bad arguments for ${name}: ${v.error.issues.slice(0, 3).map(i => `${i.path.join(".") || "args"} ${i.message}`).join("; ")}` };
  return { ok: true, tool, args: v.data };
}

/** A tool result as the model reads it: JSON, cut at RESULT_CHARS. Pure. */
export function compactResult(r: unknown): string {
  const s = typeof r === "string" ? r : JSON.stringify(r);
  return s.length > RESULT_CHARS ? `${s.slice(0, RESULT_CHARS)}…(cut)` : s;
}

const canon = (x: unknown) => JSON.stringify(x, (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));

// ---- The turn ----

const FALLBACK = "I couldn't finish that just now. Try asking again in a moment.";

/**
 * One user message → tool calls → one reply, streamed through ctx.emit. Ends with `done` unless
 * the user stopped it (the signal), when it just ends. Never throws for a tool's failure: the
 * model reads the error and decides.
 */
export async function chatTurn(ctx: ChatCtx, body: Pick<ChatBody, "message" | "history">, tools: ToolDef[]): Promise<void> {
  ctx.emit({ type: "turn", turnId: `t_${randomBytes(5).toString("hex")}` });
  const steps: ChatInput["steps"] = [];
  const context = owned(ctx.ownerKey);
  let cards = 0;
  const emit = ctx.emit;
  const counted: ChatCtx = { ...ctx, emit: e => { if (e.type === "card") cards++; emit(e); } };
  for (let calls = 0; ; ) {
    if (ctx.signal.aborted) return;
    const left = MAX_TOOL_CALLS - calls;
    const move = await llm({
      tier: "strong", tag: "chat", temperature: 0, maxTokens: 900, signal: ctx.signal, schema: chatPrompt.schema,
      prompt: chatPrompt.build({
        name: ctx.name, today: new Date(ctx.deps.now()).toISOString().slice(0, 10), linkedin: ctx.linkedin, ...(ctx.sms ? { sms: true } : {}),
        tools: left > 0 ? toolSpecs(tools, ctx.linkedin) : [], ...context,
        history: body.history.slice(-CHAT_HISTORY_MAX), message: body.message, steps, callsLeft: left,
      }),
    }).catch(err => { if (!ctx.signal.aborted) console.error("[chat]", (err as Error).message); return null; });
    if (ctx.signal.aborted) return;
    if (!move) { emit({ type: "reply", text: cards ? "Here's what I found so far." : FALLBACK }); break; }
    if (move.action === "reply") {
      emit({ type: "reply", text: move.text.trim(), ...(move.suggestions?.length ? { suggestions: move.suggestions } : {}) });
      break;
    }
    if (left <= 0) { emit({ type: "reply", text: cards ? "Here's what I found so far." : FALLBACK }); break; }
    calls++;
    const parsed = parseToolCall(tools, move.tool, move.args, ctx.linkedin);
    const args = parsed.ok ? parsed.args : move.args ?? {};
    if (steps.some(s => s.tool === move.tool && canon(s.args) === canon(args))) {
      steps.push({ tool: move.tool, args, result: compactResult({ error: "You already made this exact call this turn; use its result above." }) });
      continue;
    }
    if (!parsed.ok) { steps.push({ tool: move.tool, args, result: compactResult({ error: parsed.error }) }); continue; }
    if (move.say) emit({ type: "progress", text: move.say });
    let result: unknown;
    try {
      result = await (parsed.tool.run as (c: ChatCtx, a: unknown) => Promise<unknown>)(counted, parsed.args);
    } catch (err) {
      if (ctx.signal.aborted) return;
      if (!(err instanceof ToolError)) console.error(`[chat] ${move.tool}:`, (err as Error).message);
      result = { error: err instanceof ToolError ? err.message : `${move.tool} failed: ${(err as Error).message}` };
    }
    steps.push({ tool: move.tool, args: parsed.args, result: compactResult(result) });
  }
  emit({ type: "done" });
}

/** What the model knows about this owner before any tool: newest runs, network size. */
function owned(ownerKey: string): Pick<ChatInput, "runs" | "network"> {
  const seen = new Set<string>();
  const runs = listRunsByOwner(ownerKey, 12).filter(s => !seen.has(s.goal.toLowerCase()) && !!seen.add(s.goal.toLowerCase())).slice(0, RECENT_RUNS).map(s => ({
    runId: s.id, goal: s.goal, status: s.status, targets: s.targets.slice(0, 5).map(t => t.person.org ? `${t.person.name} (${t.person.org})` : t.person.name),
  }));
  const people = listPeople(ownerKey);
  const week = Date.now() - 7 * 86_400_000;
  return { runs, network: { people: people.filter(p => !p.suggested).length, nudges: people.reduce((n, p) => n + p.nudges.filter(x => x.at >= week).length, 0) } };
}

// ---- Client tools: the extension runs them and posts the result back ----

type Pending = { ownerKey: string; resolve(r: ClientResult): void };
const g = globalThis as { __stanleadChatCalls?: Map<string, Pending> };
const pending: Map<string, Pending> = (g.__stanleadChatCalls ??= new Map());

/**
 * Sends a client_tool event and waits for POST /api/chat/tool-result with its callId (from the
 * same owner), the timeout, or the turn's end. In-memory: the app is one process (D18).
 */
export function awaitClient(ownerKey: string, emit: (e: ChatEvent) => void, signal: AbortSignal, tool: ClientTool, args: Record<string, unknown>, timeoutMs = CLIENT_TOOL_MS): Promise<ClientResult> {
  const callId = `c_${randomBytes(8).toString("hex")}`;
  return new Promise(resolve => {
    const done = (r: ClientResult) => { clearTimeout(timer); signal.removeEventListener("abort", onAbort); pending.delete(callId); resolve(r); };
    const onAbort = () => done({ ok: false, error: "The user stopped this." });
    const timer = setTimeout(() => done({ ok: false, error: `The browser didn't finish ${tool} in time.` }), timeoutMs);
    signal.addEventListener("abort", onAbort, { once: true });
    pending.set(callId, { ownerKey, resolve: done });
    emit({ type: "client_tool", callId, tool, args });
  });
}

/** Settles a waiting client tool. False when no call with that id is waiting for this owner. */
export function settleClient(ownerKey: string, callId: string, r: ClientResult): boolean {
  const p = pending.get(callId);
  if (!p || p.ownerKey !== ownerKey) return false;
  p.resolve(r);
  return true;
}

export const pendingClientCalls = () => pending.size;
