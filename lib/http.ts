// The one seam for outgoing HTTP from search, pages and the LLM client, so tests can
// inject a fake fetch (or recorded responses) and never touch the network.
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
