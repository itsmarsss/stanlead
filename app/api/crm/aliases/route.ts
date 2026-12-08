export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { CrmOwner } from "@/lib/crm";
import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { sessionFrom, signIn } from "@/lib/auth/session";
import { claimKey } from "@/lib/memory";
import { identities, linkOwner, profileOf, unlinkOwner } from "@/lib/owners";

const LinkBody = z.object({ owner: CrmOwner, alias: z.string().trim().min(1).max(300) }).strict();

// GET → { canonical, aliases, links }: the links on her phone identity (D57, D67). 401 signed out.
export async function GET(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  return withCors(req, Response.json({ ...identities(s.ownerKey), links: profileOf(s.ownerKey).links }));
}

// POST { alias } → { ok, canonical, alias, merged }: adds a link (GitHub, LinkedIn, her site) to her
// phone identity (D67). What was stored under that link (an old typed-link owner, D51/D57) moves
// into her network. Idempotent. A phone number is linked only by signing in with it, and a link
// already on another phone is refused. `owner` is ignored.
export async function POST(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, LinkBody);
  if ("res" in body) return withCors(req, body.res);
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  if (claimKey(body.data.alias)?.startsWith("sms:+")) {
    return withCors(req, Response.json({ ok: false, error: "Sign in with that phone number to link it (/login)." }, { status: 403 }));
  }
  const r = linkOwner(s.phone, body.data.alias);
  return withCors(req, Response.json(r, { status: r.ok ? 200 : 400 }));
}

// DELETE { alias } → { ok }: removes a link from her identity. Its people stay in her network.
export async function DELETE(req: Request) {
  const limited = guard(req, "crm");
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, LinkBody);
  if ("res" in body) return withCors(req, body.res);
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  const ok = unlinkOwner(s.ownerKey, body.data.alias);
  return withCors(req, Response.json({ ok }, { status: ok ? 200 : 404 }));
}

export const OPTIONS = preflight;
