// Runs eval goals in-process (like npm run cli) and checks them with eval/checks.ts (#25).
// Offline: the hand-written world in eval/fixtures/research/world.ts behind the fake network,
// on whatever database the caller set up (run.ts uses an in-memory one). Its numbers are
// SYNTHETIC. Live: the real network through llm()/search()/fetchPage(), with keys.
// The caller sets the environment before the first call (lib/env.ts reads it lazily).
import { get, cacheKey, put } from "../lib/cache";
import { createCard, getPublicCard, isCardError } from "../lib/cards";
import type { RunEvent } from "../lib/events";
import { setFetchForTests } from "../lib/http";
import { registry } from "../lib/registry";
import { applyKnow, createRun, phase2 } from "../lib/runner";
import { canonicalUrl } from "../lib/search";
import { fakeNet, type FakeWorld } from "../lib/testing/fakeFetch";
import type { Page, Profile, RunSnapshot, RunStats } from "../lib/types";
import { DEMO_TAPS, GOAL, PROFILE, world as fakeWorld } from "./fixtures/research/world";
import {
  auditReplies, blockingFailures, checkExpected, checkTargetView, demoPathInTop3, median, outputChecks, recognised, timings,
  type Caught, type CheckResult, type Expect, type ModelCall, type PageText, type Timings,
} from "./checks";

export type EvalGoal = { id: string; profile: Profile; goal: string; knows: string[]; expect?: Expect };

export type GoalReport = {
  id: string; goal: string; runId?: string; status: string; error?: string;
  knows: string[]; tapped: string[]; recognised: string[];
  timings: Timings; demoPathTop3: boolean | null; paths: number;
  stats?: RunStats; rejectedEdges: number; modelCalls: number;
  checks: CheckResult[]; caught: Caught[];
  corrupted?: string;          // --corrupt: the page that was overwritten after the run
};

export type Report = {
  mode: "offline" | "live";
  synthetic: boolean;          // true offline: fake world, fake network, nothing measured live
  startedAt: string;
  goals: GoalReport[];
  summary: {
    edgesChecked: number; blockingFailures: number; caught: number;
    recognitionYield: { goals: number; withRecognised: number };
    medianMs: Timings; demoPathTop3: boolean | null;
  };
};

// D39 in the fake world: Kay and Jordan (ring 1 around Maya) both spoke at Creator Week 2025,
// and the lead naming Toronto (Kay's city) runs before the two the model listed first.
// D43: her Linktree points to her Stan Store, whose two offers land in normalized.offers.
const PLACE_EXPECT = { sharedPlace: { person: "Jordan Park", place: "Creator Week 2025" }, firstLead: "Creator Week 2025 panel — mentions Toronto, like you", offers: 2 };

/** The offline goals: the fake world knowing the people its demo taps, and knowing nobody (the earn-a-link plan). */
export const OFFLINE_GOALS: EvalGoal[] = [
  { id: "fake-1", profile: PROFILE, goal: GOAL, knows: Object.keys(DEMO_TAPS), expect: { pathIncludes: ["Jordan Park", "Maya Lee"], ...PLACE_EXPECT } },
  { id: "fake-2", profile: PROFILE, goal: GOAL, knows: [], expect: PLACE_EXPECT },
];

export const cachedPageText: PageText = url => {
  const hit = get<Page | { failed: true }>(cacheKey("page", canonicalUrl(url)));
  return hit && !("failed" in hit) ? hit.text : undefined;
};

/** A world that records every model reply it gives. */
export function recordingWorld(w: FakeWorld, calls: ModelCall[]): FakeWorld {
  return { ...w, llm: (prompt, model) => { const reply = w.llm?.(prompt, model); calls.push({ prompt, reply }); return reply; } };
}

/** Passes every request to the real network and records OpenRouter replies (cache hits make no call). */
export function recordLiveCalls(calls: ModelCall[]) {
  setFetchForTests(async (input, init) => {
    const res = await fetch(input, init);
    if (String(input).startsWith("https://openrouter.ai/") && res.ok) {
      try {
        const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
        const out = (await res.clone().json()) as { choices?: { message?: { content?: string } }[] };
        calls.push({ prompt: body.messages.at(-1)!.content, reply: parseReply(out.choices?.[0]?.message?.content ?? "") });
      } catch {}
    }
    return res;
  });
}

function parseReply(s: string): unknown {
  try { return JSON.parse(s); } catch {}
  const m = s.match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : s; } catch { return s; }
}

const lower = (s: string) => s.trim().toLowerCase();

/** One run: phase 1, auto-tap `knows` (closeness 2, no note) as they arrive, Find my path, done. */
export async function runGoal(g: EvalGoal, timeoutMs: number): Promise<{ snap: RunSnapshot; events: RunEvent[]; tapped: string[]; error?: string }> {
  const h = createRun(g.profile, g.goal);
  const want = new Set(g.knows.map(lower));
  const tapped: string[] = [];
  let error: string | undefined;
  await new Promise<void>(resolve => {
    const timer = setTimeout(() => { error = `timed out after ${timeoutMs / 1000} s`; resolve(); }, timeoutMs);
    const end = () => { clearTimeout(timer); resolve(); };
    h.subscribe(-1, e => {
      if (e.type === "person.near" && want.has(lower(e.person.name)) && !h.snap.knows[e.person.id]) {
        if (applyKnow(h, { personId: e.person.id, closeness: 2 }).ok) tapped.push(e.person.name);
      }
      if (e.type === "research.done") void phase2(h);
      if (e.type === "run.completed") end();
      if (e.type === "error" && !e.recoverable) { error = e.message; end(); }
    });
  });
  return { snap: h.snap, events: [...h.events], tapped, error };
}

