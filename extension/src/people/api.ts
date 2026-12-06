// The People tab's calls: the same CRM routes the web app's /people uses (D51, D57). The owner is
// the panel's StanLead link; the server resolves her other links (D57 aliases).
import { HttpError } from "../api";
import type { CrmPerson, LiStatus, Patch } from "./model";

async function call<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, init
    ? { method: init.method, headers: { "content-type": "application/json" }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) }
    : { cache: "no-store" }).catch(() => { throw new Error(`Can't reach StanLead at ${new URL(url).origin}. Is it running?`); });
  if (!res.ok) {
    let msg = res.status === 429 ? "StanLead is busy. Wait a minute and try again." : `HTTP ${res.status}`;
    if (res.status !== 429) try { const j = await res.json(); if (typeof j?.error === "string") msg = j.error; } catch { /* keep the status */ }
    throw new HttpError(msg, res.status);
  }
  return res.json() as Promise<T>;
}

const q = (owner: string) => `owner=${encodeURIComponent(owner)}`;

export const listPeople = async (base: string, owner: string) => (await call<{ people: CrmPerson[] }>(`${base}/api/crm/people?${q(owner)}`)).people;

export const patchPerson = async (base: string, owner: string, personKey: string, patch: Patch) =>
  (await call<{ person: CrmPerson }>(`${base}/api/crm/people/${encodeURIComponent(personKey)}`, { method: "PATCH", body: { owner, ...patch } })).person;

export const deletePerson = (base: string, owner: string, personKey: string) =>
  call<{ ok: boolean }>(`${base}/api/crm/people/${encodeURIComponent(personKey)}?${q(owner)}`, { method: "DELETE" });

export const liStatus = (base: string, owner: string) => call<LiStatus>(`${base}/api/li/status?${q(owner)}`);
