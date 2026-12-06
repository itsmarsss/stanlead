// npm run smoke [-- https://<app>.up.railway.app]
// After a deploy: GET /api/health, GET /, and 5 s of the mock run stream (/api/mock-run, needs
// ALLOW_MOCK=1). Builds nothing and needs no keys. Exits 1 if any check fails.
// Base URL: the argument, else SMOKE_URL, else http://localhost:$PORT (3000).
const STREAM_MS = 5_000;
const base = (process.argv[2] ?? process.env.SMOKE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/+$/, "");
let failed = 0;
const report = (ok: boolean, name: string, detail: string) => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(8)}  ${detail}`);
};

async function health() {
  try {
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(10_000) });
    const body = await res.json().catch(() => ({})) as { ok?: boolean; db?: boolean; version?: string; uptime?: number };
    report(res.ok && body.ok === true && body.db === true, "health", `HTTP ${res.status} ${JSON.stringify(body)}`);
  } catch (e) { report(false, "health", (e as Error).message); }
}

async function home() {
  try {
    const res = await fetch(base + "/", { signal: AbortSignal.timeout(15_000) });
    await res.body?.cancel();
    report(res.ok, "home", `HTTP ${res.status}`);
  } catch (e) { report(false, "home", (e as Error).message); }
}

// Reads the stream for STREAM_MS and counts `data:` events; proves SSE passes the proxy unbuffered.
async function stream() {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), STREAM_MS);
  let events = 0;
  try {
    const res = await fetch(`${base}/api/mock-run?phase=1&speed=0.35`, { signal: ctrl.signal });
    if (res.status === 404) { await res.body?.cancel(); return report(false, "stream", "404: ALLOW_MOCK is not 1 on this deploy"); }
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("text/event-stream")) { await res.body?.cancel(); return report(false, "stream", `HTTP ${res.status} ${type}`); }
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      events += (dec.decode(value, { stream: true }).match(/^data: /gm) ?? []).length;
    }
  } catch (e) {
    if (!ctrl.signal.aborted) return report(false, "stream", (e as Error).message);
  } finally { clearTimeout(timer); }
  report(events > 0, "stream", `${events} events in ${STREAM_MS / 1000} s`);
}

async function main() {
  console.log(`Smoke test against ${base}`);
  await health();
  await home();
  await stream();
  console.log(failed ? `${failed} check(s) failed` : "All checks passed");
  process.exit(failed ? 1 : 0);
}

main();
