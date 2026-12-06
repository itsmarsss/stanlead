export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { dbOk } from "@/lib/db";

// Railway's deploy health check and the image's HEALTHCHECK hit this. Opening the database also
// runs the migrations, so a fresh volume is set up here; a database that won't open is a 503, so
// a deploy with a broken or unwritable volume never goes live. No env values, ever.
export async function GET() {
  const db = dbOk();
  return Response.json(
    { ok: db, db, version: process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GIT_SHA ?? "dev", uptime: Math.round(process.uptime()) },
    { status: db ? 200 : 503 },
  );
}
