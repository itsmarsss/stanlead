export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { CrmIngestBody, INGEST_BODY_BYTES } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { ingestPage } from "@/lib/crm-scout";
import { guard, publicUrlBlockReason } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";

// POST { owner, personKey, url, title, text, links?, photo? }: one public page that browser Scout read in
// the user's own Chrome (D52) → { updated, changes, nudges }. The server never requests the url:
// it runs Scout's per-page step on the text sent, and stores only quotes found in that text.
export async function POST(req: Request) {
  const limited = guard(req, "crm", INGEST_BODY_BYTES);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, CrmIngestBody);
  if ("res" in body) return withCors(req, body.res);
  const owner = ownerKeyForClaim(body.data.owner);
  if (!owner) return withCors(req, badOwner());
  const blocked = await publicUrlBlockReason(body.data.url);
  if (blocked) return withCors(req, Response.json({ error: `Not a public page: ${blocked}` }, { status: 400 }));
  const { personKey, url, title, text, links, photo } = body.data;
  try {
    const r = await ingestPage(owner, personKey, { url, title, text, links, ...(photo ? { photo } : {}) }, { signal: req.signal });
    if (!r) return withCors(req, Response.json({ error: "Person not found in your StanLead network" }, { status: 404 }));
    return withCors(req, Response.json(r));
  } catch (err) {
    if (req.signal.aborted) return withCors(req, Response.json({ error: "Cancelled" }, { status: 499 }));
    console.error("[crm.ingest]", (err as Error).message);
    return withCors(req, Response.json({ error: "Couldn't read that page right now" }, { status: 502 }));
  }
}

export const OPTIONS = preflight;
