// Smart Scout's two calls to StanLead (D53), apart from the shared api.ts: one agent step, and
// forgetting a finding she dismissed. Every call is part of a session she started.
import { HttpError } from "../api";
import type { StepReply, StepRequest } from "./agent";

async function errorText(res: Response): Promise<string> {
  try { const j = await res.json(); return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`; } catch { return `HTTP ${res.status}`; }
}

export async function agentStep(base: string, owner: string, req: StepRequest, signal?: AbortSignal): Promise<StepReply> {
  const res = await fetch(`${base}/api/crm/agent-step`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ owner, ...req }), signal,
  });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

export async function forgetPerson(base: string, owner: string, personKey: string): Promise<void> {
  const res = await fetch(`${base}/api/crm/people/${encodeURIComponent(personKey)}?owner=${encodeURIComponent(owner)}`, { method: "DELETE" });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
}
