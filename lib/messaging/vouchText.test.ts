// The vouch text: B vouches on a Path Card and StanLead texts the person who started that run over
// Text StanLead (the sim transport), never B or D, never a web run, once per card per level.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as vouchPOST } from "../../app/api/cards/[id]/vouch/route";
import { createCard, isCardError } from "../cards";
import { db, saveConversation, saveSnapshot } from "../db";
import { resetEnvForTests } from "../env";
import { loadCard } from "../mock/fixtures";
import { registry } from "../registry";
import { emptySnapshot } from "../testing/ctx";
import type { RunSnapshot, VouchLevel } from "../types";
import { simTransport } from "./sim";
import { vouchText } from "./text";

const BASE = "http://vouch.test";
const SMS = "+15550001";

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(path.join(tmpdir(), "bridge-vouchtext-"));
  vi.stubEnv("DATA_DIR", dataDir);
  vi.stubEnv("PUBLIC_BASE_URL", BASE);
  vi.stubEnv("MESSAGING", "sim");
  resetEnvForTests();
});
afterEach(() => {
  vi.restoreAllMocks();
  registry.clear();
  db().exec("DELETE FROM runs; DELETE FROM cards; DELETE FROM vouches; DELETE FROM conversations;");
  rmSync(dataDir, { recursive: true, force: true });
});

let n = 0;
async function run(id: string, extra: Partial<RunSnapshot> = {}): Promise<RunSnapshot> {
  const c = await loadCard();
  const snap: RunSnapshot = {
    ...emptySnapshot({ name: "Kay Brooks", about: "beauty creator", links: [] }, "Get a skincare brand deal"),
    id, status: "completed", people: c.people, paths: [c.path],
    messages: { [c.path.id]: { toB: "Hey Jordan", toD: c.toD, talkingPoints: { withB: [], withD: c.talkingPointsWithD }, style: "generic" } },
    ...extra,
  };
  saveSnapshot(snap);
  return snap;
}

function card(runId: string, pathId: string) {
  const c = createCard(runId, pathId, BASE);
  if (isCardError(c)) throw new Error(c.error);
  return { id: c.id, k: new URL(c.bridgeUrl).searchParams.get("k")!, bridgeUrl: c.bridgeUrl, targetUrl: c.targetUrl };
}

function vouchReq(id: string, k: string, level: VouchLevel) {
  const form = new FormData();
  form.set("k", k);
  form.set("level", level);
  return vouchPOST(new Request(`${BASE}/api/cards/${id}/vouch`, { method: "POST", body: form }), { params: Promise.resolve({ id }) });
}

// A fresh handle per test: the sim transport and its threads live for the whole file.
const handle = () => `${SMS}${n++}`;
const outTo = (h: string) => simTransport().history(h).filter(m => m.dir === "out").map(m => m.text);
const settle = () => new Promise(r => setTimeout(r, 30));
const until = async (ok: () => boolean, ms = 2_000) => {
  const t0 = Date.now();
  while (!ok()) { if (Date.now() - t0 > ms) throw new Error("timed out"); await new Promise(r => setTimeout(r, 5)); }
};

describe("vouchText", () => {
  it("names B and D, links the target view, and adds the intro line only for intro", () => {
    expect(vouchText("Jordan Park", "Maya Lee", "mention", `${BASE}/c/abc`))
      .toBe(`Jordan just vouched for you (mention me). Send Maya this: ${BASE}/c/abc`);
    expect(vouchText("Jordan Park", "Maya Lee", "intro", `${BASE}/c/abc`))
      .toBe(`Jordan just vouched for you (intro). Send Maya this: ${BASE}/c/abc\nJordan offered to introduce you; they'll reach out to Maya.`);
    expect(vouchText("Jordan Park", "Maya Lee", "advice", `${BASE}/c/abc`)).toBeUndefined();
    expect(vouchText("Jordan Park", "Maya Lee", "not_now", `${BASE}/c/abc`)).toBeUndefined();
  });
});

