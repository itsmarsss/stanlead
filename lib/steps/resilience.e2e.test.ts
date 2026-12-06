// The run always ends (07 § Errors): with search down and every model call failing, phase 1
// still reaches research.done with a template spec and phase 2 still reaches run.completed,
// with no unhandled rejection on the way. Real steps, through the runner, on a fake network.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL, PROFILE } from "../../eval/fixtures/research/world";
import type { RunEvent } from "../events";
import { setFetchForTests } from "../http";
import { registry } from "../registry";
import { createRun, phase2 } from "../runner";
import { RunEventSchema } from "../schemas";
import { resetNet, stubKeys } from "../testing/fakeNet";
import { templateSpec } from "./2-spec";

const types = (evs: RunEvent[]) => evs.map(e => e.type).filter(t => t !== "debug" && t !== "stats");
const unhandled: unknown[] = [];
const onUnhandled = (e: unknown) => { unhandled.push(e); };

beforeEach(() => { stubKeys(); unhandled.length = 0; process.on("unhandledRejection", onUnhandled); });
afterEach(() => { process.off("unhandledRejection", onUnhandled); resetNet(); registry.clear(); });

// status per host: OpenRouter, Exa, plain pages. 400s aren't retried, so the test stays fast.
function downNet(status: { llm: number; search: number }) {
  setFetchForTests(async input => {
    const url = String(input);
    if (url.startsWith("https://openrouter.ai/")) return Response.json({ error: { message: "upstream broke" } }, { status: status.llm });
    if (url === "https://api.exa.ai/search") return Response.json({ error: "broke" }, { status: status.search });
    return new Response("not found", { status: 404 });
  });
}

describe("a run with its providers down", () => {
  it("search throwing and llm() returning null still end in research.done and run.completed", async () => {
    downNet({ llm: 400, search: 400 });
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    expect(h.snap.status).toBe("ready");
    expect(h.snap.spec).toEqual(templateSpec({ intent: GOAL, domain: "", constraints: [] }));
    const p1 = types(h.events);
    expect(p1).toContain("spec.ready");
    expect(p1.at(-1)).toBe("research.done");
    expect(h.events.filter(e => e.type === "step.completed").map(e => (e as { step: string }).step)).toEqual(["profile", "spec", "targets", "orbit"]);
    expect(h.events.some(e => e.type === "step.progress" && e.step === "spec" && /didn't answer/.test(e.message))).toBe(true);

    await phase2(h);
    expect(h.snap.status).toBe("completed");
    expect(types(h.events).at(-1)).toBe("run.completed");
    expect(h.events.some(e => e.type === "error" && !e.recoverable)).toBe(false);
    for (const e of h.events) expect(RunEventSchema.safeParse(e).success, JSON.stringify(e)).toBe(true);
    await new Promise(r => setTimeout(r, 10));
    expect(unhandled).toEqual([]);
  });

  it("a fatal model error (no credits) ends the stream with one terminal error, never a hang", async () => {
    downNet({ llm: 402, search: 400 });
    const h = createRun(PROFILE, GOAL);
    await h.phase1Done;
    expect(h.snap.status).toBe("failed");
    expect(h.events.at(-1)).toMatchObject({ type: "error", recoverable: false });
    await phase2(h);
    expect(h.events.filter(e => e.type === "error" && !e.recoverable)).toHaveLength(1);
    expect(unhandled).toEqual([]);
  });
});
