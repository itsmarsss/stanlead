// The fake network behind the step tests and scripts/record-demo.ts: OpenRouter (recorded response
// shape), Exa search, Jina and plain pages, all behind setFetchForTests. Nothing here touches the
// real network, and nothing here imports vitest, so scripts can use it too.
import { setFetchForTests, sleep } from "../http";

export type ExaResult = { url: string; title: string; text?: string; publishedDate?: string };

export type FakeWorld = {
  /** The reply object for a prompt, or undefined to fail the call with a 500. */
  llm?: (prompt: string, model: string) => unknown;
  /** Exa results for a query (site: already stripped) and its includeDomains. */
  search?: (query: string, includeDomains: string[]) => ExaResult[];
  /** url -> HTML (200), or a function for slow or failing pages. Unknown URLs get a 404. */
  pages?: Record<string, string | ((signal?: AbortSignal | null) => Promise<Response>)>;
  /** url -> Jina reader body (200). Unknown URLs get a 404 from Jina. */
  jina?: Record<string, string>;
};

/** Optional delay per request, so a recorded run streams at a believable pace (the body tells a fast model from a strong one). */
export type Latency = (url: string, body?: string) => number;

export type NetLog = { llm: { model: string; prompt: string; images?: string[] }[]; queries: string[]; pages: string[]; all: string[] };

const completion = (content: string, model: string) => ({
  id: "gen-test", object: "chat.completion", created: 1, model,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 },
});

export function fakeNet(w: FakeWorld, latency?: Latency): NetLog {
  const log: NetLog = { llm: [], queries: [], pages: [], all: [] };
  setFetchForTests(async (input, init) => {
    const url = String(input);
    log.all.push(url);
    if (latency) await sleep(latency(url, typeof init?.body === "string" ? init.body : undefined), init?.signal ?? undefined);
    if (url.startsWith("https://openrouter.ai/")) {
      type Part = { type: string; text?: string; image_url?: { url: string } };
      const body = JSON.parse(String(init?.body)) as { model: string; messages: { content: string | Part[] }[] };
      const last = body.messages.at(-1)!.content;
      // A vision call (#30) sends text and image parts; the fake world routes on the text.
      const prompt = typeof last === "string" ? last : last.flatMap(p => (p.text !== undefined ? [p.text] : [])).join("\n");
      const images = typeof last === "string" ? [] : last.flatMap(p => (p.image_url ? [p.image_url.url] : []));
      log.llm.push({ model: body.model, prompt, ...(images.length ? { images } : {}) });
      const reply = w.llm?.(prompt, body.model);
      if (reply === undefined) return Response.json({ error: { message: "no fake reply" } }, { status: 500 });
      return Response.json(completion(typeof reply === "string" ? reply : JSON.stringify(reply), body.model));
    }
    if (url === "https://api.exa.ai/search") {
      const body = JSON.parse(String(init?.body)) as { query: string; includeDomains?: string[] };
      log.queries.push(body.query);
      return Response.json({ results: w.search?.(body.query, body.includeDomains ?? []) ?? [] });
    }
    if (/linkedin\.com/i.test(url)) throw new Error(`linkedin.com must never be requested: ${url}`);
    if (url.startsWith("https://r.jina.ai/")) {
      const body = w.jina?.[url.slice("https://r.jina.ai/".length)];
      return body === undefined ? new Response("not found", { status: 404 }) : new Response(body, { status: 200, headers: { "content-type": "text/plain" } });
    }
    log.pages.push(url);
    const page = w.pages?.[url];
    if (typeof page === "function") return page(init?.signal);
    if (page === undefined) return new Response("not found", { status: 404 });
    return new Response(page, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });
  });
  return log;
}

/** The orbit prompt's focal name and page URL, for routing fake replies. */
export function orbitKey(prompt: string): { focal: string; url: string } | undefined {
  const focal = prompt.match(/^You find people connected to (.+?) \(/)?.[1];
  const url = prompt.match(/\nPAGE \((\S+), published/)?.[1];
  return focal && url ? { focal, url } : undefined;
}

/** The URL in a people-prompt ("PAGE (url):"). */
export const peopleUrl = (prompt: string) => prompt.match(/\nPAGE \((\S+)\):\n/)?.[1];

/** An HTML page with enough text to be read directly (over 300 characters). */
export function htmlPage(title: string, paragraphs: string[], links: string[] = [], date?: string): string {
  const filler = "This page is part of a hand-written test fixture. It has enough ordinary text for the page reader to keep it, and it names nobody.";
  return `<!doctype html><html><head><title>${title}</title>${date ? `<meta property="article:published_time" content="${date}">` : ""}</head>
<body><article><h1>${title}</h1>${paragraphs.map(p => `<p>${p}</p>`).join("")}<p>${filler}</p><p>${filler}</p></article>
<nav>${links.map(l => `<a href="${l}">${l}</a>`).join(" ")}</nav></body></html>`;
}
