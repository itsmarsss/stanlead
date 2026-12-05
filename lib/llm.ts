// Every model call goes through llm() (dev/docs/05-pipeline.md § LLM wrapper): OpenRouter via
// the openai SDK, JSON mode with a per-model fallback, zod validation with one corrective
// retry, retries on 429/5xx/timeouts, the shared pools and the cache. null is never cached.
import OpenAI from "openai";
import type { z } from "zod";
import { cacheKey, get, put } from "./cache";
import { getEnv, requireEnv } from "./env";
import { anySignal, httpFetch, sleep } from "./http";
import { pools } from "./limits";
import type { RunHandle } from "./registry";

export type Tier = "fast" | "strong";

export type LlmOpts<T> = {
  tier: Tier; system?: string; prompt: string; schema: z.ZodType<T>;
  temperature?: number;     // default 0; message writing uses 0.4
  maxTokens?: number;       // default 1500 fast, 2500 strong
  signal?: AbortSignal;
  tag: string;              // prompt name, for logs and eval
};

type Msg = { role: "system" | "user"; content: string };
type CallBody = {
  model: string; temperature: number; max_tokens: number;
  response_format?: { type: "json_object" };
  messages: Msg[];
};
type CallResult = { content: string; ms: number; usage: { prompt_tokens: number; completion_tokens: number } };

// Models that answered 400 to response_format; remembered for the life of the process.
const g = globalThis as { __bridgeNoJsonMode?: Set<string> };
const noJsonMode: Set<string> = (g.__bridgeNoJsonMode ??= new Set());

const BACKOFF_MS = [500, 1500];

export async function llm<T>(o: LlmOpts<T>, h?: RunHandle): Promise<T | null> {
  const model = o.tier === "fast" ? modelFor("MODEL_FAST") : modelFor("MODEL_STRONG");
  const temperature = o.temperature ?? 0;
  const key = cacheKey("llm", { model, system: o.system, prompt: o.prompt, temperature });
  const hit = get<T>(key);
  if (hit !== undefined) {
    h?.emit({ type: "debug", kind: "llm", detail: { tag: o.tag, cache: true, model } });
    return hit;
  }

  const pool = o.tier === "fast" ? pools.llmFast : pools.llmStrong;
  const timeoutMs = o.tier === "fast" ? 20_000 : 40_000;
  let lastErr = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (o.signal?.aborted) return null;
    const timeout = AbortSignal.timeout(timeoutMs);
    const res: CallResult | { error: unknown } = await pool(() => callOpenRouter({
      model, temperature,
      max_tokens: o.maxTokens ?? (o.tier === "fast" ? 1500 : 2500),
      response_format: noJsonMode.has(model) ? undefined : { type: "json_object" },
      messages: [
        ...(o.system ? [{ role: "system" as const, content: o.system }] : []),
        { role: "user" as const, content: o.prompt + "\n\nReturn only JSON." +
            (lastErr ? `\n\nYour previous reply was invalid: ${lastErr}. Fix it.` : "") },
      ],
    }, anySignal(timeout, o.signal))).catch(e => ({ error: e }));

    if ("error" in res) {
      if (isFatal(res.error)) throw res.error;
      if (o.signal?.aborted) return null;    // the caller gave up: unwind quickly
      if (rejectsJsonMode(res.error) && !noJsonMode.has(model)) { noJsonMode.add(model); continue; }
      if (isRetryable(res.error) || timeout.aborted) { await sleep(BACKOFF_MS[attempt] ?? 1500, o.signal); continue; }
      return null;
    }

    const parsed = safeJson(stripFences(res.content));
    const v = parsed.ok ? o.schema.safeParse(parsed.value) : undefined;
    if (v?.success) {
      put(key, "llm", v.data);
      h?.emit({ type: "debug", kind: "llm", detail: {
        tag: o.tag, cache: false, model, ms: res.ms,
        inTok: res.usage.prompt_tokens, outTok: res.usage.completion_tokens } });
      return v.data;
    }
    if (lastErr) return null;            // already retried once on a validation error
    lastErr = v
      ? v.error.issues.slice(0, 3).map(i => `${i.path.join(".")}: ${i.message}`).join("; ")
      : "the reply was not valid JSON";
  }
  return null;
}

// OpenRouter 401/402, a body saying credits are exhausted, or missing model config: the run
// can't continue. Everything else is recoverable.
export function isFatal(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { fatal?: unknown; status?: unknown; message?: unknown };
  if (e.fatal === true) return true;
  if (e.status === 401 || e.status === 402) return true;
  return typeof e.message === "string" && /credits?.{0,20}(exhausted|insufficient)|insufficient.{0,20}(credits?|funds|balance)/i.test(e.message);
}

function isRetryable(err: unknown): boolean {
  const e = err as { status?: unknown; name?: unknown };
  if (typeof e?.status === "number") return e.status === 429 || e.status >= 500;
  return e?.name === "APIConnectionTimeoutError" || e?.name === "APIConnectionError" || e?.name === "TimeoutError";
}

function rejectsJsonMode(err: unknown): boolean {
  const e = err as { status?: unknown; message?: unknown };
  return e?.status === 400 && typeof e.message === "string" && /response_format|json_object|json mode/i.test(e.message);
}

export function stripFences(s: string): string {
  const m = s.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : s.trim();
}

function safeJson(s: string): { ok: true; value: unknown } | { ok: false } {
  try { return { ok: true, value: JSON.parse(s) }; } catch { return { ok: false }; }
}

function fatalError(message: string) {
  return Object.assign(new Error(message), { fatal: true });
}

function modelFor(k: "MODEL_FAST" | "MODEL_STRONG"): string {
  try { return requireEnv(k); } catch (e) { throw fatalError((e as Error).message); }
}

let client: { key: string; sdk: OpenAI } | undefined;

function sdk(): OpenAI {
  let apiKey: string;
  try { apiKey = requireEnv("OPENROUTER_API_KEY"); } catch (e) { throw fatalError((e as Error).message); }
  if (client?.key !== apiKey) {
    client = {
      key: apiKey,
      sdk: new OpenAI({
        apiKey,
        baseURL: "https://openrouter.ai/api/v1",
        defaultHeaders: { "HTTP-Referer": getEnv().PUBLIC_BASE_URL, "X-Title": "Bridge" },
        maxRetries: 0,          // llm() owns retries and backoff
        fetch: httpFetch,
      }),
    };
  }
  return client.sdk;
}

async function callOpenRouter(body: CallBody, signal: AbortSignal): Promise<CallResult> {
  const t0 = Date.now();
  const res = await sdk().chat.completions.create({ ...body, stream: false }, { signal });
  return {
    content: res.choices[0]?.message?.content ?? "",
    ms: Date.now() - t0,
    usage: { prompt_tokens: res.usage?.prompt_tokens ?? 0, completion_tokens: res.usage?.completion_tokens ?? 0 },
  };
}

// Tests only.
export function resetLlmForTests() { noJsonMode.clear(); client = undefined; }
