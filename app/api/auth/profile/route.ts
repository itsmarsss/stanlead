export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { z } from "zod";
import { parseBody } from "@/lib/apiUtil";
import { meBody, sessionFrom, signIn } from "@/lib/auth/session";
import { preflight, withCors } from "@/lib/crm-http";
import { guard } from "@/lib/http";
import { claimKey } from "@/lib/memory";
import { linkOwner, setOwnerName, unlinkOwner } from "@/lib/owners";

const link = z.string().trim().min(1).max(300);
const Body = z.object({
  name: z.string().trim().max(100).optional(),
  addLinks: z.array(link).max(5).optional(),
  removeLinks: z.array(link).max(10).optional(),
}).strict();

// POST { name?, addLinks?, removeLinks? } → the /api/auth/me body plus { merged, errors? } (D67).
// Her links (GitHub, LinkedIn, her site) are attributes of her phone identity: adding one whose old
// typed-link owner (D51/D57) has data merges that data into her network; removing one only
// detaches it, never deleting a person. A phone number is never a link (sign in with it instead),
// and a link already on another phone is refused. "" clears her name. 401 { error: "sign_in" }.
export async function POST(req: Request) {
  const limited = guard(req, "crm", 8 * 1024);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, Body);
  if ("res" in body) return withCors(req, body.res);
  const s = sessionFrom(req);
  if (!s) return withCors(req, signIn());
  const { name, addLinks = [], removeLinks = [] } = body.data;
  if (name !== undefined) setOwnerName(s.ownerKey, name);
  for (const l of removeLinks) unlinkOwner(s.ownerKey, l);
  let merged = 0;
  const errors: string[] = [];
  for (const l of addLinks) {
    const k = claimKey(l);
    if (!k?.startsWith("web:")) { errors.push(`${l}: add a link to you, like https://github.com/you`); continue; }
    const r = linkOwner(s.phone, l);
    if (r.ok) merged += r.merged;
    else if (!/already the link/.test(r.error)) errors.push(`${l}: ${r.error}`);
  }
  // 400 only when the call was just adding links and none of them went on.
  const onlyAdds = name === undefined && !removeLinks.length;
  const status = onlyAdds && addLinks.length > 0 && errors.length === addLinks.length ? 400 : 200;
  return withCors(req, Response.json({ ...meBody(s), merged, ...(errors.length ? { errors } : {}) }, { status, headers: { "Cache-Control": "no-store" } }));
}

export const OPTIONS = preflight;
