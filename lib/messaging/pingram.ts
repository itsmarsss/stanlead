// Real SMS through Pingram (D64). Outbound goes through the Pingram SDK's sms.send; inbound
// arrives as a signed SMS_INBOUND webhook on POST /api/sms/pingram, which calls receive(). The
// number is the identity: the conversation engine keys the texter by it (ownerKeyFor resolves a
// number linked to a web identity, D57), so texting StanLead needs no login.
// STOP / START / HELP are answered here, before the engine; an opted-out number is never texted.
import { Pingram } from "pingram";
import { verify, WebhookSignatureError, WebhookTimestampError } from "pingram/webhooks";
import { z } from "zod";
import { isSmsOptedOut } from "../db";
import { getEnv, requireEnv } from "../env";
import { sleep } from "../http";
import { MAX_BODY_BYTES, readUpTo, shapeOf } from "./inbound";
import { splitText } from "./text";
import type { InboundHandler, Transport } from "./transport";

const PART_GAP_MS = 500;   // parts of one long reply, spaced so carriers deliver them in order

// The slice of the SDK StanLead uses, so tests pass a fake (no network).
export type PingramClient = {
  sms: { send(req: { type: string; to: string; message: string }): Promise<unknown> };
};

export type PingramOpts = {
  client: PingramClient;
  type: string;                                 // Pingram notification type
  optedOut?: (handle: string) => boolean;
  partGapMs?: number;
};

export type PingramTransport = Transport & {
  receive(from: string, text: string): Promise<void>;
  /** Sends even to an opted-out number: only for the one STOP confirmation carriers require. */
  sendRaw(to: string, text: string): Promise<void>;
};

/** E.164 ("+15550100123") from what a person or a webhook gives; 10 digits are taken as US/CA. */
export function normalizePhone(raw: string): string | undefined {
  const s = raw.trim();
  if (!/^\+?[\d\s().-]{7,}$/.test(s)) return undefined;
  const d = s.replace(/\D/g, "");
  if (d.length < 7 || d.length > 15) return undefined;
  if (!s.startsWith("+") && d.length === 10) return `+1${d}`;
  return `+${d}`;
}

// Carrier (CTIA) keywords, matched as the whole text. "YES" is left out: it is a normal reply.
const STOP = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"]);
const START = new Set(["START", "UNSTOP", "SUBSCRIBE"]);
const HELP = new Set(["HELP", "INFO"]);

export type Keyword = "stop" | "start" | "help";
export function keywordOf(text: string): Keyword | undefined {
  const k = text.trim().toUpperCase().replace(/[^A-Z]/g, "");
  return STOP.has(k) ? "stop" : START.has(k) ? "start" : HELP.has(k) ? "help" : undefined;
}

export const STOP_REPLY = "StanLead: you're unsubscribed and won't get more texts. Reply START to resubscribe.";
export const START_REPLY = "StanLead: you're subscribed again. Text me a goal to begin. Reply HELP for help, STOP to opt out.";
export const HELP_REPLY = "StanLead: text me a goal and I'll find who can say yes and how to reach them. Msg & data rates may apply. Reply STOP to opt out.";

// Never rethrow the SDK's error: it can carry the request (and so the API key header).
function sendError(err: unknown): Error {
  const status = (err as { response?: { status?: number } })?.response?.status;
  return new Error(`Pingram send failed (${status ? `HTTP ${status}` : err instanceof Error ? err.name : "error"})`);
}

export function createPingram(opts: PingramOpts): PingramTransport {
  const handlers: InboundHandler[] = [];
  const gap = opts.partGapMs ?? PART_GAP_MS;

  const sendOne = async (to: string, message: string) => {
    let res: unknown;
    try { res = await opts.client.sms.send({ type: opts.type, to, message }); } catch (err) { throw sendError(err); }
    // A 200 can still carry { trackingId, error: { code, message } }.
    const code = (res as { error?: { code?: unknown } } | undefined)?.error?.code;
    if (code !== undefined) throw new Error(`Pingram send failed (${String(code)})`);
  };

  const sendRaw = async (to: string, text: string) => {
    const phone = normalizePhone(to);
    if (!phone) throw new Error("Pingram send: not a phone number");
    const parts = splitText(text);
    for (const [i, part] of parts.entries()) {
      if (i > 0) await sleep(gap);
      await sendOne(phone, part);
    }
  };

  return {
    async send(to, text) {
      const phone = normalizePhone(to);
      if (phone && opts.optedOut?.(phone)) return;   // STOP means stop (D64)
      await sendRaw(to, text);
    },
    sendRaw,
    onInbound(handler) { handlers.push(handler); },
    async receive(from, text) {
      for (const h of handlers) await h(from, text);
    },
  };
}

const g = globalThis as { __bridgePingram?: PingramTransport; __bridgePingramShapeLogged?: boolean };

