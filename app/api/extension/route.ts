export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { readFile } from "node:fs/promises";
import path from "node:path";

// GET → the built StanLead extension (extension/stanlead-extension.zip, from `corepack pnpm
// ext:build`) for the People page's install steps (D57). 404 when this server has no build.
const ZIP = path.join(process.cwd(), "extension", "stanlead-extension.zip");

export async function GET() {
  const bytes = await readFile(ZIP).catch(() => undefined);
  if (!bytes) return Response.json({ error: "No extension build on this server. Run corepack pnpm ext:build." }, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="stanlead-extension.zip"', "cache-control": "no-store" },
  });
}

export async function HEAD() {
  const res = await GET();
  return new Response(null, { status: res.status, headers: res.headers });
}
