import { describe, expect, it } from "vitest";
import { anySignal, extendableTimeout, timeoutSignal } from "./http";

describe("timeoutSignal / anySignal", () => {
  it("timeoutSignal aborts with a TimeoutError", async () => {
    const s = timeoutSignal(20);
    await new Promise(r => setTimeout(r, 40));
    expect(s.aborted).toBe(true);
    expect((s.reason as Error).name).toBe("TimeoutError");
  });
  it("anySignal fires when any source does, with that reason, and only reachable through it", async () => {
    const c = new AbortController();
    let combined: AbortSignal | undefined = anySignal(c.signal, timeoutSignal(30));
    const seen = new Promise<string>(r => combined!.addEventListener("abort", e => r(((e.target as AbortSignal).reason as Error).name), { once: true }));
    combined = undefined;                         // nothing else holds it, like a fetch in flight
    (globalThis as { gc?: () => void }).gc?.();
    expect(await seen).toBe("TimeoutError");
  });
  it("anySignal is already aborted if a source is", () => {
    const c = new AbortController(); c.abort(new Error("stop"));
    expect(anySignal(undefined, c.signal).aborted).toBe(true);
  });
});

describe("extendableTimeout (D58)", () => {
  it("fires at its deadline, later by however much it was extended", async () => {
    const t = extendableTimeout(30);
    t.extend(40);
    await new Promise(r => setTimeout(r, 45));
    expect(t.signal.aborted).toBe(false);
    await new Promise(r => setTimeout(r, 45));
    expect(t.signal.aborted).toBe(true);
    expect((t.signal.reason as Error).name).toBe("TimeoutError");
    t.extend(1_000);                              // too late: stays aborted
    expect(t.signal.aborted).toBe(true);
  });
});