/** Creates the card for every path that can have one and reads the target's view of it (no token). */
function targetViews(snap: RunSnapshot): CheckResult {
  const cards: { id: string; token: string; toB?: string; json: string }[] = [];
  for (const p of snap.paths ?? []) {
    const c = createCard(snap.id, p.id, "http://eval.local");
    if (isCardError(c)) continue;
    const token = new URL(c.bridgeUrl).searchParams.get("k") ?? "";
    const view = getPublicCard(c.id);
    cards.push({ id: c.id, token, toB: snap.messages[p.id]?.toB ?? snap.messages[`${p.id}#generic`]?.toB, json: JSON.stringify(view ?? {}) });
  }
  return checkTargetView(cards);
}

/** Overwrites the cached page behind the first stored edge, so the edge check must fail. */
export function corruptOnePage(snap: RunSnapshot): string | undefined {
  for (const e of snap.edges) {
    const key = cacheKey("page", canonicalUrl(e.evidenceUrl));
    const page = get<Page | { failed: true }>(key);
    if (!page || "failed" in page) continue;
    put(key, "page", { ...page, text: "This cached page was overwritten by npm run eval -- --corrupt. ".repeat(8) });
    return e.evidenceUrl;
  }
  return undefined;
}

export async function evalGoal(g: EvalGoal, calls: ModelCall[], o: { timeoutMs: number; corrupt?: boolean }): Promise<GoalReport> {
  const from = calls.length;
  const { snap, events, tapped, error } = await runGoal(g, o.timeoutMs);
  const corrupted = o.corrupt ? corruptOnePage(snap) : undefined;
  const checks = snap.status === "completed" ? [...outputChecks(snap, cachedPageText), targetViews(snap), ...checkExpected(snap, events, g.expect)] : [];
  const report: GoalReport = {
    id: g.id, goal: g.goal, runId: snap.id, status: snap.status, ...(error ? { error } : {}),
    knows: g.knows, tapped, recognised: recognised(snap, g.knows),
    timings: timings(events), demoPathTop3: demoPathInTop3(snap, g.expect?.pathIncludes),
    paths: snap.paths?.length ?? 0, stats: { ...snap.stats }, rejectedEdges: snap.rejected.length,
    modelCalls: calls.length - from,
    checks, caught: auditReplies(calls.slice(from), cachedPageText),
    ...(o.corrupt ? { corrupted: corrupted ?? "(no edge with a cached page)" } : {}),
  };
  registry.delete(snap.id);
  return report;
}

export function summarize(mode: Report["mode"], startedAt: string, goals: GoalReport[]): Report {
  const all = goals.flatMap(g => g.checks);
  // A goal that didn't complete counts as a blocking failure: nothing was checked.
  const incomplete = goals.filter(g => g.status !== "completed").length;
  const demo = goals.map(g => g.demoPathTop3).filter((x): x is boolean => x !== null);
  return {
    mode, synthetic: mode === "offline", startedAt, goals,
    summary: {
      edgesChecked: all.filter(c => c.name.startsWith("Edges")).reduce((n, c) => n + c.checked, 0),
      blockingFailures: blockingFailures(all) + incomplete,
      caught: goals.reduce((n, g) => n + g.caught.length, 0),
      // Over the goals that name someone the user knows.
      recognitionYield: { goals: goals.filter(g => g.knows.length).length, withRecognised: goals.filter(g => g.recognised.length > 0).length },
      medianMs: {
        firstPersonMs: median(goals.map(g => g.timings.firstPersonMs)),
        phase1Ms: median(goals.map(g => g.timings.phase1Ms)),
        phase2Ms: median(goals.map(g => g.timings.phase2Ms)),
      },
      demoPathTop3: demo.length ? demo.every(Boolean) : null,
    },
  };
}

/** The offline eval: the fake world, recorded model replies, no real network. */
export async function evalOffline(o: { corrupt?: boolean; timeoutMs?: number } = {}): Promise<Report> {
  const startedAt = new Date().toISOString();
  const calls: ModelCall[] = [];
  fakeNet(recordingWorld(fakeWorld, calls));
  const out: GoalReport[] = [];
  for (const g of OFFLINE_GOALS) out.push(await evalGoal(g, calls, { timeoutMs: o.timeoutMs ?? 120_000, corrupt: o.corrupt && g === OFFLINE_GOALS[0] }));
  return summarize("offline", startedAt, out);
}

/** The live eval over the given goals (the caller checked the keys). */
export async function evalLive(goals: EvalGoal[], o: { timeoutMs?: number } = {}): Promise<Report> {
  const startedAt = new Date().toISOString();
  const calls: ModelCall[] = [];
  recordLiveCalls(calls);
  const out: GoalReport[] = [];
  for (const g of goals) out.push(await evalGoal(g, calls, { timeoutMs: o.timeoutMs ?? 300_000 }));
  setFetchForTests(undefined);
  return summarize("live", startedAt, out);
}
