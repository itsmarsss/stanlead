export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { notFound } from "@/lib/apiUtil";
import { guard } from "@/lib/http";
import { DEMO_CARD_ID, demoCard, isCardError, vouch } from "@/lib/cards";
import { VOUCH_AUDIO_MAX_BYTES, VOUCH_AUDIO_TYPES, VouchFields } from "@/lib/schemas";

// Room for the text fields and multipart framing on top of the audio itself.
const MAX_BODY = VOUCH_AUDIO_MAX_BYTES + 64 * 1024;
const err = (status: number, error: string) => Response.json({ error }, { status });

// POST multipart { k, level, audio? } → PublicCard (the bridge view of it). The audio is at most
// 2 MB of webm, mp4, mpeg or ogg; the blob's type may carry codec parameters.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return err(413, "The voice note is over 2 MB. Keep it under 15 seconds.");
  const limited = guard(req, "cards", MAX_BODY);
  if (limited) return limited;
  let form: FormData;
  try { form = await req.formData(); } catch { return err(400, "Body must be multipart/form-data"); }

  const fields = VouchFields.safeParse({ k: form.get("k") ?? undefined, level: form.get("level") ?? undefined });
  if (!fields.success) {
    return Response.json({ error: "Invalid body", issues: fields.error.issues.map(i => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }

  const part = form.get("audio");
  let audio: { bytes: Uint8Array; mime: string } | undefined;
  if (part !== null && !(typeof part === "string" && part === "")) {
    if (typeof part === "string") return err(400, "audio must be a file");
    const mime = part.type.split(";")[0].trim().toLowerCase();
    if (!(VOUCH_AUDIO_TYPES as readonly string[]).includes(mime)) return err(415, `Audio must be one of ${VOUCH_AUDIO_TYPES.join(", ")}`);
    if (part.size > VOUCH_AUDIO_MAX_BYTES) return err(413, "The voice note is over 2 MB. Keep it under 15 seconds.");
    if (part.size === 0) return err(400, "The voice note is empty");
    audio = { bytes: new Uint8Array(await part.arrayBuffer()), mime };
  }

  if (id === DEMO_CARD_ID) {
    const card = await demoCard(fields.data.k);
    if (!card) return notFound("Card");
    if (!card.bridge) return err(403, "This link can't vouch for this card");
    return Response.json({ ...card, rung: "vouched", vouch: { level: fields.data.level, hasAudio: !!audio, at: Date.now() } });
  }
  const out = vouch(id, fields.data.k, fields.data.level, audio);
  if (isCardError(out)) return err(out.status, out.error);
  return Response.json(out);
}
