// The in-memory transport behind /dev/phone (#58). Inbound arrives from POST /api/sms/sim;
// outbound (and the sender's own texts, so a reload shows the whole thread) is pushed to
// GET /api/sms/sim/stream?from=. Kept on globalThis so Next dev reloads share one instance.
import type { InboundHandler, Transport } from "./transport";

export type SimMessage = { dir: "in" | "out"; text: string; at: number };
type Listener = (m: SimMessage) => void;

const HISTORY = 200;

export type SimTransport = Transport & {
  receive(from: string, text: string): Promise<void>;
  subscribe(handle: string, fn: Listener): () => void;
  history(handle: string): SimMessage[];
};

export function createSim(): SimTransport {
  const handlers: InboundHandler[] = [];
  const threads = new Map<string, SimMessage[]>();
  const listeners = new Map<string, Set<Listener>>();

  const push = (handle: string, m: SimMessage) => {
    const t = threads.get(handle) ?? [];
    t.push(m);
    if (t.length > HISTORY) t.shift();
    threads.set(handle, t);
    for (const fn of listeners.get(handle) ?? []) fn(m);
  };

  return {
    async send(to, text) { push(to, { dir: "out", text, at: Date.now() }); },
    onInbound(handler) { handlers.push(handler); },
    async receive(from, text) {
      push(from, { dir: "in", text, at: Date.now() });
      for (const h of handlers) await h(from, text);
    },
    subscribe(handle, fn) {
      const set = listeners.get(handle) ?? new Set();
      set.add(fn);
      listeners.set(handle, set);
      return () => { set.delete(fn); };
    },
    history: handle => [...(threads.get(handle) ?? [])],
  };
}

const g = globalThis as { __bridgeSim?: SimTransport };
export const simTransport = (): SimTransport => (g.__bridgeSim ??= createSim());
