// The StanLead CRM API, exactly as the server defines it. Every call here is the result of a
// button the user pressed; nothing runs in the background.

export type Closeness = 1 | 2 | 3 | null;

export interface SaveBody {
  owner: string;
  person: { name: string; headline?: string; org?: string; url: string; handles?: string[]; mutuals?: string[] };
  closeness?: Closeness;
  wantToMeet?: boolean;
  note?: string;
  tags?: string[];
}

export interface SaveResult { ok: boolean; personKey: string; merged: boolean }

export interface CrmPerson {
  personKey: string; name: string; org?: string; headline?: string; closeness?: number | null;
  wantToMeet: boolean; note?: string; tags: string[]; source: string; urls: string[]; handles: string[];
  lastSeen: string; evidence: unknown[]; nudges: unknown[];
}

export type ScoutEvent = { event: string; data: unknown };

async function errorText(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export async function savePerson(base: string, body: SaveBody): Promise<SaveResult> {
  const res = await fetch(`${base}/api/crm/save`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorText(res));
  return res.json();
}

export async function listPeople(base: string, owner: string): Promise<CrmPerson[]> {
  const res = await fetch(`${base}/api/crm/people?owner=${encodeURIComponent(owner)}`);
  if (!res.ok) throw new Error(await errorText(res));
  return ((await res.json()).people ?? []) as CrmPerson[];
}

export async function forgetEverything(base: string, owner: string): Promise<void> {
  const res = await fetch(`${base}/api/crm/people?owner=${encodeURIComponent(owner)}&all=1`, { method: "DELETE" });
  if (!res.ok) throw new Error(await errorText(res));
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

export async function runScout(base: string, owner: string, onEvent: (e: ScoutEvent) => void, signal?: AbortSignal, limit?: number): Promise<void> {
  const res = await fetch(`${base}/api/crm/scout`, {
    method: "POST", headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify(limit ? { owner, limit } : { owner }), signal,
  });
  if (!res.ok || !res.body) throw new Error(await errorText(res));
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
