// D55: the chat. The step schema and tool-call parsing, the tool loop on a scripted fake model
// (incl. a client_tool round trip through the routes), the LinkedIn guards, and start_run / tap /
// find_paths / messages wired to the runner on a fake world. No real network, no linkedin.com.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authForClaim } from "./testing/session";
import { applyLinkedInMutuals } from "./boosters";
import { awaitClient, chatTurn, compactResult, MAX_TOOL_CALLS, parseToolCall, pendingClientCalls, settleClient, toolSpecs, type ChatCtx, type ChatDeps, type ChatEvent, type ClientResult } from "./chat";
import { act, hello, nearCards, pathCard, progressLine, runBodyFor, TOOLS } from "./chat-tools";
import { listPeople, savePerson } from "./crm";
import { addNudge, db, putCrmRows, saveSnapshot } from "./db";
import { resetEnvForTests } from "./env";
import { resetLimitsForTests } from "./http";
import { chatPrompt } from "./prompts/chat";
import { registry, RunHandle } from "./registry";
import { createRun } from "./runner";
import { rankPaths } from "./steps/6-rank";
import type { Step } from "./steps/types";
import { emptySnapshot } from "./testing/ctx";
import { fakeNet, resetNet, stubKeys, type NetLog } from "./testing/fakeNet";
import type { Edge, RunSnapshot, Target } from "./types";

const OWNER = "web:github.com/itsmarsss";
const CLAIM = "https://github.com/itsmarsss";
const EXT = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
// Signed in (D67) as the owner the request's old `owner` claim names; none: signed out.
const call = (url: string, init: RequestInit & { origin?: string } = {}) =>
  new Request(`http://localhost:3000${url}`, { ...init, headers: { "content-type": "application/json", "x-real-ip": "7.7.7.7", ...(init.origin ? { origin: init.origin } : {}), ...authForClaim(url, init.body) } });

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  registry.clear();
  db().exec("DELETE FROM known_people; DELETE FROM crm_evidence; DELETE FROM crm_nudges; DELETE FROM runs; DELETE FROM run_events;");
});

// ---- A scripted model: the nth strong call returns moves[n] ----

function script(moves: unknown[], fast: (prompt: string) => unknown = () => undefined): NetLog {
  let n = 0;
  return fakeNet({ llm: (prompt, model) => (model === "test/strong" ? moves[Math.min(n++, moves.length - 1)] : fast(prompt)) });
}

function ctxFor(over: Partial<ChatCtx> = {}): { ctx: ChatCtx; events: ChatEvent[] } {
  const events: ChatEvent[] = [];
  const ctl = new AbortController();
  const ctx: ChatCtx = {
    ownerKey: OWNER, links: [CLAIM], name: "Kenny Mars", linkedin: false, signal: ctl.signal, emit: e => events.push(e),
    client: async () => ({ ok: false, error: "no browser in this test" }), deps: { startRun: async () => null, now: () => Date.UTC(2026, 11, 6) }, ...over,
  };
  return { ctx, events };
}
const types = (evs: ChatEvent[]) => evs.map(e => e.type);
const cardsOf = (evs: ChatEvent[]) => evs.flatMap(e => (e.type === "card" ? [e.card] : []));

