// The one seam for outgoing HTTP from search, pages and the LLM client, so tests can
// inject a fake fetch (or recorded responses) and never touch the network.
import { timingSafeEqual } from "node:crypto";
import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

type Fetch = typeof fetch;

let impl: Fetch | undefined;

export const httpFetch: Fetch = (input, init) => (impl ?? fetch)(input, init);

export function setFetchForTests(f: Fetch | undefined) { impl = f; }

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise(resolve => {
    const id = setTimeout(done, ms);
    function done() { clearTimeout(id); signal?.removeEventListener("abort", done); resolve(); }
    signal?.addEventListener("abort", done, { once: true });
  });
}

// Timeouts and signal combination built on AbortController + setTimeout instead of
// AbortSignal.timeout()/AbortSignal.any(). A native timeout signal that is only reachable
// through AbortSignal.any() can be garbage-collected before it fires, which let a page read
// hang for 50 s and a 40 s step run for 79 s in the first live run. Here the pending timer
// holds the controller, and each source's listener holds the combined controller.
export function timeoutSignal(ms: number): AbortSignal {
  const c = new AbortController();
  const id = setTimeout(() => c.abort(new DOMException("The operation timed out.", "TimeoutError")), ms);
  c.signal.addEventListener("abort", () => clearTimeout(id), { once: true });
  return c.signal;
}

/**
 * A timeout signal whose deadline can be pushed back while it hasn't fired (the orbit's top-up,
 * D58). Same timer-holds-the-controller shape as timeoutSignal, so it can't be collected early.
 */
export function extendableTimeout(ms: number): { signal: AbortSignal; extend(by: number): void } {
  const c = new AbortController();
  let end = Date.now() + ms;
  const fire = () => c.abort(new DOMException("The operation timed out.", "TimeoutError"));
  let id = setTimeout(fire, ms);
  c.signal.addEventListener("abort", () => clearTimeout(id), { once: true });
  return {
    signal: c.signal,
    extend(by) {
      if (c.signal.aborted || by <= 0) return;
      clearTimeout(id);
      end += by;
      id = setTimeout(fire, Math.max(0, end - Date.now()));
    },
  };
}

export function anySignal(...signals: (AbortSignal | undefined)[]): AbortSignal {
  const list = signals.filter((s): s is AbortSignal => !!s);
  const c = new AbortController();
  const already = list.find(s => s.aborted);
  if (already) { c.abort(already.reason); return c.signal; }
  const onAbort = (e: Event) => {
    for (const s of list) s.removeEventListener("abort", onAbort);
    c.abort((e.target as AbortSignal).reason);
  };
  for (const s of list) s.addEventListener("abort", onAbort, { once: true });
  return c.signal;
}

// ---- SSRF guard ----
// User links and links found on pages are fetched by this server, so a URL must not reach the
// host itself, the private network, or a cloud metadata endpoint. Checked before every request
// and again on every redirect hop (lib/fetchPage.ts follows redirects by hand).

type Lookup = (host: string) => Promise<string[]>;
let lookupImpl: Lookup | undefined;
// Tests: a fake resolver. With a fake fetch installed and no fake resolver, DNS is skipped.
export function setLookupForTests(f: Lookup | undefined) { lookupImpl = f; }

const v4ToInt = (ip: string) => ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
const V4_BLOCKS: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const V4_RANGES = V4_BLOCKS.map(([base, bits]) => {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return { net: (v4ToInt(base) & mask) >>> 0, mask };
});

