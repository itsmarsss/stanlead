export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { parseBody } from "@/lib/apiUtil";
import { awaitClient, CHAT_BODY_BYTES, ChatBody, chatTurn, type ChatEvent } from "@/lib/chat";
import { defaultDeps, TOOLS } from "@/lib/chat-tools";
import { preflight, withCors } from "@/lib/crm-http";
import { guard, limitStream } from "@/lib/http";
import { ownerFrom, signIn } from "@/lib/auth/session";
import { profileOf } from "@/lib/owners";
import "@/lib/runner";   // registers the SQLite run loader
import { sseWork } from "@/lib/sse";

// POST { name?, chatId, message, history, linkedin } → SSE (D55): one chat turn, as the signed-in
// person (D67; 401 { error: "sign_in" } otherwise), with the name and links on her identity. Events:
// turn, progress, say, client_tool, card, reply, error, done (dev/docs/04-api-and-events.md § Chat).
// A client_tool waits for POST /api/chat/tool-result. Closing the stream (Stop) ends the turn; a
// run it started keeps going, like /api/run. CORS for the extension, like the CRM routes.
export async function POST(req: Request) {
  const limited = guard(req, "llm", CHAT_BODY_BYTES);
  if (limited) return withCors(req, limited);
  const body = await parseBody(req, ChatBody);
  if ("res" in body) return withCors(req, body.res);
  const ownerKey = ownerFrom(req);
  if (!ownerKey) return withCors(req, signIn());
  const { linkedin } = body.data;
  const prof = profileOf(ownerKey);
  const name = prof.name ?? body.data.name;
  return withCors(req, limitStream(req, () => sseWork<ChatEvent>(req.signal, async (emit, signal) => {
    try {
      await chatTurn({
        ownerKey, links: prof.links, ...(name ? { name } : {}), linkedin, signal, emit, deps: defaultDeps,
        client: (tool, args) => awaitClient(ownerKey, emit, signal, tool, args),
      }, body.data, TOOLS);
    } catch (err) {
      if (signal.aborted) return;
      console.error("[chat]", (err as Error).message);
      emit({ type: "error", message: "StanLead hit a problem answering that. Try again." });
      emit({ type: "done" });
    }
  })));
}

export const OPTIONS = preflight;
