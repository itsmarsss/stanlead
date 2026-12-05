// Component test for the debug overlay (#32): the panel rendered to static HTML, no DOM.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initial } from "@/app/state";
import type { UIState } from "@/app/state";
import type { RunSnapshot } from "@/lib/types";
import { DebugOverlay, DebugPanel } from "./DebugOverlay";
import type { Server } from "./DebugOverlay";

const { _comment, ...base } = JSON.parse(readFileSync("eval/fixtures/rank-snapshot.json", "utf8")) as RunSnapshot & { _comment: string };
const noop = () => {};
const render = (state: UIState, server: Server = {}) => renderToStaticMarkup(h(DebugPanel, { state, server, onRefresh: noop, onClose: noop }));

const snap: RunSnapshot = {
  ...base, id: "r_replay", sourceRunId: "r_live",
  stepTimings: { profile: 1200, orbit: 41000 },
  stats: { pagesRead: 63, edgesVerified: 41, edgesRejected: 1, people: 30, ms: 61000 },
  rejected: [{ url: "https://x.example/p", from: "Kay Brooks", to: "Maya Lee", quote: "Maya spoke at the panel", reason: "names_far_from_quote" }],
};

describe("DebugOverlay", () => {
  it("is closed until d is pressed", () => {
    expect(renderToStaticMarkup(h(DebugOverlay, { state: initial }))).toBe("");
  });

  it("shows the server's numbers for a replay: replay: true, its source, timings, stats, rejected edges", () => {
    const state: UIState = { ...initial, screen: "orbit", runId: "r_replay", replay: true, steps: { profile: { status: "done", ms: 1200 } } };
    const html = render(state, { snap });
    expect(html).toContain("r_replay");
    expect(html).toContain("replay: true (source r_live)");
    expect(html).toContain("63 pages · 41 verified · 1 rejected · 30 people · 61.0 s");
    expect(html).toContain("<td>orbit</td><td>–</td><td>41.0 s</td>");
    expect(html).toContain("<td>profile</td><td>1.2 s</td><td>1.2 s</td>");
    expect(html).toContain("Rejected edges (1)");
    expect(html).toContain("names_far_from_quote");
    expect(html).toContain("Replays don&#x27;t re-emit debug events");
  });

  it("a live run shows replay: false, tokens per model and the cache-hit rate", () => {
    const state: UIState = {
      ...initial, screen: "results", runId: "r_live",
      debug: [
        { tag: "spec", cache: false, model: "m-fast", inTok: 120, outTok: 30 },
        { tag: "spec", cache: true, model: "m-fast" },
        { tag: "page", cache: false, url: "https://x.example" },
        { tag: "serper", cache: true, query: "q" },
      ],
    };
    const html = render(state, { snap: { ...snap, id: "r_live", sourceRunId: undefined, rejected: [] } });
    expect(html).toContain("replay: false");
    expect(html).toContain("<td class=\"break-all\">m-fast</td><td>2</td><td>1</td><td>120</td><td>30</td>");
    expect(html).toContain("50% hits (2/4)");
    expect(html).toContain("Rejected edges (0)");
  });

  it("mock mode says the run isn't stored", () => {
    const html = render({ ...initial, mock: true, screen: "orbit" });
    expect(html).toContain("mock stream, not stored");
    expect(html).toContain("not recorded in mock mode");
  });
});
