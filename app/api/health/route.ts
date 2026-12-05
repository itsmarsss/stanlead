export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// db becomes real in #3.
export async function GET() {
  return Response.json({ ok: true, db: false, version: process.env.RAILWAY_GIT_COMMIT_SHA ?? "dev" });
}
