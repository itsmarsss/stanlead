// The BlueBubbles webhook (#59), kept out of the route file so it is unit-tested without Next.
// Checks the shared secret, maps a "new-message" payload to (from, text), drops StanLead's own
// texts and repeats, and hands the rest to `deliver` without waiting for the reply.
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export type InboundDeps = {
  secret: string | undefined;
  seen(guid: string): boolean;                  // true the first time a guid arrives
  deliver(from: string, text: string): void;    // starts the conversation engine; must not block
  debug(msg: string): void;
};

// Hashing first makes the compare constant-time whatever the lengths.
const digest = (s: string) => createHash("sha256").update(s).digest();
export const secretOk = (given: string | null, want: string | undefined) =>
  !!want && given !== null && timingSafeEqual(digest(given), digest(want));

// Field names differ across BlueBubbles versions: everything optional, unknown keys kept.
const Handle = z.object({ address: z.string().optional() }).passthrough();
const Chat = z.object({ guid: z.string().optional(), chatIdentifier: z.string().optional() }).passthrough();
const Data = z.object({
  guid: z.string().optional(),
  text: z.string().nullish(),
  isFromMe: z.boolean().optional(),
  handle: Handle.nullish(),
  chats: z.array(Chat).optional(),
}).passthrough();
const Payload = z.object({ type: z.string().optional(), data: Data.optional() }).passthrough();

export type Mapped = { guid: string; from: string; text: string };

// One-to-one chat guids look like "iMessage;-;+15551234567"; group chats use ";+;" and are skipped.
const dmHandle = (guid?: string) => (guid && /^[^;]+;-;(.+)$/.exec(guid)?.[1]) || undefined;

export function mapPayload(raw: unknown): Mapped | { skip: string } | undefined {
  const p = Payload.safeParse(raw);
  if (!p.success) return undefined;
  if (p.data.type && p.data.type !== "new-message") return { skip: `event ${p.data.type}` };
  const d = p.data.data;
  if (!d) return undefined;
  if (d.isFromMe) return { skip: "from me" };
  const chat = d.chats?.[0];
  if (chat?.guid?.includes(";+;")) return { skip: "group chat" };
  const from = d.handle?.address ?? dmHandle(chat?.guid) ?? chat?.chatIdentifier;
  const text = d.text?.trim();
  if (!d.guid || !from) return undefined;
  if (!text) return { skip: "no text" };
  return { guid: d.guid, from, text: text.slice(0, 1000) };
}

// The keys and value types of a payload, three levels deep: enough to map a new version's
// fields, without logging anyone's texts or numbers.
export function shapeOf(v: unknown, depth = 3): unknown {
  if (Array.isArray(v)) return v.length && depth > 0 ? [shapeOf(v[0], depth - 1)] : [];
  if (v && typeof v === "object") {
    if (depth <= 0) return "object";
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shapeOf(x, depth - 1)]));
  }
  return v === null ? "null" : typeof v;
}

const g = globalThis as { __bridgeInboundShapeLogged?: boolean };

// A text payload is a few KB; anything far bigger is not BlueBubbles.
export const MAX_BODY_BYTES = 256 * 1024;

// The body as text, or null once it passes `cap` bytes (read as a stream, so a huge or chunked
// body is never buffered whole).
export async function readUpTo(req: Request, cap: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > cap) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function handleWebhook(req: Request, deps: InboundDeps): Promise<Response> {
  if (!secretOk(new URL(req.url).searchParams.get("secret"), deps.secret)) return new Response("Forbidden", { status: 403 });
  const text = await readUpTo(req, MAX_BODY_BYTES);
  if (text === null) return Response.json({ error: "Body too large" }, { status: 413 });
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return Response.json({ error: "Body must be JSON" }, { status: 400 }); }
  const m = mapPayload(raw);
  if (!m) {
    if (!g.__bridgeInboundShapeLogged) {
      g.__bridgeInboundShapeLogged = true;
      deps.debug(`sms inbound: unmapped payload shape ${JSON.stringify(shapeOf(raw))}`);
    }
    return Response.json({ ok: true, handled: false, reason: "unmapped" });
  }
  if ("skip" in m) return Response.json({ ok: true, handled: false, reason: m.skip });
  if (!deps.seen(m.guid)) return Response.json({ ok: true, handled: false, reason: "duplicate" });
  deps.deliver(m.from, m.text);
  return Response.json({ ok: true, handled: true });
}

export function resetInboundForTests() { g.__bridgeInboundShapeLogged = undefined; }
