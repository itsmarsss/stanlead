export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound } from "@/lib/apiUtil";
import { DEMO_CARD_ID, accept, demoCard, isCardError } from "@/lib/cards";

// POST → { bookingUrl? }: D pressed Book a call; the card climbs to Accepted.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === DEMO_CARD_ID) {
    const card = await demoCard();
    if (!card) return notFound("Card");
    return Response.json(card.a.bookingUrl ? { bookingUrl: card.a.bookingUrl } : {});
  }
  const out = accept(id);
  if (isCardError(out)) return Response.json({ error: out.error }, { status: out.status });
  return Response.json(out);
}
