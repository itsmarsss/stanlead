// The StanLead API, exactly as the server defines it. The phone is the only identity: every
// personal call carries `Authorization: Bearer <token>` (from phone sign-in) and never an owner.
// A 401 {error:"sign_in"} anywhere clears the token (every page and the worker watch it) and
// throws SignedOut, so the panel shows sign-in and background jobs stop.
import { clearToken } from "./settings";

export type Closeness = 1 | 2 | 3 | null;

/** A mutual: a name from a profile's mutuals line, or a card from LinkedIn's mutual-connections list. */
export type MutualOut = string | { name: string; headline?: string; url?: string; photo?: string };

export interface SaveBody {
  person: { name: string; headline?: string; org?: string; url: string; handles?: string[]; mutuals?: MutualOut[]; photo?: string };
  closeness?: Closeness;
  wantToMeet?: boolean;
  note?: string;
  tags?: string[];
}

export interface SaveResult { ok: boolean; personKey: string; merged: boolean }

export interface CrmPerson {
  personKey: string; name: string; org?: string; headline?: string; closeness?: number | null;
  wantToMeet: boolean; note?: string; tags: string[]; source: string; urls: string[]; handles: string[];
  lastSeen: number; photoUrl?: string; evidence: unknown[]; nudges: unknown[];
}

export type ScoutEvent = { event: string; data: unknown };

export class HttpError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** The server no longer knows this browser: sign in again. */
export class SignedOut extends HttpError {
  constructor() { super("You're signed out of StanLead. Sign in again with your phone.", 401); }
}

let onSignedOut: () => Promise<void> | void = clearToken;
/** Tests swap what a 401 {error:"sign_in"} does (default: clear the stored token). */
export function setSignedOutHandler(f: () => Promise<void> | void): void { onSignedOut = f; }

/** Headers with the session token, when there is one. */
export function authHeaders(token: string, h: Record<string, string> = {}): Record<string, string> {
  return token ? { ...h, authorization: `Bearer ${token}` } : h;
}

/**
 * Every personal call goes through here: adds the Bearer token, and turns a 401 {error:"sign_in"}
 * into a cleared token plus SignedOut. Other answers come back as they are.
 */
export async function apiFetch(url: string, token: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const res = await fetch(url, { ...init, headers: authHeaders(token, init.headers) });
  if (res.status === 401) {
    let error: unknown;
    try { error = (await res.clone().json())?.error; } catch { /* not JSON */ }
    if (error === "sign_in") { await Promise.resolve(onSignedOut()).catch(() => {}); throw new SignedOut(); }
  }
  return res;
}

