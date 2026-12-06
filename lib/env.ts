// Every variable in dev/env.example, validated lazily: mock mode and the UI boot with an
// empty .env.local, and a missing key only throws when a live feature asks for it.
import { z } from "zod";

const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const str = () => z.preprocess(blankToUndef, z.string().optional());
const csv = (dflt: string) =>
  z.preprocess(blankToUndef, z.string().default(dflt)).transform(s => s.split(",").map(x => x.trim()).filter(Boolean));
const int = (dflt: number) => z.preprocess(blankToUndef, z.coerce.number().int().positive().default(dflt));
const provider = z.enum(["exa", "tavily", "brave"]);

export const EnvSchema = z.object({
  OPENROUTER_API_KEY: str(),
  MODEL_FAST: str(),
  MODEL_STRONG: str(),
  MODEL_VISION: str(),

  SEARCH_PROVIDER: z.preprocess(blankToUndef, provider.default("exa")),
  SEARCH_API_KEY: str(),
  SEARCH_FALLBACK: z.preprocess(blankToUndef, provider.optional()),
  SEARCH_FALLBACK_KEY: str(),
  EXA_API_KEY: str(),            // Exa's own variable name; used when SEARCH_API_KEY is empty

  JINA_API_KEY: str(),
  BLOCK_DOMAINS: csv("pinterest.com,quora.com"),
  SNIPPET_ONLY_DOMAINS: csv("linkedin.com"),
  JINA_DOMAINS: csv("x.com,twitter.com,instagram.com,tiktok.com,youtube.com"),

  PUBLIC_BASE_URL: z.preprocess(blankToUndef, z.string().url().default("http://localhost:3000")),
  DATA_DIR: z.preprocess(blankToUndef, z.string().default("./data")),
  CACHE_PATH: z.preprocess(blankToUndef, z.string().default("./data/bridge.db")),
  MESSAGING: z.preprocess(blankToUndef, z.enum(["sim", "bluebubbles", "pingram"]).default("sim")),   // Text StanLead transport (#58, #59, D64)
  BLUEBUBBLES_URL: str(),        // MESSAGING=bluebubbles (#59): the server's public URL, no trailing path
  BLUEBUBBLES_PASSWORD: str(),
  SMS_WEBHOOK_SECRET: str(),     // the ?secret= on the BlueBubbles webhook to /api/sms/inbound
  AUTH_SECRET: str(),            // D65: peppers the phone login codes' hashes (empty = random per server start)
  PINGRAM_API_KEY: str(),        // MESSAGING=pingram (D64): real SMS through Pingram
  PINGRAM_BASE_URL: z.preprocess(blankToUndef, z.string().url().optional()),   // region, e.g. https://api.ca.pingram.io; unset = US
  PINGRAM_SMS_TYPE: z.preprocess(blankToUndef, z.string().default("stanlead_reply")),   // Pingram notification type (created on first send)
  PINGRAM_WEBHOOK_SECRET: str(), // the endpoint's signing secret (pingram_whsecret_…) for /api/sms/pingram
  MEMORY: z.preprocess(blankToUndef, z.enum(["0", "1"]).default("1")).transform(v => v === "1"),   // D40: remember who each user taps
  // Abuse limits for the public URL (07 § Security on the public URL). lib/http.ts reads these
  // from process.env on each request; they are listed here so a bad value fails loudly.
  RATE_LIMIT_PER_MIN: z.preprocess(blankToUndef, z.coerce.number().int().min(0).optional()),
  SSE_MAX_PER_IP: z.preprocess(blankToUndef, z.coerce.number().int().min(0).optional()),
  RATE_LIMIT_ALLOW_IPS: str(),
  TEAM_SECRET: str(),            // x-bridge-team header: skips the limits, allows pinning in production
  ALLOW_MOCK: z.preprocess(blankToUndef, z.enum(["0", "1"]).default("0")).transform(v => v === "1"),

  REPLAY_SPEED: z.preprocess(blankToUndef, z.coerce.number().positive().default(0.35)),
  TARGETS: int(3),
  MAX_PAGES_PER_TARGET: int(10),
  MAX_PAGES_ASIDE: int(8),

  LLM_REASONING_EFFORT: z.preprocess(blankToUndef, z.enum(["low", "medium", "high", "default"]).default("low")),
  LOG_LEVEL: z.preprocess(blankToUndef, z.enum(["debug", "info", "warn", "error"]).default("info")),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(withDerivedDefaults(process.env));
  if (!parsed.success) {
    // Name the variables, never their values: some of them are secrets.
    const bad = parsed.error.issues.map(i => i.path.join(".")).join(", ");
    throw new Error(`Invalid environment variables: ${bad}`);
  }
  cached = parsed.data;
  return cached;
}

// Local dev on another port (`PORT=3001 npm run dev`): with PUBLIC_BASE_URL unset, Text StanLead
// links follow the port instead of pointing at :3000. A set PUBLIC_BASE_URL always wins.
export function withDerivedDefaults(env: Record<string, string | undefined>): Record<string, string | undefined> {
  const port = env.PORT?.trim();
  if (env.PUBLIC_BASE_URL?.trim() || !port || !/^\d{1,5}$/.test(port)) return env;
  return { ...env, PUBLIC_BASE_URL: `http://localhost:${port}` };
}

// True for http(s)://localhost, 127.0.0.1, 0.0.0.0 or [::1], with any port or path.
export const isLocalUrl = (url: string) => /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?:[:/]|$)/i.test(url);

type SecretKey = "OPENROUTER_API_KEY" | "MODEL_FAST" | "MODEL_STRONG" | "MODEL_VISION" | "SEARCH_API_KEY" | "SEARCH_FALLBACK_KEY" | "EXA_API_KEY" | "JINA_API_KEY"
  | "BLUEBUBBLES_URL" | "BLUEBUBBLES_PASSWORD" | "SMS_WEBHOOK_SECRET" | "TEAM_SECRET"
  | "PINGRAM_API_KEY" | "PINGRAM_WEBHOOK_SECRET";

// For live features: throws a clear error naming the missing variable.
export function requireEnv(key: SecretKey): string {
  const v = getEnv()[key];
  if (!v) throw new Error(`${key} is not set. Add it to .env.local (see dev/env.example).`);
  return v;
}

// Tests only: forget the cached parse so a changed process.env is re-read.
export function resetEnvForTests() { cached = undefined; }
