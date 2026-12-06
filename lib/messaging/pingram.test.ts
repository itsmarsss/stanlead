// Pingram SMS (D64) with a fake client and locally signed webhooks: no network.
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db, isSmsOptedOut, markInbound, setSmsOptOut } from "../db";
import { ownerKeyFor } from "../memory";
import { linkOwner } from "../owners";
import {
  createPingram, handlePingramWebhook, HELP_REPLY, keywordOf, normalizePhone, resetPingramForTests, sendSms,
  START_REPLY, STOP_REPLY, type PingramClient, type PingramInboundDeps,
} from "./pingram";

const PHONE = "+15555550123";
const SECRET = "pingram_whsecret_test";

afterEach(() => {
  db().exec("DELETE FROM inbound_messages; DELETE FROM sms_optouts; DELETE FROM owner_aliases;");
  resetPingramForTests();
});

function fakeClient(res: unknown = { trackingId: "t1", messages: [] }) {
  const sent: { type: string; to: string; message: string }[] = [];
  const client: PingramClient = { sms: { send: async req => { sent.push(req); return res; } } };
  return { client, sent };
}

describe("normalizePhone / keywordOf", () => {
  it("normalises numbers to E.164", () => {
    expect(normalizePhone("+1 (555) 555-0123")).toBe(PHONE);
    expect(normalizePhone("555 555 0123")).toBe(PHONE);
    expect(normalizePhone("15555550123")).toBe(PHONE);
    expect(normalizePhone("kay@example.com")).toBeUndefined();
    expect(normalizePhone("12")).toBeUndefined();
  });
  it("reads carrier keywords as the whole text only", () => {
    expect(keywordOf(" Stop ")).toBe("stop");
    expect(keywordOf("unsubscribe.")).toBe("stop");
    expect(keywordOf("START")).toBe("start");
    expect(keywordOf("help")).toBe("help");
    expect(keywordOf("stop looking for VCs")).toBeUndefined();
    expect(keywordOf("yes")).toBeUndefined();
  });
});

describe("Pingram transport", () => {
  it("sends with the notification type to the E.164 number, long replies in parts", async () => {
    const { client, sent } = fakeClient();
    const t = createPingram({ client, type: "stanlead_reply", partGapMs: 0 });
    await t.send("555-555-0123", "hello");
    expect(sent).toEqual([{ type: "stanlead_reply", to: PHONE, message: "hello" }]);
    await t.send(PHONE, `${"word ".repeat(200)}`);
    expect(sent.length).toBeGreaterThan(2);
    expect(sent.slice(1).every(s => s.message.length <= 600)).toBe(true);
  });

  it("never texts an opted-out number, except the raw STOP confirmation", async () => {
    const { client, sent } = fakeClient();
    const t = createPingram({ client, type: "x", partGapMs: 0, optedOut: h => h === PHONE });
    await t.send(PHONE, "hi");
    expect(sent).toHaveLength(0);
    await t.sendRaw(PHONE, STOP_REPLY);
    expect(sent).toHaveLength(1);
  });

  it("throws on an error body or SDK error without leaking the SDK's message", async () => {
    const bad = createPingram({ client: fakeClient({ trackingId: "t", error: { code: "INVALID_NUMBER", message: "x" } }).client, type: "x", partGapMs: 0 });
    await expect(bad.send(PHONE, "hi")).rejects.toThrow("Pingram send failed (INVALID_NUMBER)");
    const boom: PingramClient = { sms: { send: async () => { throw Object.assign(new Error("Authorization: Bearer pingram_sk_secret"), { response: { status: 401 } }); } } };
    const t = createPingram({ client: boom, type: "x", partGapMs: 0 });
    const err = await t.send(PHONE, "hi").catch((e: Error) => e);
    expect(String(err)).toContain("HTTP 401");
    expect(String(err)).not.toContain("pingram_sk");
  });

  it("sendSms sends nothing to an opted-out or invalid number", async () => {
    setSmsOptOut(PHONE, true);
    expect(await sendSms(PHONE, "code 123456")).toBe(false);
    expect(await sendSms("not a number", "x")).toBe(false);
  });
});

// ---- Webhook ----

function signed(body: unknown, opts: { id?: string; secret?: string; ts?: number } = {}) {
  const payload = JSON.stringify(body);
  const id = opts.id ?? "trk_1";
  const ts = String(opts.ts ?? Date.now());
  const sig = createHmac("sha256", opts.secret ?? SECRET).update(`${id}.${ts}.${payload}`).digest("hex");
  return new Request("http://bridge.test/api/sms/pingram", {
    method: "POST", body: payload,
    headers: { "content-type": "application/json", "x-pingram-id": id, "x-pingram-signature": `v1,${sig}`, "x-pingram-timestamp": ts },
  });
}

const inbound = (text: string, from = "+1 555 555 0123") =>
  ({ eventType: "SMS_INBOUND", from, to: "+15555550199", text, receivedAt: "2026-12-06T12:00:00Z" });

