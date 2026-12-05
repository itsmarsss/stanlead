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

// AbortSignal.any over the defined signals (Node 20+).
export function anySignal(...signals: (AbortSignal | undefined)[]): AbortSignal {
  return AbortSignal.any(signals.filter((s): s is AbortSignal => !!s));
}
