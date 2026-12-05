export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { dbOk } from "@/lib/db";

// Opening the database also runs the migrations, so a fresh data/ directory is recreated here.
export async function GET() {
  return Response.json({ ok: true, db: dbOk(), version: process.env.RAILWAY_GIT_COMMIT_SHA ?? "dev" });
}
