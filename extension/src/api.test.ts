import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimLiJobs, forgetEverything, HttpError, ingestPage, listPeople, logout, me, savePerson, setSignedOutHandler, SignedOut, startPhone, verifyPhone } from "./api";
import { act, hello, postToolResult, streamChat } from "./chat/api";
import { listPeople as peopleList, patchPerson } from "./people/api";
import { agentStep } from "./smart/api";
import { cleanPhone, devCodeOf, resendSeconds, signInError } from "./signin";

const BASE = "http://localhost:3000";
type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let reply: (url: string) => Response;
let signedOut = 0;

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const headerOf = (c: Call, k: string) => (c.init.headers as Record<string, string> | undefined)?.[k];

beforeEach(() => {
  calls = []; signedOut = 0;
  reply = () => json(200, { ok: true, people: [], jobs: [], updated: false, changes: [], nudges: [], text: "", cards: [], suggestions: [] });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => { calls.push({ url, init }); return reply(url); }));
  setSignedOutHandler(() => { signedOut++; });
});
afterEach(() => vi.unstubAllGlobals());

describe("every personal call carries the Bearer token and no owner", () => {
  const cases: [string, () => Promise<unknown>][] = [
    ["savePerson", () => savePerson(BASE, "tok", { person: { name: "Sam Lee", url: "https://example.com/sam" }, closeness: 2 })],
    ["listPeople", () => listPeople(BASE, "tok")],
    ["forgetEverything", () => forgetEverything(BASE, "tok")],
    ["ingestPage", () => ingestPage(BASE, "tok", { personKey: "k", url: "https://example.com", title: "t", text: "x" })],
    ["claimLiJobs", () => claimLiJobs(BASE, "tok", 2)],
    ["chat act", () => act(BASE, "tok", { act: "dismiss", personKey: "k" })],
    ["chat hello", () => hello(BASE, "tok", 9, "Sam")],
    ["tool result", () => postToolResult(BASE, "tok", "c1", { ok: true, result: {} })],
    ["people list", () => peopleList(BASE, "tok")],
    ["people patch", () => patchPerson(BASE, "tok", "k", { note: "hi" })],
    ["agent step", () => agentStep(BASE, "tok", { task: {}, observation: {} } as never)],
    ["me", () => me(BASE, "tok")],
    ["logout", () => logout(BASE, "tok")],
  ];
  for (const [name, run] of cases) {
    it(name, async () => {
      await run().catch(() => {});
      expect(calls).toHaveLength(1);
      const c = calls[0];
      expect(headerOf(c, "authorization")).toBe("Bearer tok");
      expect(c.url).not.toMatch(/owner=/);
      if (typeof c.init.body === "string") expect(Object.keys(JSON.parse(c.init.body))).not.toContain("owner");
    });
  }
  it("the chat turn too", async () => {
    reply = () => new Response("data: {\"type\":\"done\"}\n\n", { status: 200 });
    const seen: unknown[] = [];
    await streamChat(BASE, "tok", { chatId: "c", message: "hi", history: [], linkedin: false }, e => seen.push(e));
    expect(headerOf(calls[0], "authorization")).toBe("Bearer tok");
    expect(JSON.parse(String(calls[0].init.body))).not.toHaveProperty("owner");
    expect(seen).toEqual([{ type: "done" }]);
  });
});

describe("a 401 {error:\"sign_in\"} anywhere signs her out", () => {
  beforeEach(() => { reply = () => json(401, { error: "sign_in" }); });
  it("clears the token once and throws SignedOut", async () => {
    await expect(listPeople(BASE, "old")).rejects.toBeInstanceOf(SignedOut);
    expect(signedOut).toBe(1);
  });
  it("from the chat, People, Scout and the worker's calls alike", async () => {
    for (const run of [() => act(BASE, "old", { act: "dismiss" }), () => peopleList(BASE, "old"), () => ingestPage(BASE, "old", { personKey: "k", url: "u", title: "", text: "" }), () => claimLiJobs(BASE, "old", 1),
      () => streamChat(BASE, "old", { chatId: "c", message: "hi", history: [], linkedin: false }, () => {})]) {
      const err = await run().then(() => null, e => e);
      expect(err).toBeInstanceOf(SignedOut);
      expect((err as HttpError).status).toBe(401);
    }
    expect(signedOut).toBe(5);
  });
  it("a different 401 or a 403 is just an error, not a sign-out", async () => {
    reply = () => json(401, { error: "nope" });
    await expect(listPeople(BASE, "t")).rejects.not.toBeInstanceOf(SignedOut);
    reply = () => json(403, { error: "sign_in" });
    await expect(listPeople(BASE, "t")).rejects.toThrow("sign_in");
    expect(signedOut).toBe(0);
  });
});

describe("phone sign-in", () => {
  it("start sends the number; verify says it's the extension; neither sends a token", async () => {
    reply = url => url.endsWith("/start") ? json(200, { ok: true, masked: "+1 •••• 0123", devCode: "123456", resendAfterMs: 45_000 }) : json(200, { ok: true, owner: "acct", phone: "+15555550123", links: [], token: "tok" });
    const sent = await startPhone(BASE, "+1 555 555 0123");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phone: "+1 555 555 0123" });
    expect(devCodeOf(sent)).toBe("123456");
    expect(resendSeconds(sent)).toBe(45);
    const s = await verifyPhone(BASE, "+1 555 555 0123", "123456");
    expect(JSON.parse(String(calls[1].init.body))).toEqual({ phone: "+1 555 555 0123", code: "123456", client: "extension" });
    expect(s.token).toBe("tok");
    for (const c of calls) expect(headerOf(c, "authorization")).toBeUndefined();
  });
  it("a wrong code is an error she can read, not a sign-out", async () => {
    reply = () => json(401, { error: "bad_code" });
    const err = await verifyPhone(BASE, "+15555550123", "000000").then(() => null, e => e);
    expect(signInError(err, BASE)).toBe("That code didn't work. Check it, or send a new one.");
    expect(signedOut).toBe(0);
  });
  it("words for the other failures", () => {
    expect(signInError(new HttpError("HTTP 500", 500), BASE)).toMatch(/couldn't sign you in \(HTTP 500\)/);
    expect(signInError(new HttpError("slow down", 429), BASE)).toMatch(/Too many tries/);
    expect(signInError(new TypeError("Failed to fetch"), BASE)).toBe(`Can't reach StanLead at ${BASE}. Is it running?`);
    expect(resendSeconds({ ok: true, masked: "" })).toBe(30);
    expect(devCodeOf({ ok: true, masked: "", code: "12 34 56" })).toBe("123456");
    expect(devCodeOf({ ok: true, masked: "" })).toBe("");
  });
  it("only takes something shaped like a phone number", () => {
    expect(cleanPhone(" +1 (555) 555-0123 ")).toBe("+1 (555) 555-0123");
    for (const bad of ["", "12345", "https://example.com", "555-CALL-NOW", "+1234567890123456"]) expect(cleanPhone(bad)).toBeNull();
  });
});