describe("the chat step schema and tool calls", () => {
  it("accepts one tool call or one reply, nothing else", () => {
    expect(chatPrompt.schema.safeParse({ action: "tool", tool: "crm_people", args: { query: "Shopify" }, say: "Looking" }).success).toBe(true);
    expect(chatPrompt.schema.safeParse({ action: "reply", text: "Done.", suggestions: ["Write the messages"] }).success).toBe(true);
    expect(chatPrompt.schema.safeParse({ action: "reply", text: "" }).success).toBe(false);
    expect(chatPrompt.schema.safeParse({ action: "reply", text: "x", suggestions: ["a", "b", "c", "d"] }).success).toBe(false);
    expect(chatPrompt.schema.safeParse({ action: "think", text: "x" }).success).toBe(false);
  });

  it("parses a call against the tool table: unknown tools, bad args and LinkedIn when it's off are refused", () => {
    expect(parseToolCall(TOOLS, "tap", { runId: "r_1", personId: "p", closeness: 3 }, false)).toMatchObject({ ok: true, args: { closeness: 3 } });
    expect(parseToolCall(TOOLS, "tap", { runId: "r_1", personId: "p", closeness: 5 }, false)).toMatchObject({ ok: false, error: expect.stringMatching(/Bad arguments for tap: closeness/) });
    expect(parseToolCall(TOOLS, "send_email", {}, false)).toMatchObject({ ok: false, error: "There is no tool named send_email" });
    expect(parseToolCall(TOOLS, "linkedin_mutuals", {}, false)).toMatchObject({ ok: false, error: expect.stringMatching(/Use my LinkedIn too/) });
    expect(parseToolCall(TOOLS, "linkedin_mutuals", {}, true)).toMatchObject({ ok: true });
    expect(parseToolCall(TOOLS, "crm_nudges", null, false)).toMatchObject({ ok: true });
    expect(parseToolCall(TOOLS, "browse", { url: "javascript:alert(1)" }, false)).toMatchObject({ ok: false });
  });

  it("offers the LinkedIn tools only when LinkedIn is on, and the prompt says which", () => {
    const off = toolSpecs(TOOLS, false).map(t => t.name), on = toolSpecs(TOOLS, true).map(t => t.name);
    expect(off).not.toContain("linkedin_mutuals");
    expect(off).not.toContain("linkedin_sync_connections");
    expect(on).toEqual(expect.arrayContaining(["linkedin_mutuals", "linkedin_sync_connections", "start_run", "web_leads", "browse"]));
    const p = chatPrompt.build({ today: "2026-12-06", linkedin: false, tools: toolSpecs(TOOLS, false), runs: [], network: { people: 0, nudges: 0 }, history: [], message: "hi", steps: [], callsLeft: 8 });
    expect(p).toContain("LinkedIn OFF");
    expect(p).not.toContain("- linkedin_mutuals(");
    expect(p).toMatch(/Never invent people/);
  });

  it("cuts long tool results", () => {
    expect(compactResult({ a: "x".repeat(10_000) }).length).toBeLessThan(3_600);
    expect(compactResult("short")).toBe("short");
  });
});

