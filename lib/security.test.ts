// Security hardening for the public URL: the SSRF guard (lib/http.ts + lib/fetchPage.ts), the
// rate limiter and stream cap, the card token compare, and the webhook body cap.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCacheForTests } from "./cache";
import { newBridgeToken, newCardId, tokenOk } from "./cards";
import { resetEnvForTests } from "./env";
import { fetchPage } from "./fetchPage";
import {
  clientIp, guard, isPrivateIp, limitStream, openStreamsForTests, publicUrlBlockReason, resetLimitsForTests,
  setFetchForTests, setLookupForTests, takeToken, urlBlockReason,
} from "./http";
import { handleWebhook } from "./messaging/inbound";

const LONG = "Maya Lee and Jordan Park spoke on a panel at Creator Week about brand-creator trust. ".repeat(8);
const html = (body: string) => new Response(`<html><body><article><p>${body}</p></article></body></html>`, { status: 200, headers: { "content-type": "text/html" } });

beforeEach(() => { clearCacheForTests(); resetLimitsForTests(); });
afterEach(() => { setFetchForTests(undefined); setLookupForTests(undefined); vi.unstubAllEnvs(); resetEnvForTests(); });

describe("SSRF: isPrivateIp", () => {
  it.each([
    "127.0.0.1", "127.255.0.9", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "0.0.0.0", "100.64.0.1", "224.0.0.1", "255.255.255.255",
    "::1", "::", "fc00::1", "fd12:3456::1", "fe80::1", "fe80::1%eth0", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe",
    "64:ff9b::a9fe:a9fe", "ff02::1", "not-an-ip",
  ])("blocks %s", ip => expect(isPrivateIp(ip)).toBe(true));
  it.each(["8.8.8.8", "172.32.0.1", "172.15.255.255", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", ip =>
    expect(isPrivateIp(ip)).toBe(false));
});

describe("SSRF: urlBlockReason", () => {
  it.each([
    "http://127.0.0.1/", "http://localhost:3000/api/health", "http://LOCALHOST./x", "http://[::1]/", "http://[::ffff:127.0.0.1]/",
    "http://169.254.169.254/latest/meta-data/", "http://metadata.google.internal/computeMetadata/v1/", "http://bridge.railway.internal/",
    "http://0.0.0.0:8080/", "http://2130706433/", "http://0x7f.1/", "http://10.0.0.5/", "http://192.168.0.1/", "http://172.20.1.1/",
    "http://[fe80::1]/", "http://[fd00::1]/", "http://metadata/", "http://printer.local/",
    "file:///etc/passwd", "ftp://example.com/", "gopher://example.com/", "javascript:alert(1)", "data:text/html,hi",
    "http://user:pass@example.com/", "not a url",
  ])("blocks %s", u => expect(urlBlockReason(u)).toBeTruthy());
  it.each(["https://stan.store/kay", "http://example.com/a?b=c", "https://8.8.8.8/", "https://[2606:4700:4700::1111]/"])("allows %s", u =>
    expect(urlBlockReason(u)).toBeUndefined());
});

describe("SSRF: DNS", () => {
  it("blocks a public-looking name that resolves to a private address", async () => {
    setLookupForTests(async h => (h === "evil.example" ? ["93.184.216.34", "127.0.0.1"] : ["93.184.216.34"]));
    expect(await publicUrlBlockReason("https://evil.example/")).toMatch(/private address 127\.0\.0\.1/);
    expect(await publicUrlBlockReason("https://good.example/")).toBeUndefined();
  });
  it("blocks a name that doesn't resolve", async () => {
    setLookupForTests(async () => { throw new Error("ENOTFOUND"); });
    expect(await publicUrlBlockReason("https://nowhere.example/")).toMatch(/unresolvable/);
  });
});

describe("SSRF: fetchPage", () => {
  it("never requests an internal URL directly", async () => {
    const seen: string[] = [];
    setFetchForTests(async input => { seen.push(String(input)); return new Response("", { status: 404 }); });
    expect(await fetchPage("http://169.254.169.254/latest/meta-data/")).toBeNull();
    expect(await fetchPage("http://localhost:3000/api/run/x")).toBeNull();
    expect(seen.filter(u => !u.startsWith("https://r.jina.ai/"))).toEqual([]);
    expect(seen.some(u => u.includes("169.254") || u.includes("localhost"))).toBe(false);   // not even through Jina
  });

  it("drops a redirect to a private address without requesting it", async () => {
    const seen: string[] = [];
    setFetchForTests(async input => {
      const u = String(input);
      seen.push(u);
      if (u.startsWith("https://r.jina.ai/")) return new Response("", { status: 404 });
      if (u === "https://short.example/a") return new Response(null, { status: 302, headers: { location: "http://127.0.0.1:3000/admin" } });
      if (u === "https://short.example/b") return new Response(null, { status: 301, headers: { location: "https://rebind.example/x" } });
      return html(LONG);
    });
    setLookupForTests(async h => (h === "rebind.example" ? ["10.0.0.7"] : ["93.184.216.34"]));
    expect(await fetchPage("https://short.example/a")).toBeNull();
    expect(await fetchPage("https://short.example/b")).toBeNull();
    expect(seen.some(u => u.startsWith("http://127.0.0.1") || u.startsWith("https://rebind.example"))).toBe(false);
  });

  it("still reads a public page after a public redirect", async () => {
    setFetchForTests(async input => {
      const u = String(input);
      if (u === "https://short.example/c") return new Response(null, { status: 302, headers: { location: "https://real.example/page" } });
      if (u === "https://real.example/page") return html(LONG);
      return new Response("", { status: 404 });
    });
    setLookupForTests(async () => ["93.184.216.34"]);
    expect(await fetchPage("https://short.example/c")).toMatchObject({ via: "direct" });
  });
});

describe("rate limiter", () => {
  const req = (ip: string, headers: Record<string, string> = {}) =>
    new Request("http://x.example/api/run", { method: "POST", headers: { "x-real-ip": ip, ...headers } });

  it("token bucket: capacity, then 429, then refills", () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) expect(takeToken("k", 3, t)).toBe(true);
    expect(takeToken("k", 3, t)).toBe(false);
    expect(takeToken("k", 3, t + 20_000)).toBe(true);    // a third of a minute = one token
    expect(takeToken("k", 3, t + 20_000)).toBe(false);
    expect(takeToken("other", 3, t)).toBe(true);
    expect(takeToken("k", 0, t)).toBe(true);             // 0 disables
  });

  it("guard: RATE_LIMIT_PER_MIN runs per IP, a 429 with a clear message", async () => {
    vi.stubEnv("RATE_LIMIT_PER_MIN", "2");
    expect(guard(req("1.2.3.4"), "run")).toBeNull();
    expect(guard(req("1.2.3.4"), "run")).toBeNull();
    const res = guard(req("1.2.3.4"), "run")!;
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Too many requests/);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(guard(req("5.6.7.8"), "run")).toBeNull();      // another IP has its own bucket
    expect(guard(req("1.2.3.4"), "know")).toBeNull();     // and another route group too
  });

  it("guard: the team allowlist and bypass header skip the limit", () => {
    vi.stubEnv("RATE_LIMIT_PER_MIN", "1");
    vi.stubEnv("RATE_LIMIT_ALLOW_IPS", "9.9.9.9");
    vi.stubEnv("TEAM_SECRET", "team-secret");
    for (let i = 0; i < 5; i++) expect(guard(req("9.9.9.9"), "run")).toBeNull();
    for (let i = 0; i < 5; i++) expect(guard(req("4.4.4.4", { "x-bridge-team": "team-secret" }), "run")).toBeNull();
    expect(guard(req("4.4.4.4", { "x-bridge-team": "wrong" }), "run")).toBeNull();
    expect(guard(req("4.4.4.4", { "x-bridge-team": "wrong" }), "run")!.status).toBe(429);
  });

  it("guard: a body over the cap is a 413", () => {
    const r = new Request("http://x.example/api/run", { method: "POST", headers: { "content-length": "999999" } });
    expect(guard(r, "run")!.status).toBe(413);
  });

  it("clientIp prefers X-Real-IP, then the last forwarded hop", () => {
    expect(clientIp(new Request("http://x/", { headers: { "x-real-ip": "1.1.1.1", "x-forwarded-for": "6.6.6.6" } }))).toBe("1.1.1.1");
    expect(clientIp(new Request("http://x/", { headers: { "x-forwarded-for": "6.6.6.6, 2.2.2.2" } }))).toBe("2.2.2.2");
    expect(clientIp(new Request("http://x/"))).toBe("local");
  });

  it("limitStream caps open streams per IP and frees a slot when one closes", async () => {
    vi.stubEnv("SSE_MAX_PER_IP", "2");
    const sse = () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("data: 1\n\n")); } }));
    const a = await limitStream(req("3.3.3.3"), sse);
    await limitStream(req("3.3.3.3"), sse);
    expect(openStreamsForTests("3.3.3.3")).toBe(2);
    expect((await limitStream(req("3.3.3.3"), sse)).status).toBe(429);
    await a.body!.cancel();
    expect(openStreamsForTests("3.3.3.3")).toBe(1);
    const done = await limitStream(req("3.3.3.3"), () => new Response("data: x\n\n"));
    await done.text();
    expect(openStreamsForTests("3.3.3.3")).toBe(1);
  });
});

