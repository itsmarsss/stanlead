export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { CrmOwner } from "@/lib/crm";
import { badOwner, preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { ownerKeyForClaim } from "@/lib/memory";
import { identities, linkOwner } from "@/lib/owners";

const LinkBody = z.object({ owner: CrmOwner, alias: CrmOwner }).strict();

// GET ?owner=… → { canonical, aliases }: the keys that are her (D57).
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const owner = ownerKeyForClaim(new URL(req.url).searchParams.get("owner") ?? "");
  if (!owner) return withCors(req, badOwner());
  return withCors(req, Response.json(identities(owner)));
}

// POST { owner, alias } → { ok, canonical, alias, merged }: "this link is also me". Her data under
// the alias moves into her network (closest closeness kept, receipts unioned); every later call
// with either link reads and writes the one network. Idempotent.
export async function POST(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, LinkBody);
  if ("res" in body) return withCors(req, body.res);
  const r = linkOwner(body.data.owner, body.data.alias);
  return withCors(req, Response.json(r, { status: r.ok ? 200 : 400 }));
}

export const OPTIONS = preflight;
