// The BlueBubbles webhook handler with a fake engine: no Next, no network.
import { afterEach, describe, expect, it } from "vitest";
import { db, markInbound } from "../db";
import { handleWebhook, mapPayload, resetInboundForTests, secretOk, type InboundDeps } from "./inbound";

afterEach(() => { db().exec("DELETE FROM inbound_messages;"); resetInboundForTests(); });

function deps() {
  const delivered: { from: string; text: string }[] = [];
  const logs: string[] = [];
  const d: InboundDeps = { secret: "hook-secret", seen: markInbound, deliver: (from, text) => { delivered.push({ from, text }); }, debug: m => { logs.push(m); } };
  return { d, delivered, logs };
}

const post = (body: unknown, secret = "hook-secret") =>
  new Request(`http://bridge.test/api/sms/inbound?secret=${encodeURIComponent(secret)}`, { method: "POST", body: JSON.stringify(body) });

// Current BlueBubbles servers: the sender in data.handle.address.
const current = (over: Record<string, unknown> = {}) => ({
  type: "new-message",
  data: { guid: "msg-1", text: "get a skincare brand deal", isFromMe: false, handle: { address: "+15551234567", service: "iMessage" }, chats: [{ guid: "iMessage;-;+15551234567" }], dateCreated: 1, ...over },
});
// Older payloads: no handle object, the sender only in the chat guid.
const older = { type: "new-message", data: { guid: "msg-2", text: "Kay Brooks, beauty creator", isFromMe: false, handle: null, chats: [{ guid: "iMessage;-;kay@example.com", chatIdentifier: "kay@example.com" }] } };

describe("POST /api/sms/inbound", () => {
  it("rejects a missing or wrong secret", async () => {
    const { d, delivered } = deps();
    expect((await handleWebhook(post(current(), "nope"), d)).status).toBe(403);
    expect((await handleWebhook(new Request("http://bridge.test/api/sms/inbound", { method: "POST", body: "{}" }), d)).status).toBe(403);
    expect((await handleWebhook(post(current()), { ...d, secret: undefined })).status).toBe(403);
    expect(delivered).toEqual([]);
  });

  it("hands a new message to the engine", async () => {
    const { d, delivered } = deps();
    const res = await handleWebhook(post(current()), d);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, handled: true });
    expect(delivered).toEqual([{ from: "+15551234567", text: "get a skincare brand deal" }]);
  });

  it("ignores StanLead's own texts", async () => {
    const { d, delivered } = deps();
    const res = await handleWebhook(post(current({ isFromMe: true, guid: "mine" })), d);
    expect(await res.json()).toMatchObject({ handled: false, reason: "from me" });
    expect(delivered).toEqual([]);
  });

  it("answers a repeated guid once", async () => {
    const { d, delivered } = deps();
    await handleWebhook(post(current()), d);
    const again = await handleWebhook(post(current()), d);
    expect(await again.json()).toMatchObject({ handled: false, reason: "duplicate" });
    expect(delivered).toHaveLength(1);
  });

  it("maps the older payload shape", async () => {
    const { d, delivered } = deps();
    await handleWebhook(post(older), d);
    expect(delivered).toEqual([{ from: "kay@example.com", text: "Kay Brooks, beauty creator" }]);
  });

  it("skips other events, group chats and empty texts", () => {
    expect(mapPayload({ type: "updated-message", data: current().data })).toEqual({ skip: "event updated-message" });
    expect(mapPayload(current({ chats: [{ guid: "iMessage;+;chat123" }] }))).toEqual({ skip: "group chat" });
    expect(mapPayload(current({ text: null }))).toEqual({ skip: "no text" });
  });

  it("logs the first unmapped shape once, keys only", async () => {
    const { d, delivered, logs } = deps();
    const weird = { type: "new-message", data: { message: { body: "+15550000000 secret text" } } };
    expect(await (await handleWebhook(post(weird), d)).json()).toMatchObject({ handled: false, reason: "unmapped" });
    await handleWebhook(post(weird), d);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain('"body":"string"');
    expect(logs[0]).not.toContain("secret text");
    expect(delivered).toEqual([]);
  });

  it("rejects a non-JSON body", async () => {
    const { d } = deps();
    const res = await handleWebhook(new Request("http://bridge.test/x?secret=hook-secret", { method: "POST", body: "not json" }), d);
    expect(res.status).toBe(400);
  });

  it("compares secrets of any length", () => {
    expect(secretOk("a", "a")).toBe(true);
    expect(secretOk("a", "ab")).toBe(false);
    expect(secretOk(null, "a")).toBe(false);
  });
});
