// The chat's calls to StanLead (D55). The chat turn is an SSE stream; card buttons, tool results,
// the greeting and the health check are plain JSON. Every call but the health check carries her
// session token (apiFetch); none sends an owner.
import { apiFetch, errorText, HttpError, sseParser } from "../api";
import type { Card, ChatBody, ChatEvent, Hello, MessagesCard } from "./types";

const post = (url: string, token: string, body: unknown, signal?: AbortSignal) =>
  apiFetch(url, token, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });

/** One chat turn: streams events until the server closes the stream (or `signal` aborts). */
export async function streamChat(base: string, token: string, body: ChatBody, onEvent: (e: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
  const res = await post(`${base}/api/chat`, token, body, signal).catch(err => {
    throw signal?.aborted || err instanceof HttpError ? err : new Error(`Can't reach StanLead at ${base}. Is it running?`);
  });
  if (!res.ok || !res.body) throw new HttpError(await errorText(res), res.status);
  const feed = sseParser(e => {
    const d = e.data as ChatEvent;
    if (d && typeof d === "object" && typeof d.type === "string") onEvent(d);
  });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    feed(dec.decode(value, { stream: true }));
  }
  feed("\n\n");
}

export async function postToolResult(base: string, token: string, callId: string, r: { ok: true; result: unknown } | { ok: false; error: string }): Promise<void> {
  const res = await post(`${base}/api/chat/tool-result`, token, { callId, ...r });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
}

export type Act =
  | { act: "tap"; runId: string; personId: string; closeness: 1 | 2 | 3 }
  | { act: "dismiss"; runId?: string; personId?: string; personKey?: string }
  | { act: "save"; person: { name: string; headline?: string; org?: string; url: string }; personKey?: string; wantToMeet?: boolean; closeness?: 1 | 2 | 3 | null }
  | { act: "messages"; runId: string; pathId: string };

export async function act(base: string, token: string, a: Act): Promise<{ ok: boolean; text?: string; card?: Card }> {
  const res = await post(`${base}/api/chat/act`, token, a);
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

export async function writeMessages(base: string, token: string, runId: string, pathId: string): Promise<MessagesCard> {
  const r = await act(base, token, { act: "messages", runId, pathId });
  if (!r.card || r.card.kind !== "messages") throw new Error("StanLead didn't send the messages");
  return r.card;
}

export async function hello(base: string, token: string, hour: number, name?: string): Promise<Hello> {
  const res = await apiFetch(`${base}/api/chat/hello?hour=${hour}${name ? `&name=${encodeURIComponent(name)}` : ""}`, token);
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  const j = await res.json();
  return { text: String(j.text ?? ""), cards: Array.isArray(j.cards) ? j.cards : [], suggestions: Array.isArray(j.suggestions) ? j.suggestions : [] };
}

/** Whether StanLead answers at this base (GET /api/health within 2.5 s). */
export async function healthy(base: string): Promise<boolean> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 2_500);
  try { return (await fetch(`${base}/api/health`, { signal: ctl.signal })).ok; }
  catch {
    // No host access yet (a deploy before setup's permission click): an opaque answer still means it's up.
    try { await fetch(`${base}/api/health`, { mode: "no-cors", signal: ctl.signal }); return true; } catch { return false; }
  } finally { clearTimeout(t); }
}
