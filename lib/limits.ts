// Shared, process-wide concurrency pools (dev/docs/05-pipeline.md § Runner → Shared concurrency pools).
// Every network call goes through one of these; never Promise.all a list of calls directly.
import pLimit, { type LimitFunction } from "p-limit";

export type Limit = LimitFunction;

const g = globalThis as { __bridgePools?: { search: Limit; page: Limit; llmFast: Limit; llmStrong: Limit } };

export const pools = (g.__bridgePools ??= {
  search: pLimit(5),
  page: pLimit(6),
  llmFast: pLimit(8),
  llmStrong: pLimit(6),   // 3 concurrent runs: +6 s vs +9 s at 3 (07 § Concurrency); same calls
});
