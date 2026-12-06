// CORS for the personal CRM routes only (D51): the Save extension (any chrome-extension:// origin)
// and the app's own origin may call them from a browser. Every other route stays same-origin.
import { getEnv } from "./env";

const EXTENSION = /^chrome-extension:\/\/[a-z0-9]+$/;

function appOrigin(): string | undefined {
  try { return new URL(getEnv().PUBLIC_BASE_URL).origin; } catch { return undefined; }
}

/** The CORS headers for this request: an allowed Origin is echoed back; any other gets none. */
export function crmCors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const ok = !!origin && (EXTENSION.test(origin) || origin === appOrigin() || origin === new URL(req.url).origin);
  if (!ok) return { Vary: "Origin" };
  return {
    "Access-Control-Allow-Origin": origin!,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, x-bridge-team",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

export async function withCors(req: Request, res: Response | Promise<Response>): Promise<Response> {
  const r = await res;
  for (const [k, v] of Object.entries(crmCors(req))) r.headers.set(k, v);
  return r;
}

export const preflight = (req: Request) => new Response(null, { status: 204, headers: crmCors(req) });

export const badOwner = () =>
  Response.json({ error: "Invalid owner: send your own link (https://…) or your Text StanLead phone number" }, { status: 400 });
