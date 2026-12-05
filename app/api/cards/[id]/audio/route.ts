export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { readFile } from "node:fs/promises";
import { notFound } from "@/lib/apiUtil";
import { parseRange, vouchAudio } from "@/lib/cards";

// GET → the vouch recording, with Range support (iOS Safari only plays audio served this way).
// Files are at most 2 MB, so reading one whole and slicing is fine.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = vouchAudio((await params).id);
  if (!a) return notFound("Audio");
  let bytes: Buffer;
  try { bytes = await readFile(a.path); } catch { return notFound("Audio"); }
  const size = bytes.length;
  const common = { "Content-Type": a.mime, "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
  const r = parseRange(req.headers.get("range"), size);
  if (r === "unsatisfiable") return new Response(null, { status: 416, headers: { ...common, "Content-Range": `bytes */${size}` } });
  if (!r) return new Response(new Uint8Array(bytes), { status: 200, headers: { ...common, "Content-Length": String(size) } });
  const part = bytes.subarray(r.start, r.end + 1);
  return new Response(new Uint8Array(part), {
    status: 206,
    headers: { ...common, "Content-Length": String(part.length), "Content-Range": `bytes ${r.start}-${r.end}/${size}` },
  });
}