describe("card token", () => {
  it("has 128 bits and the id is not sequential", () => {
    expect(newBridgeToken()).toMatch(/^[0-9a-f]{32}$/);
    const ids = new Set(Array.from({ length: 200 }, newCardId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{10}$/);
  });
  it("tokenOk: exact match only, any length, never throws", () => {
    const t = newBridgeToken();
    expect(tokenOk(t, t)).toBe(true);
    expect(tokenOk(t, t.slice(0, -1))).toBe(false);
    expect(tokenOk(t, t + "0")).toBe(false);
    expect(tokenOk(t, "")).toBe(false);
    expect(tokenOk(t, null)).toBe(false);
    expect(tokenOk(t, undefined)).toBe(false);
    expect(tokenOk(t, "é".repeat(16))).toBe(false);
  });
});

describe("webhook body cap", () => {
  const deps = { secret: "s3cret", seen: () => true, deliver: vi.fn(), debug: () => {} };
  it("413 for a body over the cap, 400 for bad JSON, 403 for a bad secret", async () => {
    const big = new Request("http://x/api/sms/inbound?secret=s3cret", { method: "POST", body: "x".repeat(300 * 1024) });
    expect((await handleWebhook(big, deps)).status).toBe(413);
    const bad = new Request("http://x/api/sms/inbound?secret=s3cret", { method: "POST", body: "{not json" });
    expect((await handleWebhook(bad, deps)).status).toBe(400);
    const wrong = new Request("http://x/api/sms/inbound?secret=nope", { method: "POST", body: "{}" });
    expect((await handleWebhook(wrong, deps)).status).toBe(403);
  });
});

describe("pin on the public host", () => {
  it("production: 403 without the team secret", async () => {
    const { POST } = await import("../app/api/run/[id]/pin/route");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TEAM_SECRET", "team-secret");
    const ctx = { params: Promise.resolve({ id: "r_missing" }) };
    const anon = await POST(new Request("http://x/api/run/r_missing/pin", { method: "POST", body: JSON.stringify({ label: "demo" }) }), ctx);
    expect(anon.status).toBe(403);
    const team = await POST(new Request("http://x/api/run/r_missing/pin", { method: "POST", headers: { "x-bridge-team": "team-secret" }, body: JSON.stringify({ label: "demo" }) }), ctx);
    expect(team.status).toBe(404);   // past the gate: the run doesn't exist
  });
});
