export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { claimJobs, listJobs, LiJobCreate, LiJobUpdate, queueJob, reportJob } from "@/lib/li-graph";
import { ownerKeyForClaim } from "@/lib/memory";

// Jobs for her extension (D56). The web app or the chat asks; the extension, while open, claims
// and runs them in her own browser. StanLead never reads LinkedIn itself.
// - POST { owner, kind: "sync_connections" } or { owner, kind: "index", keyword, degree?: 2|3, target?, maxPages? (≤ 10), source? }
//   → 200 { ok, queued: true, job } | 200 { ok, queued: false, why, job? } (already queued, indexed this week, caps).
// - POST { owner, id, state: "running" | "done" | "failed", pages?, found?, note? } (the extension's progress) → { ok, job } | 404.
// - GET ?owner=… → { jobs } (the last 3 days); GET ?owner=…&claim=N (1–5) claims her oldest waiting jobs → { jobs }.
export async function POST(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const raw = await req.clone().json().catch(() => null) as Record<string, unknown> | null;
  if (raw && typeof raw === "object" && "id" in raw) {
    const body = await parseBody(req, LiJobUpdate);
    if ("res" in body) return withCors(req, body.res);
    const owner = ownerKeyForClaim(body.data.owner);
    if (!owner) return withCors(req, badOwner());
    const { owner: _o, ...u } = body.data;
    const job = reportJob(owner, u);
    return withCors(req, job ? Response.json({ ok: true, job }) : Response.json({ error: "No such job" }, { status: 404 }));
  }
  const body = await parseBody(req, LiJobCreate);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  const { owner: _o, ...j } = body.data;
  return withCors(req, Response.json({ ok: true, ...queueJob(owner, j) }));
}

export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const sp = new URL(req.url).searchParams;
  const owner = ownerKeyForClaim(sp.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  const claim = Number(sp.get("claim") ?? 0);
  return withCors(req, Response.json({ jobs: claim > 0 ? claimJobs(owner, claim) : listJobs(owner) }));
}

export const OPTIONS = preflight;