describe("the tool loop (fake model)", () => {
  it("calls a tool, shows its cards, then replies; the model sees the result", async () => {
    savePerson(OWNER, { owner: CLAIM, person: { name: "Cole Atkinson", org: "Shopify", headline: "Senior PM", url: "https://cole.example/" }, closeness: 2 });
    const log = script([
      { action: "tool", tool: "crm_people", args: { query: "Shopify" }, say: "Looking through your network" },
      { action: "reply", text: "You know Cole Atkinson at Shopify a bit.", suggestions: ["Get me a chat with a PM at Shopify"] },
    ]);
    const { ctx, events } = ctxFor();
    await chatTurn(ctx, { message: "Who do I know at Shopify?", history: [] }, TOOLS);
    expect(types(events)).toEqual(["turn", "progress", "card", "reply", "done"]);
    expect(events[1]).toEqual({ type: "progress", text: "Looking through your network" });
    expect(cardsOf(events)[0]).toMatchObject({ kind: "person", name: "Cole Atkinson", org: "Shopify", sourceUrl: "https://cole.example/", status: "known" });
    expect(events.at(-2)).toEqual({ type: "reply", text: "You know Cole Atkinson at Shopify a bit.", suggestions: ["Get me a chat with a PM at Shopify"] });
    expect(log.llm).toHaveLength(2);
    expect(log.llm[1].prompt).toContain('#1 crm_people({"query":"Shopify"})');
    expect(log.llm[1].prompt).toContain('"name":"Cole Atkinson"');
  });

  it("stops at MAX_TOOL_CALLS, refuses repeats, and feeds errors back instead of failing", async () => {
    const log = script([
      { action: "tool", tool: "crm_nudges", args: {} },
      { action: "tool", tool: "crm_nudges", args: {} },
      { action: "tool", tool: "run_status", args: { runId: "r_nope" } },
      ...Array.from({ length: 20 }, (_, i) => ({ action: "tool", tool: "crm_people", args: { query: `q${i}` } })),
    ]);
    const { ctx, events } = ctxFor();
    await chatTurn(ctx, { message: "loop forever", history: [] }, TOOLS);
    expect(log.llm).toHaveLength(MAX_TOOL_CALLS + 1);
    expect(log.llm[2].prompt).toContain("You already made this exact call this turn");
    expect(log.llm[3].prompt).toContain("No run with id r_nope");
    expect(events.at(-1)).toEqual({ type: "done" });
    expect(events.at(-2)).toMatchObject({ type: "reply", text: expect.stringMatching(/couldn't finish/) });
  });

  it("never runs a LinkedIn tool with LinkedIn off: the model reads why, no client_tool is sent", async () => {
    const log = script([
      { action: "tool", tool: "linkedin_mutuals", args: {} },
      { action: "reply", text: "Turn on Use my LinkedIn too in the menu and I'll check." },
    ]);
    const client = vi.fn(async (): Promise<ClientResult> => ({ ok: true, result: {} }));
    const { ctx, events } = ctxFor({ client });
    await chatTurn(ctx, { message: "Check mutuals for my targets", history: [] }, TOOLS);
    expect(client).not.toHaveBeenCalled();
    expect(types(events)).not.toContain("client_tool");
    expect(log.llm[1].prompt).toMatch(/needs LinkedIn/);
  });

  it("a failed model call ends the turn with a plain reply", async () => {
    fakeNet({ llm: () => undefined });
    const { ctx, events } = ctxFor();
    await chatTurn(ctx, { message: "hi", history: [] }, TOOLS);
    expect(types(events)).toEqual(["turn", "reply", "done"]);
  });
});

describe("client tools round trip through the routes", () => {
  it("browse: client_tool out, tool-result back, the loop continues and the model reads the page", async () => {
    const log = script([
      { action: "tool", tool: "browse", args: { url: "https://rachelmills.example/about" }, say: "Reading rachelmills.example" },
      { action: "reply", text: "Rachel's page says she runs casting." },
    ]);
    const { POST } = await import("../app/api/chat/route");
    const { POST: RESULT } = await import("../app/api/chat/tool-result/route");
    const res = await POST(call("/api/chat", { method: "POST", origin: EXT, body: JSON.stringify({ owner: CLAIM, chatId: "c1", message: "read rachelmills.example/about", history: [] }) }));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect(res.headers.get("content-type")).toMatch(/event-stream/);
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    const seen: ChatEvent[] = [];
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const data = block.split("\n").find(l => l.startsWith("data: "));
        if (!data) continue;
        const e = JSON.parse(data.slice(6)) as ChatEvent;
        seen.push(e);
        if (e.type === "client_tool") {
          expect(e).toMatchObject({ tool: "browse", args: { url: "https://rachelmills.example/about" } });
          // Someone else can't answer for this owner's call.
          expect((await RESULT(call("/api/chat/tool-result", { method: "POST", body: JSON.stringify({ owner: "https://github.com/other", callId: e.callId, ok: true, result: {} }) }))).status).toBe(404);
          const ok = await RESULT(call("/api/chat/tool-result", { method: "POST", origin: EXT, body: JSON.stringify({ owner: CLAIM, callId: e.callId, ok: true,
            result: { url: "https://rachelmills.example/about", title: "Rachel Mills", text: "Rachel Mills is Head of Casting at MrBeast.", links: [] } }) }));
          expect(ok.status).toBe(200);
        }
      }
    }
    expect(types(seen)).toEqual(["turn", "progress", "progress", "client_tool", "reply", "done"]);
    expect(log.llm[1].prompt).toContain("Rachel Mills is Head of Casting at MrBeast.");
    expect(pendingClientCalls()).toBe(0);
  });

  it("a client tool settles on its result, on Stop, and on timeout", async () => {
    const ctl = new AbortController();
    const evs: ChatEvent[] = [];
    const p = awaitClient(OWNER, e => evs.push(e), ctl.signal, "browse", { url: "https://x.example" });
    const id = (evs[0] as Extract<ChatEvent, { type: "client_tool" }>).callId;
    expect(settleClient("web:someone", id, { ok: true, result: {} })).toBe(false);
    ctl.abort();
    expect(await p).toEqual({ ok: false, error: "The user stopped this." });
    expect(settleClient(OWNER, id, { ok: true, result: {} })).toBe(false);
    const t = await awaitClient(OWNER, () => {}, new AbortController().signal, "browse", {}, 5);
    expect(t).toMatchObject({ ok: false, error: expect.stringMatching(/didn't finish/) });
  });

  it("rejects bad bodies and owners", async () => {
    const { POST } = await import("../app/api/chat/route");
    expect((await POST(call("/api/chat", { method: "POST", body: JSON.stringify({ owner: CLAIM, chatId: "c", message: "" }) }))).status).toBe(400);
    const anon = await POST(call("/api/chat", { method: "POST", body: JSON.stringify({ owner: "nobody", chatId: "c", message: "hi" }) }));
    expect(anon.status).toBe(401);   // signed out (D67)
    expect(await anon.json()).toEqual({ error: "sign_in" });
    expect((await POST(call("/api/chat", { method: "POST", body: JSON.stringify({ owner: CLAIM, chatId: "c", message: "hi", extra: 1 }) }))).status).toBe(400);
  });
});

// ---- A fake world: Kenny's goal, target Maya at Glow Recipe, Nina near her ----

const MAYA = { id: "maya-lee@glow-recipe", name: "Maya Lee", aliases: [], handles: [], urls: ["https://www.linkedin.com/in/maya-lee-glow/"], org: "Glow Recipe", headline: "Creator Partnerships" };
const NINA = { id: "nina-cho@x", name: "Nina Cho", aliases: [], handles: [], urls: [], headline: "Creator" };
const TARGET: Target = { person: structuredClone(MAYA), fit: 0.9, fitReason: "runs creator deals at Glow Recipe", sourceUrl: "https://glow.example/team", sourceQuote: "Maya Lee leads creator partnerships.", named: false };
const EDGE: Edge = { id: "e_pub", from: MAYA.id, to: NINA.id, relation: "collaborated", evidenceUrl: "https://creatorweek.example/2025",
  evidenceQuote: "Nina Cho and Maya Lee will co-host the creator brunch", evidenceVia: "page", pageDate: "2025-05-28", confidence: 0.8, foundVia: ["D1"] };

const research: Step = { id: "orbit", label: "Mapping who's around them", timeoutMs: 5_000, run: async ctx => {
  ctx.snap.targets.push(structuredClone(TARGET));
  ctx.snap.people[MAYA.id] = structuredClone(MAYA);
  ctx.run.emit({ type: "target.found", target: structuredClone(TARGET) });
  ctx.snap.people[NINA.id] = structuredClone(NINA);
  ctx.snap.edges.push(structuredClone(EDGE));
  ctx.snap.near[MAYA.id] = [{ personId: NINA.id, ring: "linked" }];
  ctx.run.emit({ type: "person.near", dId: MAYA.id, ring: "linked", person: structuredClone(NINA), edge: structuredClone(EDGE) });
} };
const rankStep: Step = { id: "rank", label: "Ranking your paths", timeoutMs: 5_000, run: async ctx => {
  ctx.snap.paths = rankPaths(ctx.snap).map(p => ({ ...p, why: "Nina co-hosts with Maya" }));
  ctx.run.emit({ type: "path.ranked", paths: ctx.snap.paths, people: {} });
} };
const writeStep: Step = { id: "messages", label: "Writing your messages", timeoutMs: 5_000, run: async ctx => {
  for (const p of ctx.snap.paths ?? []) ctx.snap.messages[p.id] = { toB: "Hi Nina, could you introduce me to Maya?", forwardable: "Kenny makes skincare videos.", toD: "Hi Maya, loved the brunch.", talkingPoints: { withB: [], withD: [] }, style: "mine" };
} };

const deps = (over: Partial<ChatDeps> = {}): ChatDeps => ({
  startRun: async (body, ownerKey) => createRun(body.profile, body.goal, [research], ownerKey, body.knows ?? []),
  phase2Steps: [rankStep, writeStep], now: () => Date.UTC(2026, 11, 6), ...over,
});

describe("start_run, tap, find_paths and messages on a fake world", () => {
  it("starts a run as the owner, streams its progress, shows targets and people near them; tap + find_paths make a path card; messages copy", async () => {
    const startRun = vi.fn(deps().startRun);
    let runId = "", nina = "", pathId = "";
    const moves = (prompt: string) => {
      const n = (prompt.match(/^#\d+ /gm) ?? []).length;
      if (n === 0) return { action: "tool", tool: "start_run", args: { goal: "Get a brand deal with Glow Recipe" }, say: "Starting your run" };
      if (n === 1) { runId = prompt.match(/"runId":"(r_[0-9a-f]+)"/)![1]; nina = prompt.match(/"personId":"(nina[^"]+)"/)![1]; return { action: "reply", text: "I found Maya Lee. Do you know Nina Cho?" }; }
      return { action: "reply", text: "?" };
    };
    fakeNet({ llm: (p, m) => (m === "test/strong" ? moves(p) : undefined) });
    const a = ctxFor({ deps: deps({ startRun }) });
    await chatTurn(a.ctx, { message: "Get me a brand deal with Glow Recipe", history: [] }, TOOLS);
    expect(startRun).toHaveBeenCalledWith({ profile: { name: "Kenny Mars", links: [CLAIM] }, goal: "Get a brand deal with Glow Recipe" }, OWNER);
    const run = registry.get(runId)!;
    expect(run.snap.ownerKey).toBe(OWNER);
    const progress = a.events.flatMap(e => (e.type === "progress" ? [e.text] : []));
    expect(progress).toEqual(expect.arrayContaining(["Starting your run", "Mapping who's around them", "Found Maya Lee at Glow Recipe"]));
    expect(cardsOf(a.events)).toEqual([
      expect.objectContaining({ kind: "person", name: "Maya Lee", status: "target", sourceUrl: "https://glow.example/team", quote: "Maya Lee leads creator partnerships.", runId, personId: MAYA.id }),
      expect.objectContaining({ kind: "person", name: "Nina Cho", status: "near", why: "collab with Maya Lee", sourceUrl: EDGE.evidenceUrl, runId, personId: nina }),
    ]);

    // Turn 2: "I know Nina well" → tap → find_paths → reply.
    const moves2 = (prompt: string) => {
      const n = (prompt.match(/^#\d+ /gm) ?? []).length;
      if (n === 0) return { action: "tool", tool: "tap", args: { runId, personId: nina, closeness: 3 } };
      if (n === 1) return { action: "tool", tool: "find_paths", args: { runId }, say: "Finding your paths" };
      pathId = prompt.match(/"pathId":"([^"]+)"/)![1];
      if (n === 2) return { action: "tool", tool: "messages", args: { runId, pathId } };
      return { action: "reply", text: "Ask Nina first. The messages are ready to copy." };
    };
    fakeNet({ llm: (p, m) => (m === "test/strong" ? moves2(p) : undefined) });
    const b = ctxFor({ deps: deps() });
    await chatTurn(b.ctx, { message: "I know Nina well", history: [{ role: "assistant", text: "I found Maya Lee. Do you know Nina Cho?" }] }, TOOLS);
    expect(run.snap.knows[nina]).toMatchObject({ closeness: 3 });
    expect(run.snap.status).toBe("completed");
    const cards = cardsOf(b.events);
    expect(cards[0]).toMatchObject({ kind: "path", runId, pathId, nodes: ["You", "Nina Cho", "Maya Lee"], receiptUrl: EDGE.evidenceUrl, why: "Nina co-hosts with Maya" });
    expect(cards[1]).toMatchObject({ kind: "messages", runId, pathId, items: [
      { label: "To Nina Cho", text: "Hi Nina, could you introduce me to Maya?" },
      { label: "For Nina to forward to Maya Lee", text: "Kenny makes skincare videos." },
      { label: "To Maya Lee", text: "Hi Maya, loved the brunch." },
    ] });
    expect(b.events.at(-2)).toMatchObject({ type: "reply" });
    // Someone else's chat can't touch this run.
    const other = ctxFor({ ownerKey: "web:github.com/other" });
    fakeNet({ llm: (p, m) => (m === "test/strong" ? ((p.match(/^#\d+ /gm) ?? []).length ? { action: "reply", text: "no" } : { action: "tool", tool: "run_status", args: { runId } }) : undefined) });
    await chatTurn(other.ctx, { message: "status", history: [] }, TOOLS);
    expect(cardsOf(other.events)).toEqual([]);
  });

  it("with LinkedIn on, a new run checks mutuals for its top targets by itself and turns them into paths (D55 auto work)", async () => {
    let n = 0;
    fakeNet({ llm: (_p, m) => (m === "test/strong" ? (n++ === 0 ? { action: "tool", tool: "start_run", args: { goal: "Get a brand deal with Glow Recipe" } } : { action: "reply", text: "Jordan is your way in." }) : undefined) });
    const seen: { tool: string; args: Record<string, unknown> }[] = [];
    const client = async (tool: string, args: Record<string, unknown>): Promise<ClientResult> => {
      seen.push({ tool, args });
      // What the extension does: read the mutuals on LinkedIn and post them to the run (D54).
      const t = (args.targets as { runId: string; dId: string; name: string }[])[0];
      const h = registry.get(t.runId)!;
      const r = applyLinkedInMutuals(h, t.dId, [{ name: "Jordan Park", headline: "Beauty creator", url: "https://www.linkedin.com/in/jordan-park-77/" }]);
      saveSnapshot(h.snap);
      return { ok: true, result: { targets: [{ dId: t.dId, name: t.name, found: r.people.length, paths: 1 }], status: "Done" } };
    };
    const { ctx, events } = ctxFor({ linkedin: true, client, deps: deps() });
    await chatTurn(ctx, { message: "Get me a brand deal with Glow Recipe", history: [] }, TOOLS);
    expect(seen).toEqual([{ tool: "linkedin_mutuals", args: { targets: [expect.objectContaining({ dId: MAYA.id, name: "Maya Lee", linkedinUrl: MAYA.urls[0] })] } }]);
    expect(events).toContainEqual({ type: "say", text: "Checking your LinkedIn mutuals with Maya…" });
    const path = cardsOf(events).find(c => c.kind === "path");
    expect(path).toMatchObject({ nodes: ["You", "Jordan Park", "Maya Lee"], own: true });
  });

  it("reuses an earlier run's profile for the same goal, so StanLead replays it", () => {
    const snap: RunSnapshot = { ...emptySnapshot({ name: "Kenny Wu", about: "Waterloo", links: [CLAIM] }, "Get a 20-minute chat with a product manager at Shopify about breaking into PM"),
      id: "r_old", status: "completed", ownerKey: OWNER, createdAt: 5 };
    saveSnapshot(snap);
    const c = { links: [CLAIM], name: "Kenny", ownerKey: OWNER };
    expect(runBodyFor(c, { goal: "get a 20-minute chat with a product manager at Shopify about breaking into PM." }))
      .toEqual({ profile: { name: "Kenny Wu", about: "Waterloo", links: [CLAIM] }, goal: snap.goal });
    expect(runBodyFor(c, { goal: "Get a brand deal with Glow Recipe" })).toEqual({ profile: { name: "Kenny", links: [CLAIM] }, goal: "Get a brand deal with Glow Recipe" });
  });
});

describe("web_leads: Smart Scout's search and checks, on the server (D53)", () => {
  it("keeps a lead only when one result quotes them with their role; saves them as someone she may want to meet", async () => {
    const RESULT = { url: "https://rachelmills.example/about", title: "Rachel Mills · Casting", text: "Rachel Mills is the Head of Casting at MrBeast, where she runs talent for the big videos." };
    let fast = 0;
    const log = fakeNet({
      search: () => [RESULT],
      llm: (prompt, model) => {
        if (model === "test/fast") {
          fast++;
          if (fast === 2) return { action: "record", findings: [{ kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "Rachel Mills is the Head of Casting at MrBeast" }] };
          return fast === 1
            ? { action: "record", findings: [
                { kind: "lead", name: "Rachel Mills", org: "MrBeast", title: "Head of Casting", quote: "Rachel Mills is the Head of Casting at MrBeast" },
                { kind: "lead", name: "Jimmy Donaldson", org: "MrBeast", title: "Founder", quote: "Jimmy Donaldson founded MrBeast" } ], say: "Recording Rachel Mills" }
            : { action: "done", reason: "enough", say: "Done" };
        }
        return (prompt.match(/^#\d+ /gm) ?? []).length ? { action: "reply", text: "Found Rachel Mills." } : { action: "tool", tool: "web_leads", args: { goal: "casting producers at MrBeast" }, say: "Searching for casting producers at MrBeast" };
      },
    });
    const { ctx, events } = ctxFor();
    await chatTurn(ctx, { message: "Find casting producers at MrBeast", history: [] }, TOOLS);
    expect(log.queries).toEqual(["casting producers at MrBeast"]);
    expect(cardsOf(events)).toEqual([expect.objectContaining({ kind: "person", name: "Rachel Mills", role: "Head of Casting", org: "MrBeast", status: "lead", sourceUrl: RESULT.url, quote: "Rachel Mills is the Head of Casting at MrBeast" })]);
    expect(listPeople(OWNER).find(p => p.name === "Rachel Mills")).toMatchObject({ suggested: true, wantToMeet: true });
    // After a record the results page is shown again as a search (from the cache), so a second
    // finding there is still checked inside one result and keeps that result's url, never StanLead's results page.
    expect(log.llm.filter(l => l.model === "test/fast")[1].prompt).toContain("URL: https://stanlead.local/search?q=");
    expect(listPeople(OWNER).find(p => p.name === "Rachel Mills")!.evidence.every(e => e.url === RESULT.url)).toBe(true);
    expect(listPeople(OWNER).map(p => p.name)).not.toContain("Jimmy Donaldson");   // not on the page: dropped
    const strong = log.llm.filter(l => l.model === "test/strong");
    expect(strong[1].prompt).toContain('"droppedUnverified":1');
  });
});

describe("cards, buttons and the greeting", () => {
  const ready = () => {
    const snap: RunSnapshot = { ...emptySnapshot({ name: "Kenny Mars", links: [CLAIM] }, "creator deals"), id: "r_cards", status: "ready", ownerKey: OWNER, targets: [structuredClone(TARGET)] };
    snap.people[MAYA.id] = structuredClone(MAYA);
    snap.people[NINA.id] = structuredClone(NINA);
    snap.edges.push(structuredClone(EDGE));
    snap.near[MAYA.id] = [{ personId: NINA.id, ring: "linked" }];
    saveSnapshot(snap);
    const h = new RunHandle(snap);
    registry.set(snap.id, h);
    return h;
  };

  it("near cards skip people she tapped or dismissed; the path card's receipt is the public source", () => {
    const h = ready();
    expect(nearCards(h.snap).map(c => c.name)).toEqual(["Nina Cho"]);
    h.snap.knows[NINA.id] = { personId: NINA.id, closeness: 2, at: 1 };
    expect(nearCards(h.snap)).toEqual([]);
    const p = rankPaths(h.snap)[0];
    expect(pathCard(h.snap, p)).toMatchObject({ nodes: ["You", "Nina Cho", "Maya Lee"], receiptUrl: EDGE.evidenceUrl });
  });

  it("act: tap and dismiss only on her own runs; save turns a lead into hers; dismiss deletes a suggestion", async () => {
    const h = ready();
    const sig = new AbortController().signal;
    expect(await act(OWNER, { owner: CLAIM, act: "tap", runId: h.snap.id, personId: NINA.id, closeness: 3 }, sig)).toEqual({ status: 200, body: { ok: true, text: "Noted: you know Nina Cho well." } });
    expect(await act("web:github.com/other", { owner: "x", act: "tap", runId: h.snap.id, personId: NINA.id, closeness: 3 }, sig)).toMatchObject({ status: 403 });
    putCrmRows([{ ownerKey: OWNER, personKey: "rachel mills", name: "Rachel Mills", org: "MrBeast", source: "smart", suggested: true, wantToMeet: true, firstSeen: 1, lastSeen: 1, urls: ["https://rachel.example/"] }], 100);
    const saved = await act(OWNER, { owner: CLAIM, act: "save", personKey: "rachel mills", person: { name: "Rachel Mills", org: "MrBeast", url: "https://rachel.example/" }, wantToMeet: true }, sig);
    expect(saved).toEqual({ status: 200, body: { ok: true, text: "Saved Rachel Mills as someone you want to meet." } });
    expect(listPeople(OWNER).find(p => p.name === "Rachel Mills")).toMatchObject({ wantToMeet: true });
    expect(listPeople(OWNER).find(p => p.name === "Rachel Mills")?.suggested).toBeUndefined();
    expect(await act(OWNER, { owner: CLAIM, act: "dismiss", personKey: "rachel mills" }, sig)).toMatchObject({ status: 409 });
    putCrmRows([{ ownerKey: OWNER, personKey: "paul x", name: "Paul Xu", source: "smart", suggested: true, firstSeen: 1, lastSeen: 1 }], 100);
    expect(await act(OWNER, { owner: CLAIM, act: "dismiss", personKey: "paul x" }, sig)).toMatchObject({ status: 200 });
    expect(listPeople(OWNER).map(p => p.name)).not.toContain("Paul Xu");
  });

  it("the greeting counts this week's changes without a model call", async () => {
    const now = Date.UTC(2026, 11, 6, 9);
    savePerson(OWNER, { owner: CLAIM, person: { name: "Cole Atkinson", org: "Shopify", url: "https://cole.example/" }, closeness: 2 });
    const key = listPeople(OWNER)[0].personKey;
    addNudge({ ownerKey: OWNER, personKey: key, kind: "job_change", text: "Cole Atkinson may have moved from Shopify to Lightspeed", url: "https://cole.example/", at: now - 86_400_000 });
    addNudge({ ownerKey: OWNER, personKey: key, kind: "new_post", text: "Cole Atkinson posted about PM hiring", url: "https://cole.example/p", at: now - 3_600_000 });
    addNudge({ ownerKey: OWNER, personKey: key, kind: "new_post", text: "old", url: "https://cole.example/o", at: now - 30 * 86_400_000 });
    const h = hello(OWNER, 9, "Kenny Wu", now);
    expect(h.text).toBe("Good morning, Kenny. 2 changes in your network this week.");
    expect(h.cards.map(c => c.text)).toEqual(["Cole Atkinson posted about PM hiring", "Cole Atkinson may have moved from Shopify to Lightspeed"]);
    expect(hello("web:github.com/nobody", 20).text).toBe("Good evening. What can I find for you?");
    const { GET } = await import("../app/api/chat/hello/route");
    const res = await GET(call(`/api/chat/hello?owner=${encodeURIComponent(CLAIM)}&hour=15`, { origin: EXT }));
    expect(res.headers.get("access-control-allow-origin")).toBe(EXT);
    expect((await res.json()).text).toMatch(/^Good afternoon\./);
  });

  it("maps run events to short progress lines", () => {
    expect(progressLine({ type: "step.started", step: "orbit", label: "Mapping who's around them", seq: 0, t: 0 })).toBe("Mapping who's around them");
    expect(progressLine({ type: "target.found", target: TARGET, seq: 1, t: 0 })).toBe("Found Maya Lee at Glow Recipe");
    expect(progressLine({ type: "stats", stats: { pagesRead: 1, edgesVerified: 0, edgesRejected: 0, people: 0, ms: 0 }, seq: 2, t: 0 })).toBeUndefined();
  });
});