describe("a vouch texts the Text StanLead user", () => {
  it("a run started by text: that handle gets the target link, B and D get nothing", async () => {
    const h = handle();
    const snap = await run("r_sms");
    saveConversation({ handle: h, state: "done", runId: snap.id, updatedAt: Date.now() });
    const c = card(snap.id, snap.paths![0].id);
    expect((await vouchReq(c.id, c.k, "intro")).status).toBe(200);
    await until(() => outTo(h).length > 0);
    expect(outTo(h)).toEqual([`Jordan just vouched for you (intro). Send Maya this: ${BASE}/c/${c.id}\nJordan offered to introduce you; they'll reach out to Maya.`]);
    expect(outTo(h)[0]).toContain(c.targetUrl);
    expect(outTo(h)[0]).not.toContain("?k=");
    expect(outTo(h)[0]).not.toContain(c.k);
  });

  it("a web run (no conversation): no text", async () => {
    const h = handle();
    saveConversation({ handle: h, state: "done", runId: "r_other", updatedAt: Date.now() });
    const send = vi.spyOn(simTransport(), "send");
    const snap = await run("r_web");
    const c = card(snap.id, snap.paths![0].id);
    expect((await vouchReq(c.id, c.k, "intro")).status).toBe(200);
    await settle();
    expect(send).not.toHaveBeenCalled();
    expect(outTo(h)).toEqual([]);
  });

  it("a replay whose source was the text run: the original handle gets it", async () => {
    const h = handle();
    const src = await run("r_src_sms");
    saveConversation({ handle: h, state: "done", runId: src.id, updatedAt: Date.now() });
    const rep = await run("r_rep_web", { sourceRunId: src.id });
    const c = card(rep.id, rep.paths![0].id);
    expect((await vouchReq(c.id, c.k, "mention")).status).toBe(200);
    await until(() => outTo(h).length > 0);
    expect(outTo(h)).toEqual([`Jordan just vouched for you (mention me). Send Maya this: ${BASE}/c/${c.id}`]);
  });

  it("a conversation on a replay of the card's run gets it too", async () => {
    const h = handle();
    const src = await run("r_src_web");
    const rep = await run("r_rep_sms", { sourceRunId: src.id });
    saveConversation({ handle: h, state: "done", runId: rep.id, updatedAt: Date.now() });
    const c = card(src.id, src.paths![0].id);
    expect((await vouchReq(c.id, c.k, "mention")).status).toBe(200);
    await until(() => outTo(h).length > 0);
    expect(outTo(h)).toHaveLength(1);
  });

  it("a transport error: the vouch still returns ok and is stored", async () => {
    const h = handle();
    const snap = await run("r_fail");
    saveConversation({ handle: h, state: "done", runId: snap.id, updatedAt: Date.now() });
    const send = vi.spyOn(simTransport(), "send").mockRejectedValue(new Error("BlueBubbles is down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const c = card(snap.id, snap.paths![0].id);
    const res = await vouchReq(c.id, c.k, "intro");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ rung: "vouched", vouch: { level: "intro" } });
    await until(() => log.mock.calls.length > 0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0][0])).toContain("BlueBubbles is down");
  });

  it("a duplicate vouch, or a flip back to a level, texts once per level", async () => {
    const h = handle();
    const snap = await run("r_dup");
    saveConversation({ handle: h, state: "done", runId: snap.id, updatedAt: Date.now() });
    const c = card(snap.id, snap.paths![0].id);
    await vouchReq(c.id, c.k, "intro");
    await vouchReq(c.id, c.k, "intro");
    await until(() => outTo(h).length > 0);
    await settle();
    expect(outTo(h)).toHaveLength(1);
    await vouchReq(c.id, c.k, "mention");
    await vouchReq(c.id, c.k, "intro");
    await until(() => outTo(h).length > 1);
    await settle();
    expect(outTo(h)).toHaveLength(2);
    expect(outTo(h)[1]).toContain("(mention me)");
  });

  it("Advice only and Not now send nothing", async () => {
    const h = handle();
    const snap = await run("r_advice");
    saveConversation({ handle: h, state: "done", runId: snap.id, updatedAt: Date.now() });
    const c = card(snap.id, snap.paths![0].id);
    await vouchReq(c.id, c.k, "advice");
    await vouchReq(c.id, c.k, "not_now");
    await settle();
    expect(outTo(h)).toEqual([]);
  });
});
