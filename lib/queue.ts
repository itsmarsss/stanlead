// The orbit's priority work queue (dev/docs/05-pipeline.md § Step 4 → Work queue, #13).
// Higher priority runs first. Work items still go through the shared pools for their network
// calls; the queue only decides what starts next, and keeps the page caps (D23).
import type { StepCtx } from "./steps/types";

export type OrbitWork = { priority: number; kind: "wave" | "lead" | "aside" | "hooks"; dId?: string; run(): Promise<void> };

export interface OrbitQueue {
  push(w: OrbitWork): void;
  /** Pages still allowed for a target (wave + leads) or for the A side. */
  pagesLeft(dId: string | "aside"): number;
}

export type Queue = OrbitQueue & {
  /** Reserves one page of `key`'s budget, keeping `reserve` pages back (for the lead round). */
  takePage(key: string, reserve?: number): boolean;
  /** Adds `n` pages to `key`'s budget (the orbit's top-up for a thin target, D58). */
  grant(key: string, n: number): void;
  /** Drops waiting work that fails `keep`, and refuses such work from now on; the rest runs on. */
  keepOnly(keep: (w: OrbitWork) => boolean): void;
  /** No new work starts after this; work already running finishes. */
  stop(): void;
  stopped(): boolean;
  /** Resolves when nothing is queued or running (or the queue is stopped and nothing is running). */
  idle(): Promise<void>;
  /** The first fatal error a work item threw (bad key, no credits), if any. */
  fatal(): unknown;
  running(): number;
};

export function createQueue(o: { concurrency: number; caps: Record<string, number>; isFatal?: (e: unknown) => boolean; onSettled?: (w: OrbitWork) => void }): Queue {
  const waiting: OrbitWork[] = [];
  const used = new Map<string, number>();
  const extra = new Map<string, number>();
  const cap = (key: string) => (o.caps[key] ?? 0) + (extra.get(key) ?? 0);
  let keep: ((w: OrbitWork) => boolean) | undefined;
  let active = 0, halted = false, fatalErr: unknown;
  let waiters: (() => void)[] = [];

  const settle = () => {
    if (active === 0 && (halted || waiting.length === 0)) { const w = waiters; waiters = []; w.forEach(f => f()); }
  };

  const pump = () => {
    while (!halted && active < o.concurrency && waiting.length) {
      const w = waiting.shift()!;
      active++;
      Promise.resolve()
        .then(() => w.run())
        .catch(e => { if (o.isFatal?.(e) && fatalErr === undefined) { fatalErr = e; halted = true; } })
        .finally(() => { active--; o.onSettled?.(w); pump(); settle(); });
    }
    settle();
  };

  return {
    push(w) {
      if (halted || (keep && !keep(w))) return;
      // Stable: equal priorities keep their push order.
      let i = waiting.length;
      while (i > 0 && waiting[i - 1].priority < w.priority) i--;
      waiting.splice(i, 0, w);
      queueMicrotask(pump);
    },
    pagesLeft: key => Math.max(0, cap(key) - (used.get(key) ?? 0)),
    takePage(key, reserve = 0) {
      const n = used.get(key) ?? 0;
      if (n >= cap(key) - reserve) return false;
      used.set(key, n + 1);
      return true;
    },
    grant(key, n) { extra.set(key, (extra.get(key) ?? 0) + n); },
    keepOnly(fn) {
      keep = fn;
      for (let i = waiting.length - 1; i >= 0; i--) if (!fn(waiting[i])) waiting.splice(i, 1);
      settle();
    },
    stop() { halted = true; waiting.length = 0; settle(); },
    stopped: () => halted,
    idle: () => new Promise<void>(resolve => { waiters.push(resolve); queueMicrotask(pump); }),
    fatal: () => fatalErr,
    running: () => active,
  };
}

type Registrar = (q: OrbitQueue, ctx: StepCtx) => void;

const registrars: Registrar[] = [];

/**
 * Extension point for work that runs inside the orbit step's queue: #14 registers the A side
 * (priority 90) and #16 the hooks prefetch (priority 10), each from its own file with one import
 * line in lib/steps/4-orbit.ts. Registering the same function twice is a no-op.
 */
export function registerOrbitWork(fn: Registrar): void {
  if (!registrars.includes(fn)) registrars.push(fn);
}

export const orbitRegistrars = (): readonly Registrar[] => registrars;
