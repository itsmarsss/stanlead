// D66: texting StanLead is the chat agent. A scripted fake model and a fake transport: no network,
// no real SMS.
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card } from "../chat";
import { TOOLS } from "../chat-tools";
import { db, isSmsOptedOut, loadConversation, loadSmsChat, markInbound, setSmsOptOut } from "../db";
import { resetEnvForTests } from "../env";
import { resetLimitsForTests } from "../http";
import type { RunRequest } from "../schemas";
import { fakeNet, resetNet, stubKeys, type NetLog } from "../testing/fakeNet";
import { handleAgentText, renderTurn, resetSmsAgentForTests, SLOW_ACK, smsTools, type AgentSmsDeps } from "./agent-sms";
import { handlePingramWebhook } from "./pingram";

const PHONE = "+15555550142";
const SECRET = "pingram_whsecret_test";

beforeEach(() => { vi.stubEnv("MEMORY", "1"); resetEnvForTests(); stubKeys(); });
afterEach(() => {
  resetNet();
  resetLimitsForTests();
  resetSmsAgentForTests();
  db().exec("DELETE FROM sms_chats; DELETE FROM conversations; DELETE FROM inbound_messages; DELETE FROM sms_optouts;");
});

// The nth strong call returns moves[n].
function script(moves: unknown[]): NetLog {
  let n = 0;
  return fakeNet({ llm: (_prompt, model) => (model === "test/strong" ? moves[Math.min(n++, moves.length - 1)] : undefined) });
}

function fake() {
  const sent: { to: string; text: string }[] = [];
  const runs: RunRequest[] = [];
  const d: AgentSmsDeps = {
    send: async (to, text) => { sent.push({ to, text }); },
    tools: TOOLS,
    chat: { startRun: async body => { runs.push(body); return null; }, now: () => Date.UTC(2026, 11, 6) },
    cardUrl: (runId, pathId) => `http://bridge.test/c/${runId}-${pathId}?k=tok`,
    turnMs: 10_000,
  };
  return { d, sent, runs, texts: () => sent.map(s => s.text) };
}

describe("texting StanLead talks to the chat agent", () => {
  it("a greeting gets a conversational reply and is never stored as a goal", async () => {
    const net = script([{ action: "reply", text: "Hey! What do you want to land: a brand deal, a podcast slot, a collab?" }]);
    const f = fake();
    await handleAgentText(f.d, PHONE, "Hey stanlead");
    expect(f.texts()).toEqual(["Hey! What do you want to land: a brand deal, a podcast slot, a collab?"]);
    expect(f.sent.every(s => s.to === PHONE)).toBe(true);
    expect(f.runs).toEqual([]);
    expect(loadConversation(PHONE)).toBeUndefined();
    const prompt = net.llm[0].prompt;
    expect(prompt).toContain("CHANNEL: SMS");
    expect(prompt).toContain("Hey stanlead");
    expect(prompt).not.toMatch(/- browse\(|- linkedin_mutuals\(/);
  });

  it("a goal starts a run: an ack first, then the answer", async () => {
    script([
      { action: "tool", tool: "start_run", args: { goal: "get a skincare brand deal", links: ["https://stan.store/kaybeauty"] }, say: "Looking" },
      { action: "reply", text: "I couldn't start that one. Want me to try again?" },
    ]);
    const f = fake();
    await handleAgentText(f.d, PHONE, "get me a skincare brand deal, my store is stan.store/kaybeauty");
    expect(f.runs).toHaveLength(1);
    expect(f.runs[0].goal).toBe("get a skincare brand deal");
    expect(f.texts()).toEqual([SLOW_ACK.start_run, "I couldn't start that one. Want me to try again?"]);
  });

  it("keeps the conversation across texts", async () => {
    const net = script([{ action: "reply", text: "Hi! What's the goal?" }, { action: "reply", text: "Got it." }]);
    const f = fake();
    await handleAgentText(f.d, PHONE, "Hey stanlead");
    await handleAgentText(f.d, PHONE, "a podcast slot");
    expect(loadSmsChat(PHONE)).toEqual([
      { role: "user", text: "Hey stanlead" }, { role: "assistant", text: "Hi! What's the goal?" },
      { role: "user", text: "a podcast slot" }, { role: "assistant", text: "Got it." },
    ]);
    expect(net.llm[1].prompt).toContain("STANLEAD: Hi! What's the goal?");
    expect(net.llm[1].prompt).toContain("USER: Hey stanlead");
  });

  it("STOP is answered by the webhook and never reaches the agent", async () => {
    const net = script([{ action: "reply", text: "should not be sent" }]);
    const f = fake();
    const turns: Promise<void>[] = [];
    const replies: string[] = [];
    const body = JSON.stringify({ eventType: "SMS_INBOUND", from: PHONE, to: "+15555550199", text: "STOP" });
    const ts = String(Date.now());
    const sig = createHmac("sha256", SECRET).update(`ev1.${ts}.${body}`).digest("hex");
    const req = new Request("http://bridge.test/api/sms/pingram", {
      method: "POST", body, headers: { "content-type": "application/json", "x-pingram-id": "ev1", "x-pingram-signature": `v1,${sig}`, "x-pingram-timestamp": ts },
    });
    const res = await handlePingramWebhook(req, {
      secret: SECRET, seen: markInbound, deliver: (from, text) => { turns.push(handleAgentText(f.d, from, text)); },
      reply: (_to, text) => { replies.push(text); }, optOut: (h, out) => setSmsOptOut(h, out), isOptedOut: isSmsOptedOut, debug: () => {},
    });
    expect(res.status).toBe(200);
    await Promise.all(turns);
    expect(isSmsOptedOut(PHONE)).toBe(true);
    expect(replies).toHaveLength(1);
    expect(turns).toHaveLength(0);
    expect(net.llm).toHaveLength(0);
    expect(f.sent).toHaveLength(0);
  });
});

describe("SMS rendering", () => {
  it("leaves out the browser-only tools", () => {
    const names = smsTools(TOOLS).map(t => t.name);
    expect(names).toContain("start_run");
    expect(names).not.toContain("browse");
    expect(names).not.toContain("linkedin_mutuals");
  });

  it("texts cards as plain lines with a Path Card link", () => {
    const cards: Card[] = [
      { kind: "person", id: "r1:maya", name: "Maya Lee", role: "Partnerships at Glow", why: "runs creator deals", actions: [] },
      { kind: "path", id: "r1:p1", runId: "r1", pathId: "p1", nodes: ["You", "Jordan Park", "Maya Lee"], receipt: "panel" },
      { kind: "messages", id: "r1:p1:m", runId: "r1", pathId: "p1", items: [{ label: "To Jordan", text: "Hey Jordan…" }] },
    ];
    expect(renderTurn("Here's who can say yes.", cards, (r, p) => `http://bridge.test/c/${r}-${p}`)).toBe([
      "Here's who can say yes.",
      "• Maya Lee — Partnerships at Glow (runs creator deals)",
      "You → Jordan Park → Maya Lee\nPath Card: http://bridge.test/c/r1-p1",
      "To Jordan:\nHey Jordan…",
    ].join("\n\n"));
  });
});
