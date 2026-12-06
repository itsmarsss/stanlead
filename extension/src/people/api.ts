// The People tab's calls: the same CRM routes the web app's /people uses (D51, D57), as the
// signed-in phone (Bearer token; the server knows her links).
import { apiFetch, HttpError } from "../api";
import type { CrmPerson, LiStatus, Patch } from "./model";

async function call<T>(url: string, token: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await apiFetch(url, token, init
    ? { method: init.method, headers: { "content-type": "application/json" }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) }
    : { cache: "no-store" }).catch(err => { throw err instanceof HttpError ? err : new Error(`Can't reach StanLead at ${new URL(url).origin}. Is it running?`); });
  if (!res.ok) {
    let msg = res.status === 429 ? "StanLead is busy. Wait a minute and try again." : `HTTP ${res.status}`;
    if (res.status !== 429) try { const j = await res.json(); if (typeof j?.error === "string") msg = j.error; } catch { /* keep the status */ }
    throw new HttpError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

export const listPeople = async (base: string, token: string) => (await call<{ people: CrmPerson[] }>(`${base}/api/crm/people`, token)).people;

export const patchPerson = async (base: string, token: string, personKey: string, patch: Patch) =>
  (await call<{ person: CrmPerson }>(`${base}/api/crm/people/${encodeURIComponent(personKey)}`, token, { method: "PATCH", body: patch })).person;

export const deletePerson = (base: string, token: string, personKey: string) =>
  call<{ ok: boolean }>(`${base}/api/crm/people/${encodeURIComponent(personKey)}`, token, { method: "DELETE" });

export const liStatus = (base: string, token: string) => call<LiStatus>(`${base}/api/li/status`, token);