const json = (body: unknown) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export async function errorText(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

// ---- Phone sign-in (the only identity) ----

export interface PhoneStart {
  ok: boolean; masked: string;
  /** Dev servers only: the code, so no SMS is needed (devCode is the same, by another name). */
  code?: string; devCode?: string;
  /** How long before another code may be sent. */
  resendAfterMs?: number;
}
export interface Session { ok: boolean; owner: string; phone: string; name?: string; links: string[]; token: string }
export interface Me { signedIn: true; owner: string; phone: string; name?: string; links: string[] }

/** POST /api/auth/phone/start: texts her a code. */
export async function startPhone(base: string, phone: string): Promise<PhoneStart> {
  const res = await fetch(`${base}/api/auth/phone/start`, json({ phone }));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

/** POST /api/auth/phone/verify: the code for a token. */
export async function verifyPhone(base: string, phone: string, code: string): Promise<Session> {
  const res = await fetch(`${base}/api/auth/phone/verify`, json({ phone, code, client: "extension" }));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  const s = await res.json() as Session;
  if (!s.token) throw new Error("StanLead didn't send a session");
  return s;
}

/** GET /api/auth/me: who this token is (throws SignedOut on 401 and clears it). */
export async function me(base: string, token: string): Promise<Me> {
  const res = await apiFetch(`${base}/api/auth/me`, token, { cache: "no-store" });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

/** POST /api/auth/logout: revokes the token on the server. */
export async function logout(base: string, token: string): Promise<void> {
  const res = await apiFetch(`${base}/api/auth/logout`, token, { method: "POST" });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
}

// ---- Her CRM ----

export async function savePerson(base: string, token: string, body: SaveBody): Promise<SaveResult> {
  const res = await apiFetch(`${base}/api/crm/save`, token, json(body));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

export async function listPeople(base: string, token: string): Promise<CrmPerson[]> {
  const res = await apiFetch(`${base}/api/crm/people`, token);
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return ((await res.json()).people ?? []) as CrmPerson[];
}

export async function forgetEverything(base: string, token: string): Promise<void> {
  const res = await apiFetch(`${base}/api/crm/people?all=1`, token, { method: "DELETE" });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
}

/** Parses an SSE byte stream into events. Pure over the text chunks; exported for tests. */
export function sseParser(onEvent: (e: ScoutEvent) => void): (chunk: string) => void {
  let buf = "";
  return chunk => {
    buf += chunk.replace(/\r\n/g, "\n");
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      let event = "message"; const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
      }
      if (!data.length) continue;
      const raw = data.join("\n");
      let parsed: unknown = raw;
      try { parsed = JSON.parse(raw); } catch { /* plain text data */ }
      // Servers that send only `data:` put the type inside the payload.
      if (event === "message" && parsed && typeof parsed === "object" && typeof (parsed as { type?: unknown }).type === "string") {
        event = (parsed as { type: string }).type;
      }
      onEvent({ event, data: parsed });
    }
  };
}

export async function runScout(base: string, token: string, onEvent: (e: ScoutEvent) => void, signal?: AbortSignal, limit?: number): Promise<void> {
  const res = await apiFetch(`${base}/api/crm/scout`, token, {
    method: "POST", headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(limit ? { limit } : {}), signal,
  });
  if (!res.ok || !res.body) throw new HttpError(await errorText(res), res.status);
  const feed = sseParser(onEvent);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    feed(dec.decode(value, { stream: true }));
  }
  feed("\n\n");
}

export interface IngestBody { personKey: string; url: string; title: string; text: string; links?: string[]; photo?: string }
export interface IngestReply { updated: boolean; changes: string[]; nudges: { kind: string; text: string; url: string }[]; skipped?: string }

/** Browser Scout: one page's visible text, for StanLead's per-page Scout step (D52). */
export async function ingestPage(base: string, token: string, body: IngestBody, signal?: AbortSignal): Promise<IngestReply> {
  const res = await apiFetch(`${base}/api/crm/ingest`, token, { ...json(body), signal });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

// ---- LinkedIn Scout (D54): her own LinkedIn, read in her own browser ----

export interface LiPersonOut { name: string; headline?: string; url: string; photo?: string }

/** Exactly the fields the import and mutuals routes take (a search card's location isn't one). */
export const liPersonOut = (p: LiPersonOut): LiPersonOut =>
  ({ name: p.name, url: p.url, ...(p.headline ? { headline: p.headline } : {}), ...(p.photo ? { photo: p.photo } : {}) });

/** POST /api/crm/import: one batch (≤ 200) of her LinkedIn connections. */
export async function importConnections(base: string, token: string, people: LiPersonOut[]): Promise<{ saved: number; added: number; merged: number }> {
  const res = await apiFetch(`${base}/api/crm/import`, token, json({ people: people.map(liPersonOut), source: "linkedin" }));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

export interface RunTargets { runId: string; goal: string; status: string; createdAt: number; targets: { dId: string; name: string; org?: string; linkedinUrl?: string }[] }

/** GET /api/crm/targets: her 3 newest runs and their targets. */
export async function listTargets(base: string, token: string): Promise<RunTargets[]> {
  const res = await apiFetch(`${base}/api/crm/targets`, token);
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return ((await res.json()).runs ?? []) as RunTargets[];
}

/** POST /api/run/:id/mutuals with the mutuals LinkedIn showed for one target. */
export async function postMutuals(base: string, token: string, runId: string, body: { dId: string; profileUrl?: string; mutuals: LiPersonOut[] }):
  Promise<{ ok: boolean; added: number; matched: number; tapped: number; paths: number; saved: number }> {
  const res = await apiFetch(`${base}/api/run/${encodeURIComponent(runId)}/mutuals`, token, json(body));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

// ---- Her LinkedIn graph (D56): jobs from StanLead, pages read in her browser ----

export interface LiJobOut { id: string; kind: "sync_connections" | "index"; keyword?: string; degree?: 2 | 3; target?: string; maxPages?: number; state?: string }

/** GET /api/li/jobs?claim=n: claims her oldest waiting jobs. */
export async function claimLiJobs(base: string, token: string, n: number): Promise<LiJobOut[]> {
  const res = await apiFetch(`${base}/api/li/jobs?claim=${n}`, token);
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return ((await res.json()).jobs ?? []) as LiJobOut[];
}

/** POST /api/li/jobs: a new job ({ kind, keyword?, degree?, source }) or a job's progress ({ id, state, pages?, found?, note? }). */
export async function postLiJob(base: string, token: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await apiFetch(`${base}/api/li/jobs`, token, json(body));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

/** POST /api/li/ingest: one page's people and shared links. */
export async function ingestLi(base: string, token: string, body: { people: unknown[]; links: unknown[]; jobId?: string }): Promise<unknown> {
  const res = await apiFetch(`${base}/api/li/ingest`, token, json(body));
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}
