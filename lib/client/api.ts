// The one module the UI talks to the server through (dev/docs/04-api-and-events.md § Client API).
// Mock mode (`/?mock=1`) is a single switch: it streams the recorded fixtures instead.
import type { RunEvent } from "../events";
import type { BoostEvent } from "../boosters";
import type { Connection, Know, KnownName, Messages, Near, Person, Profile, PublicCard, RunSnapshot, VouchLevel } from "../types";
import { streamEvents } from "./sse";

export type RunMode = "auto" | "live" | "replay";
export type KnowBody =
  | { personId: string; closeness: 1 | 2 | 3; level?: 1 | 2 | 3 | 4 | 5; voiceNote?: string }
  | { personId: string; remove: true }
  | { personId: string; dismiss: true };
export type CardLinks = { id: string; bridgeUrl: string; targetUrl: string };
export type OnEvent = (e: RunEvent) => void;
export type KnowNameReply =
  | { ok: true; person: Person; near: Near; know: Know; events: BoostEvent[] }
  | { ok: false; reason: string };
export type ConnectionsReply = { ok: true; events: BoostEvent[]; matched: number; added: number };
export type MutualsReply = { ok: true; platform: string; names: number; events: BoostEvent[]; matched: number; added: number };

// Picks the allowed fields by name, so nothing else a caller's object carries (an email) is sent.
export const connectionPayload = (c: Connection): Connection => {
  const out: Connection = { name: c.name };
  for (const k of ["company", "position", "connectedOn", "url"] as const) if (c[k]) out[k] = c[k];
  return out;
};

export type ApiOptions = {
  mock: boolean;
  speed?: number;            // mock only: multiplies the fixture's gaps (1 = recorded timing)
  base?: string;             // absolute origin, for tests and scripts; "" in the browser
};

export type HttpError = Error & { status: number };
export const httpError = (status: number, message: string): HttpError => Object.assign(new Error(message), { status });

async function json<T>(res: Response): Promise<T> {
  if (res.ok) return res.json() as Promise<T>;
  let message = `HTTP ${res.status}`;
  try { message = ((await res.json()) as { error?: string }).error ?? message; } catch {}
  throw httpError(res.status, message);
}

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const MOCK_CARD: CardLinks = { id: "demo", bridgeUrl: "/c/demo?k=demo", targetUrl: "/c/demo" };

export function makeApi(opts: ApiOptions) {
  const b = opts.base ?? "";
  const mockRun = (phase: 1 | 2) => `${b}/api/mock-run?phase=${phase}${opts.speed !== undefined ? `&speed=${opts.speed}` : ""}`;
  const run = (id: string) => `${b}/api/run/${encodeURIComponent(id)}`;

  return {
    mock: opts.mock,

    startRun(profile: Profile, goal: string, mode: RunMode, onEvent: OnEvent, signal: AbortSignal, knows?: KnownName[]) {
      return opts.mock
        ? streamEvents(mockRun(1), null, onEvent, signal)
        : streamEvents(`${b}/api/run`, { profile, goal, mode, ...(knows?.length ? { knows } : {}) }, onEvent, signal);
    },

    async know(runId: string, body: KnowBody): Promise<{ ok: true }> {
      if (opts.mock) return { ok: true };
      return json(await post(`${run(runId)}/know`, body));
    },

    // "Know anyone at {org}?" (#29): the server checks the name against search results first.
    async knowName(runId: string, dId: string, name: string): Promise<KnowNameReply> {
      if (opts.mock) return { ok: false, reason: "Name checks aren't available in mock mode" };
      return json(await post(`${run(runId)}/know-name`, { dId, name }));
    },

    // LinkedIn connections (#31), already parsed in the browser: only the fields in Connection.
    async connections(runId: string, list: Connection[]): Promise<ConnectionsReply> {
      if (opts.mock) throw httpError(404, "Connections aren't available in mock mode");
      return json(await post(`${run(runId)}/connections`, { connections: list.map(connectionPayload) }));
    },

    // A screenshot of D's mutuals (#30), as a data URL. The server reads it once and drops it.
    async mutuals(runId: string, dId: string, image: string): Promise<MutualsReply> {
      if (opts.mock) throw httpError(404, "Screenshots aren't available in mock mode");
      return json(await post(`${run(runId)}/mutuals`, { dId, image }));
    },

    findPaths(runId: string, focusD: string | undefined, onEvent: OnEvent, signal: AbortSignal) {
      return opts.mock
        ? streamEvents(mockRun(2), null, onEvent, signal)
        : streamEvents(`${run(runId)}/paths`, focusD ? { focusD } : {}, onEvent, signal);
    },

    attach(runId: string, after: number, onEvent: OnEvent, signal: AbortSignal) {
      return streamEvents(`${run(runId)}/events?after=${after}`, null, onEvent, signal);
    },

    async getRun(runId: string): Promise<RunSnapshot> {
      return json(await fetch(run(runId)));
    },

    async demo(label: string): Promise<{ profile: Profile; goal: string; knows?: string[] }> {
      return json(await fetch(`${b}/api/demo/${encodeURIComponent(label)}`));
    },

    async regenerate(runId: string, pathId: string, o: { tone?: "casual" | "formal"; style?: "mine" | "generic" }): Promise<Messages> {
      if (opts.mock) throw httpError(404, "Regenerating isn't available in mock mode");
      return json(await post(`${b}/api/messages`, { runId, pathId, ...o }));
    },

    async createCard(runId: string, pathId: string, edits?: { toB?: string; forwardable?: string; toD?: string }): Promise<CardLinks> {
      if (opts.mock) return MOCK_CARD;
      return json(await post(`${b}/api/cards`, { runId, pathId, ...(edits ? { edits } : {}) }));
    },

    // The owner's links for this path's existing card (after a reload), or null when there's none.
    async findCard(runId: string, pathId: string): Promise<CardLinks | null> {
      if (opts.mock) return null;
      const res = await fetch(`${b}/api/cards?${new URLSearchParams({ runId, pathId })}`);
      return res.status === 404 ? null : json<CardLinks>(res);
    },

    async getCard(id: string, token?: string): Promise<PublicCard> {
      if (opts.mock) return json(await fetch(`${b}/api/mock-card`));
      return json(await fetch(`${b}/api/cards/${encodeURIComponent(id)}${token ? `?k=${encodeURIComponent(token)}` : ""}`));
    },

    async vouch(id: string, token: string, level: VouchLevel, audio?: Blob): Promise<PublicCard> {
      if (opts.mock) return this.getCard(id);
      const form = new FormData();
      form.set("k", token);
      form.set("level", level);
      if (audio) form.set("audio", audio, "vouch");
      return json(await fetch(`${b}/api/cards/${encodeURIComponent(id)}/vouch`, { method: "POST", body: form }));
    },

    async accept(id: string): Promise<{ bookingUrl?: string }> {
      if (opts.mock) return {};
      return json(await fetch(`${b}/api/cards/${encodeURIComponent(id)}/accept`, { method: "POST" }));
    },
  };
}

export type Api = ReturnType<typeof makeApi>;

export const knowBody = (k: Know): KnowBody =>
  ({ personId: k.personId, closeness: k.closeness, ...(k.level ? { level: k.level } : {}), ...(k.voiceNote ? { voiceNote: k.voiceNote } : {}) });
