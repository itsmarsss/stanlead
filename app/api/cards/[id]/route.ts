export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound } from "@/lib/apiUtil";
import { DEMO_CARD_ID, demoCard, getPublicCard } from "@/lib/cards";

type Ctx = { params: Promise<{ id: string }> };

// GET → PublicCard. `?k=<token>` (the bridge's link) adds `toB` and `bridge: true`; the token
// itself is never returned. `demo` is the fixture card when ALLOW_MOCK=1.
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const k = new URL(req.url).searchParams.get("k");
  const card = id === DEMO_CARD_ID ? await demoCard(k) : getPublicCard(id, k);
  if (!card) return notFound("Card");
  return Response.json(card, { headers: { "Cache-Control": "no-store" } });
}
