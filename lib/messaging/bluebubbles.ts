// Real iMessage through a BlueBubbles server on the team Mac (#59). Outbound posts to its REST
// API; inbound arrives as a webhook on POST /api/sms/inbound, which calls receive(). The password
// rides in the query string (BlueBubbles' auth), so it never appears in a log or an error.
import { randomUUID } from "node:crypto";
import { requireEnv } from "../env";
import { httpFetch, sleep, timeoutSignal } from "../http";
import { splitText } from "./text";
import type { InboundHandler, Transport } from "./transport";

const SEND_TIMEOUT_MS = 15_000;   // AppleScript sends can take a few seconds on a cold Messages app
const MIN_GAP_MS = 1_000;         // ~1 text per second per chat: Apple flags new Apple IDs that burst

export type BlueBubblesOpts = { url: string; password: string; minGapMs?: number };

export type BlueBubblesTransport = Transport & { receive(from: string, text: string): Promise<void> };

export const chatGuid = (handle: string) => `iMessage;-;${handle}`;

// BlueBubbles answers a send to a chat Messages has never opened with an error naming the chat.
const NO_CHAT_RE = /chat.*(not|n't) (exist|found)|no chat|chat not found/i;
const isNoChat = (status: number, body: string) => status === 404 || (status >= 400 && NO_CHAT_RE.test(body));

export function createBlueBubbles(opts: BlueBubblesOpts): BlueBubblesTransport {
  const base = opts.url.replace(/\/+$/, "");
  const gap = opts.minGapMs ?? MIN_GAP_MS;
  const handlers: InboundHandler[] = [];
  // Per chat: the tail of its send queue and when its last text went out.
  const chats = new Map<string, { tail: Promise<void>; last: number }>();

  const post = async (path: string, body: object) => {
    const u = new URL(`${base}${path}`);
    u.searchParams.set("password", opts.password);
    try {
      const res = await httpFetch(u, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: timeoutSignal(SEND_TIMEOUT_MS),
      });
      return { status: res.status, ok: res.ok, text: res.ok ? "" : (await res.text().catch(() => "")).slice(0, 300) };
    } catch (err) {
      // Never rethrow the raw error: some runtimes put the request URL (and so the password) in it.
      throw new Error(`BlueBubbles unreachable (${err instanceof Error ? err.name : "error"})`);
    }
  };

  const sendOne = async (to: string, message: string) => {
    const r = await post("/api/v1/message/text", { chatGuid: chatGuid(to), message, method: "apple-script", tempGuid: `temp-${randomUUID()}` });
    if (r.ok) return;
    if (!isNoChat(r.status, r.text)) throw new Error(`BlueBubbles send failed: HTTP ${r.status}`);
    const n = await post("/api/v1/chat/new", { addresses: [to], message, service: "iMessage", method: "apple-script", tempGuid: `temp-${randomUUID()}` });
    if (!n.ok) throw new Error(`BlueBubbles new chat failed: HTTP ${n.status}`);
  };

  // Texts to one chat go out one at a time, at least `gap` ms apart; other chats don't wait.
  const queued = (to: string, message: string): Promise<void> => {
    const c = chats.get(to) ?? { tail: Promise.resolve(), last: 0 };
    const run = c.tail.catch(() => {}).then(async () => {
      await sleep(c.last + gap - Date.now());
      try { await sendOne(to, message); } finally { c.last = Date.now(); }
    });
    c.tail = run;
    chats.set(to, c);
    return run;
  };

  return {
    async send(to, text) {
      for (const part of splitText(text)) await queued(to, part);
    },
    onInbound(handler) { handlers.push(handler); },
    async receive(from, text) {
      for (const h of handlers) await h(from, text);
    },
  };
}

const g = globalThis as { __bridgeBlueBubbles?: BlueBubblesTransport };

// Built on first use, so MESSAGING=sim never needs the BlueBubbles variables.
export function blueBubblesTransport(): BlueBubblesTransport {
  if (g.__bridgeBlueBubbles) return g.__bridgeBlueBubbles;
  const url = requireEnv("BLUEBUBBLES_URL");
  if (!/^https?:\/\//i.test(url)) throw new Error("BLUEBUBBLES_URL must start with http:// or https://");
  return (g.__bridgeBlueBubbles = createBlueBubbles({ url, password: requireEnv("BLUEBUBBLES_PASSWORD") }));
}