// Built on first use, so MESSAGING=sim never needs the Pingram variables.
export function pingramTransport(): PingramTransport {
  if (g.__bridgePingram) return g.__bridgePingram;
  const env = getEnv();
  const client = new Pingram({ apiKey: requireEnv("PINGRAM_API_KEY"), ...(env.PINGRAM_BASE_URL ? { baseUrl: env.PINGRAM_BASE_URL } : {}) });
  return (g.__bridgePingram = createPingram({ client, type: env.PINGRAM_SMS_TYPE, optedOut: isSmsOptedOut }));
}

/**
 * One text to one number through Pingram, for features outside the conversation (e.g. a phone
 * login code). False when the number is invalid or opted out (nothing is sent); throws on a
 * Pingram error. Works whatever MESSAGING is; needs PINGRAM_API_KEY.
 */
export async function sendSms(to: string, text: string): Promise<boolean> {
  const phone = normalizePhone(to);
  if (!phone || isSmsOptedOut(phone)) return false;
  await pingramTransport().send(phone, text);
  return true;
}

export function resetPingramForTests() { g.__bridgePingram = undefined; g.__bridgePingramShapeLogged = undefined; }

// ---- Inbound webhook (kept out of the route file so it is unit-tested without Next) ----

export type PingramInboundDeps = {
  secret: string | undefined;
  seen(id: string): boolean;                     // true the first time an event id arrives
  deliver(from: string, text: string): void;     // starts the conversation engine; must not block
  reply(to: string, text: string): void;         // a keyword reply, sent even when opted out; must not block
  optOut(handle: string, out: boolean): boolean; // true when it changed
  isOptedOut(handle: string): boolean;
  debug(msg: string): void;
  now?: () => number;
};

// Pingram's event body (docs: Events Webhook). Everything optional, unknown keys kept.
const Event = z.object({
  eventType: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  text: z.string().nullish(),
  trackingId: z.string().optional(),
}).passthrough();

export async function handlePingramWebhook(req: Request, deps: PingramInboundDeps): Promise<Response> {
  if (!deps.secret) return new Response("Forbidden", { status: 403 });
  const body = await readUpTo(req, MAX_BODY_BYTES);
  if (body === null) return Response.json({ error: "Body too large" }, { status: 413 });
  const id = req.headers.get("x-pingram-id") ?? "";
  let raw: unknown;
  try {
    raw = verify({
      payload: body,
      headers: { id, signature: req.headers.get("x-pingram-signature") ?? "", timestamp: req.headers.get("x-pingram-timestamp") ?? "" },
      secret: deps.secret,
    });
  } catch (err) {
    if (err instanceof WebhookTimestampError || (err instanceof WebhookSignatureError && err.message !== "Invalid JSON payload")) {
      return new Response("Unauthorized", { status: 401 });
    }
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const p = Event.safeParse(raw);
  const ev = p.success ? p.data : undefined;
  const from = ev?.from ? normalizePhone(ev.from) : undefined;
  const ok = (handled: boolean, reason?: string) => Response.json({ ok: true, handled, ...(reason ? { reason } : {}) });

  switch (ev?.eventType) {
    case "SMS_UNSUBSCRIBE":
      if (from) deps.optOut(from, true);
      return ok(!!from, from ? "opted out" : "no number");
    case "SMS_SUBSCRIBE":
      if (from) deps.optOut(from, false);
      return ok(!!from, from ? "opted in" : "no number");
    case "SMS_INBOUND":
      break;
    default:
      if (!ev?.eventType && !g.__bridgePingramShapeLogged) {
        g.__bridgePingramShapeLogged = true;
        deps.debug(`sms pingram: unmapped payload shape ${JSON.stringify(shapeOf(raw))}`);
      }
      return ok(false, ev?.eventType ? `event ${ev.eventType}` : "unmapped");
  }

  const text = ev.text?.trim();
  if (!from) return ok(false, "no number");
  if (!text) return ok(false, "no text");
  // Retries keep the event's id (X-Pingram-Id); an event without one is deduped on its content.
  const key = `pingram:${id || ev.trackingId || `${from}:${text}:${String((raw as { receivedAt?: unknown }).receivedAt ?? "")}`}`;
  if (!deps.seen(key)) return ok(false, "duplicate");

  switch (keywordOf(text)) {
    case "stop":
      // Pingram may already have reported SMS_UNSUBSCRIBE (and replied): confirm only once.
      if (deps.optOut(from, true)) deps.reply(from, STOP_REPLY);
      return ok(true, "stop");
    case "start":
      deps.optOut(from, false);
      deps.reply(from, START_REPLY);
      return ok(true, "start");
    case "help":
      deps.reply(from, HELP_REPLY);
      return ok(true, "help");
  }
  if (deps.isOptedOut(from)) return ok(false, "opted out");
  deps.deliver(from, text.slice(0, 1000));
  return ok(true);
}