function deps(secret: string | undefined = SECRET) {
  const delivered: { from: string; text: string }[] = [];
  const replies: { to: string; text: string }[] = [];
  const d: PingramInboundDeps = {
    secret, seen: markInbound,
    deliver: (from, text) => { delivered.push({ from, text }); },
    reply: (to, text) => { replies.push({ to, text }); },
    optOut: (h, out) => setSmsOptOut(h, out),
    isOptedOut: isSmsOptedOut,
    debug: () => {},
  };
  return { d, delivered, replies };
}

describe("POST /api/sms/pingram", () => {
  it("hands a signed inbound text to the engine, keyed by the E.164 number, once", async () => {
    const { d, delivered } = deps();
    const res = await handlePingramWebhook(signed(inbound("get a skincare brand deal")), d);
    expect(await res.json()).toEqual({ ok: true, handled: true });
    expect(delivered).toEqual([{ from: PHONE, text: "get a skincare brand deal" }]);
    // A retry keeps X-Pingram-Id: no second reply.
    expect(await (await handlePingramWebhook(signed(inbound("get a skincare brand deal")), d)).json()).toMatchObject({ handled: false, reason: "duplicate" });
    expect(delivered).toHaveLength(1);
  });

  it("rejects a bad signature, a stale timestamp or a missing secret", async () => {
    const { d, delivered } = deps();
    expect((await handlePingramWebhook(signed(inbound("hi"), { secret: "wrong" }), d)).status).toBe(401);
    expect((await handlePingramWebhook(signed(inbound("hi"), { ts: Date.now() - 10 * 60_000 }), d)).status).toBe(401);
    expect((await handlePingramWebhook(new Request("http://bridge.test/x", { method: "POST", body: "{}" }), d)).status).toBe(401);
    expect((await handlePingramWebhook(signed(inbound("hi")), deps("").d)).status).toBe(403);
    expect(delivered).toHaveLength(0);
  });

  it("STOP opts out and confirms once; later texts are dropped; START opts back in", async () => {
    const { d, delivered, replies } = deps();
    await handlePingramWebhook(signed(inbound("STOP"), { id: "a" }), d);
    expect(isSmsOptedOut(PHONE)).toBe(true);
    expect(replies).toEqual([{ to: PHONE, text: STOP_REPLY }]);
    await handlePingramWebhook(signed(inbound("stop"), { id: "b" }), d);
    expect(replies).toHaveLength(1);
    expect(await (await handlePingramWebhook(signed(inbound("find me a VC"), { id: "c" }), d)).json()).toMatchObject({ handled: false, reason: "opted out" });
    expect(delivered).toHaveLength(0);
    await handlePingramWebhook(signed(inbound("start"), { id: "d" }), d);
    expect(isSmsOptedOut(PHONE)).toBe(false);
    expect(replies.at(-1)).toEqual({ to: PHONE, text: START_REPLY });
    expect(delivered).toHaveLength(0);   // keywords never reach the engine
  });

  it("HELP gets the help text; Pingram's own opt-out events are stored without a reply", async () => {
    const { d, replies } = deps();
    await handlePingramWebhook(signed(inbound("HELP"), { id: "h" }), d);
    expect(replies).toEqual([{ to: PHONE, text: HELP_REPLY }]);
    await handlePingramWebhook(signed({ eventType: "SMS_UNSUBSCRIBE", notificationId: "stanlead_reply", channel: "SMS", userId: "u", from: PHONE }, { id: "u1" }), d);
    expect(isSmsOptedOut(PHONE)).toBe(true);
    // Pingram already confirmed: our STOP after its event does not text again.
    await handlePingramWebhook(signed(inbound("STOP"), { id: "s" }), d);
    expect(replies).toHaveLength(1);
    await handlePingramWebhook(signed({ eventType: "SMS_SUBSCRIBE", trackingId: "t", from: PHONE }, { id: "u2" }), d);
    expect(isSmsOptedOut(PHONE)).toBe(false);
  });

  it("ignores other events and empty texts", async () => {
    const { d, delivered } = deps();
    expect(await (await handlePingramWebhook(signed({ eventType: "SMS_DELIVERED", trackingId: "t" }, { id: "e1" }), d)).json()).toMatchObject({ handled: false, reason: "event SMS_DELIVERED" });
    expect(await (await handlePingramWebhook(signed(inbound("  "), { id: "e2" }), d)).json()).toMatchObject({ handled: false, reason: "no text" });
    expect(delivered).toHaveLength(0);
  });

  it("the number is the login: a number linked to a web identity keys the same network (D57)", async () => {
    const { d, delivered } = deps();
    await handlePingramWebhook(signed(inbound("intro to a seed VC")), d);
    const from = delivered[0]!.from;
    expect(ownerKeyFor({ handle: from })).toBe("sms:+15555550123");
    expect(linkOwner("https://github.com/example-user", from)).toMatchObject({ ok: true });
    expect(ownerKeyFor({ handle: from })).toBe("web:github.com/example-user");
  });
});