// The 8 16-bit groups of an IPv6 address (expands "::" and a trailing dotted IPv4).
function v6Groups(ip: string): number[] | undefined {
  let s = ip.toLowerCase().split("%")[0];
  const tail = /(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (tail) {
    const n = v4ToInt(tail[1]);
    s = s.slice(0, -tail[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, rest] = s.split("::");
  const h = head ? head.split(":") : [];
  const r = rest !== undefined ? (rest ? rest.split(":") : []) : [];
  const fill = rest !== undefined ? 8 - h.length - r.length : 0;
  const all = [...h, ...Array(Math.max(0, fill)).fill("0"), ...r].map(x => parseInt(x, 16));
  return all.length === 8 && all.every(x => Number.isInteger(x) && x >= 0 && x <= 0xffff) ? all : undefined;
}

/** True for loopback, private, link-local, CGNAT, multicast, reserved and metadata addresses. */
export function isPrivateIp(ip: string): boolean {
  const kind = isIP(ip.split("%")[0]);
  if (kind === 4) {
    const n = v4ToInt(ip);
    return V4_RANGES.some(r => ((n & r.mask) >>> 0) === r.net) || n === 0xffffffff;
  }
  if (kind !== 6) return true;   // not an address at all: refuse
  const g = v6Groups(ip);
  if (!g) return true;
  if (g.every(x => x === 0)) return true;                                  // ::
  if (g.slice(0, 7).every(x => x === 0) && g[7] === 1) return true;         // ::1
  const embedded = () => `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  if (g.slice(0, 5).every(x => x === 0) && g[5] === 0xffff) return isPrivateIp(embedded());   // ::ffff:a.b.c.d
  if (g.slice(0, 6).every(x => x === 0)) return isPrivateIp(embedded());                      // ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return isPrivateIp(embedded());                       // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true;   // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true;   // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true;   // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return true;   // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true;   // documentation
  return false;
}

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".localdomain", ".home.arpa", ".lan"];

/** Why a URL may not be fetched (scheme, credentials, host name or literal IP), or undefined. No DNS. */
export function urlBlockReason(raw: string): string | undefined {
  let u: URL;
  try { u = new URL(raw); } catch { return "not a URL"; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return `scheme ${u.protocol}`;
  if (u.username || u.password) return "credentials in URL";
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (!host) return "no host";
  if (isIP(host)) return isPrivateIp(host) ? `private address ${host}` : undefined;
  if (host === "localhost" || BLOCKED_SUFFIXES.some(s => host.endsWith(s))) return `internal host ${host}`;
  if (!host.includes(".")) return `single-label host ${host}`;   // "metadata", Docker / Railway service names
  return undefined;
}

/** urlBlockReason plus a DNS check: every address the name resolves to must be public. */
export async function publicUrlBlockReason(raw: string): Promise<string | undefined> {
  const sync = urlBlockReason(raw);
  if (sync) return sync;
  const host = new URL(raw).hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
  if (isIP(host)) return undefined;
  if (!lookupImpl && impl) return undefined;   // a test's fake fetch: no real DNS
  let addrs: string[];
  try {
    addrs = lookupImpl ? await lookupImpl(host) : (await dnsLookup(host, { all: true, verbatim: true })).map(a => a.address);
  } catch { return `unresolvable host ${host}`; }
  if (!addrs.length) return `unresolvable host ${host}`;
  const bad = addrs.find(isPrivateIp);
  return bad ? `${host} resolves to private address ${bad}` : undefined;
}

// ---- Abuse limits for the public URL ----
// In-memory, per process (the app runs as exactly one instance, D18). A token bucket per client
// IP and route group; a team allowlist (RATE_LIMIT_ALLOW_IPS) or header secret (x-bridge-team:
// TEAM_SECRET) skips the buckets and the stream cap.

export type Bucket = "run" | "paths" | "know" | "cards" | "llm" | "sms" | "crm";
// Per-minute budgets as multiples of RATE_LIMIT_PER_MIN (the run budget). Taps come in bursts.
const BUCKET_SCALE: Record<Bucket, number> = { run: 1, paths: 1, llm: 2, cards: 3, sms: 3, know: 12, crm: 12 };

const intEnv = (name: string, dflt: number) => {
  const n = Number(process.env[name]?.trim() || NaN);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt;
};
const csvEnv = (name: string) => (process.env[name] ?? "").split(",").map(s => s.trim()).filter(Boolean);

/** The client's IP: Railway's X-Real-IP, else the last X-Forwarded-For hop (the one our proxy added). */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const xff = req.headers.get("x-forwarded-for")?.split(",").map(s => s.trim()).filter(Boolean);
  return xff?.at(-1) ?? "local";
}

const constEq = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The demo team: an allowlisted IP or the bypass header. */
export function isTeam(req: Request): boolean {
  const secret = process.env.TEAM_SECRET?.trim();
  const given = req.headers.get("x-bridge-team");
  if (secret && given && constEq(given, secret)) return true;
  return csvEnv("RATE_LIMIT_ALLOW_IPS").includes(clientIp(req));
}

// The route tests call handlers hundreds of times from one "IP": the limits are opt-in there.
const OFF_IN_TESTS = process.env.NODE_ENV === "test";

type Tokens = { tokens: number; at: number };
const gl = globalThis as { __bridgeBuckets?: Map<string, Tokens>; __bridgeStreams?: Map<string, number> };
const buckets = (gl.__bridgeBuckets ??= new Map());
const streams = (gl.__bridgeStreams ??= new Map());

/** Takes one token from `key`'s bucket (capacity `perMin`, refilled continuously). False = over the limit. */
export function takeToken(key: string, perMin: number, now = Date.now()): boolean {
  if (perMin <= 0) return true;   // 0 disables the limit
  const b = buckets.get(key) ?? { tokens: perMin, at: now };
  b.tokens = Math.min(perMin, b.tokens + ((now - b.at) / 60_000) * perMin);
  b.at = now;
  if (buckets.size > 50_000) buckets.clear();   // a flood of distinct keys never grows memory unbounded
  if (b.tokens < 1) { buckets.set(key, b); return false; }
  b.tokens -= 1;
  buckets.set(key, b);
  return true;
}

const tooMany = (msg: string) =>
  Response.json({ error: msg }, { status: 429, headers: { "Retry-After": "60" } });

/**
 * The guard at the top of a public route: a 413 when Content-Length is over `maxBytes`, a 429
 * when the client's bucket is empty, else null (go on).
 */
export function guard(req: Request, bucket: Bucket, maxBytes = 64 * 1024): Response | null {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(len) && len > maxBytes) return Response.json({ error: `Request body is over ${Math.round(maxBytes / 1024)} KB` }, { status: 413 });
  if (isTeam(req)) return null;
  const perMin = intEnv("RATE_LIMIT_PER_MIN", OFF_IN_TESTS ? 0 : 10) * BUCKET_SCALE[bucket];
  if (takeToken(`${bucket}:${clientIp(req)}`, perMin)) return null;
  return tooMany("Too many requests from your network. Wait a minute and try again.");
}

/**
 * Caps concurrent SSE streams per IP (SSE_MAX_PER_IP, default 20). Wraps an SSE response so its
 * slot is released when the stream ends or the client leaves; a 429 when the IP is at the cap.
 */
export function limitStream(req: Request, open: () => Response | Promise<Response>): Response | Promise<Response> {
  const max = intEnv("SSE_MAX_PER_IP", OFF_IN_TESTS ? 0 : 20);
  if (max <= 0 || isTeam(req)) return open();
  const ip = clientIp(req);
  const n = streams.get(ip) ?? 0;
  if (n >= max) return tooMany("Too many open streams from your network. Close a tab and try again.");
  streams.set(ip, n + 1);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    const left = (streams.get(ip) ?? 1) - 1;
    if (left <= 0) streams.delete(ip); else streams.set(ip, left);
  };
  req.signal?.addEventListener("abort", release, { once: true });
  const wrap = (res: Response): Response => {
    if (!res.body) { release(); return res; }
    const reader = res.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(ctrl) {
        try {
          const { value, done } = await reader.read();
          if (done) { release(); ctrl.close(); return; }
          ctrl.enqueue(value);
        } catch (err) { release(); ctrl.error(err); }
      },
      cancel(reason) { release(); return reader.cancel(reason); },
    });
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  };
  try {
    const out = open();
    return out instanceof Promise ? out.then(wrap, e => { release(); throw e; }) : wrap(out);
  } catch (e) { release(); throw e; }
}

// Tests only.
export function resetLimitsForTests() { buckets.clear(); streams.clear(); }
export const openStreamsForTests = (ip: string) => streams.get(ip) ?? 0;
