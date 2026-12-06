// Smart Scout's two calls to StanLead (D53), apart from the shared api.ts: one agent step, and
// forgetting a finding she dismissed. Every call is part of a session she started, as her phone.
import { apiFetch, errorText, HttpError } from "../api";
import type { StepReply, StepRequest } from "./agent";

export async function agentStep(base: string, token: string, req: StepRequest, signal?: AbortSignal): Promise<StepReply> {
  const res = await apiFetch(`${base}/api/crm/agent-step`, token, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req), signal,
  });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
  return res.json();
}

export async function forgetPerson(base: string, token: string, personKey: string): Promise<void> {
  const res = await apiFetch(`${base}/api/crm/people/${encodeURIComponent(personKey)}`, token, { method: "DELETE" });
  if (!res.ok) throw new HttpError(await errorText(res), res.status);
}
