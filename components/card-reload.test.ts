// A reloaded Results screen finds the selected path's existing Path Card (GET /api/cards?runId&pathId)
// and shows it in the CardPanel, so polling resumes. The client is pointed at the real route handlers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cardToLookUp, initial, reducer, type UIState } from "@/app/state";
import { GET as lookupGET, POST as createPOST } from "@/app/api/cards/route";
import { makeApi } from "@/lib/client/api";
import { db, saveSnapshot } from "@/lib/db";
import { loadCard } from "@/lib/mock/fixtures";
import { emptySnapshot } from "@/lib/testing/ctx";
import type { RunSnapshot } from "@/lib/types";
import { CardPanel } from "./CardPanel";

const BASE = "http://reload.test";

// The browser's fetch, served by the real /api/cards route handlers.
function routeFetch() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(String(input), init);
    calls.push(`${req.method} ${req.url}`);
    if (new URL(req.url).pathname !== "/api/cards") return new Response("not found", { status: 404 });
    return req.method === "POST" ? createPOST(req) : lookupGET(req);
  });
  return calls;
}

async function completedRun(id: string): Promise<RunSnapshot> {
  const c = await loadCard();
  const snap: RunSnapshot = {
    ...emptySnapshot({ name: "Kay Brooks", about: "beauty creator", links: [] }, "Get a skincare brand deal"),
    id, status: "completed", people: c.people, paths: [c.path],
    messages: { [c.path.id]: { toD: c.toD, forwardable: c.forwardable, talkingPoints: { withB: [], withD: c.talkingPointsWithD }, style: "mine" } },
  };
  saveSnapshot(snap);
  return snap;
}

const hydrated = (snap: RunSnapshot): UIState => reducer(initial, { type: "hydrate", snapshot: snap });

afterEach(() => {
  vi.unstubAllGlobals();
  db().exec("DELETE FROM runs; DELETE FROM cards;");
});

describe("Results after a reload", () => {
  it("looks up the selected path's card once, and not in mock mode or when the card is known", async () => {
    const snap = await completedRun("r_reload1");
    const s = hydrated(snap);
    const pathId = snap.paths![0].id;
    expect(s.screen).toBe("results");
    expect(s.selectedPathId).toBe(pathId);
    expect(cardToLookUp(s, new Set())).toBe(pathId);
    expect(cardToLookUp(s, new Set([pathId]))).toBeUndefined();
    expect(cardToLookUp({ ...s, mock: true }, new Set())).toBeUndefined();
    expect(cardToLookUp({ ...s, screen: "orbit" }, new Set())).toBeUndefined();
    const withCard = reducer(s, { type: "cardCreated", pathId, card: { id: "x", bridgeUrl: "/c/x?k=t", targetUrl: "/c/x" } });
    expect(cardToLookUp(withCard, new Set())).toBeUndefined();
  });

  it("restores the existing card into the panel; a path without one stays on Create", async () => {
    const snap = await completedRun("r_reload2");
    const pathId = snap.paths![0].id;
    const calls = routeFetch();
    const api = makeApi({ mock: false, base: BASE });

    expect(await api.findCard(snap.id, pathId)).toBeNull();      // no card yet: 404 is "none", not an error
    const created = await api.createCard(snap.id, pathId);

    // Reload: a fresh state from the snapshot knows no cards until the lookup answers.
    let s = hydrated(snap);
    expect(s.cards).toEqual({});
    const found = await api.findCard(snap.id, cardToLookUp(s, new Set())!);
    expect(found).toEqual(created);
    s = reducer(s, { type: "cardCreated", pathId, card: found! });

    const html = renderToStaticMarkup(h(CardPanel, { card: s.cards[pathId], sendTo: "Jordan", onCreate: async () => {} }));
    expect(html).toContain(created.bridgeUrl.replace(/&/g, "&amp;"));
    expect(html).toContain("Checking status");                    // the poller fills in the ladder next
    expect(html).not.toContain("Create Path Card");
    expect(calls.filter(c => c.startsWith("GET"))).toEqual([
      `GET ${BASE}/api/cards?runId=r_reload2&pathId=${encodeURIComponent(pathId)}`,
      `GET ${BASE}/api/cards?runId=r_reload2&pathId=${encodeURIComponent(pathId)}`,
    ]);
  });

  it("mock mode never calls the server", async () => {
    const calls = routeFetch();
    expect(await makeApi({ mock: true, base: BASE }).findCard("r_x", "p_x")).toBeNull();
    expect(calls).toEqual([]);
  });
});
