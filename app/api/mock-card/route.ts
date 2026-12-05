export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { getEnv } from "@/lib/env";
import { loadCard } from "@/lib/mock/fixtures";

export async function GET() {
  if (!getEnv().ALLOW_MOCK) return new Response("Not found", { status: 404 });
  return Response.json(await loadCard());
}
