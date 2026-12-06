import { describe, expect, it } from "vitest";
import { chatKey } from "./model";
import { BYTES_MAX, chatTitle, CHATS_MAX, ChatStore, indexKey, itemsKey, parseIndex, upsert, when, type Area, type ChatMeta } from "./history";
import type { Item } from "./types";

const OWNER = "https://example.com/you";

function fakeArea(init: Record<string, unknown> = {}): Area & { data: Map<string, unknown> } {
  const data = new Map(Object.entries(structuredClone(init)));
  return {
    data,
    async get(keys) { return Object.fromEntries(keys.filter(k => data.has(k)).map(k => [k, structuredClone(data.get(k))])); },
    async set(o) { for (const [k, v] of Object.entries(o)) data.set(k, structuredClone(v)); },
    async remove(keys) { for (const k of keys) data.delete(k); },
  };
}

const convo = (q: string): Item[] => [
  { id: "a0", kind: "assistant", text: "Good morning." },
  { id: "u1", kind: "user", text: q },
  { id: "a1", kind: "assistant", text: "Here's who I found." },
];

describe("chatTitle", () => {
  it("is the first thing she asked, on one line", () => {
    expect(chatTitle(convo("  Who do I know\n at Shopify?  "))).toBe("Who do I know at Shopify?");
  });
  it("is cut at 60 characters", () => {
    const t = chatTitle(convo("x".repeat(100)));
    expect(t.length).toBe(60);
    expect(t.endsWith("…")).toBe(true);
  });
  it("is New chat before she asks", () => {
    expect(chatTitle([{ id: "a", kind: "assistant", text: "Hi" }])).toBe("New chat");
  });
});

describe("upsert: newest first, capped", () => {
  const meta = (i: number, bytes = 10): ChatMeta => ({ id: `c${i}`, title: `t${i}`, created: i, updated: i, bytes });
  it("drops the oldest past CHATS_MAX", () => {
    let index = parseIndex(undefined);
    const dropped: string[] = [];
    for (let i = 1; i <= CHATS_MAX + 3; i++) { const r = upsert(index, meta(i)); index = r.index; dropped.push(...r.dropped); }
    expect(index.chats).toHaveLength(CHATS_MAX);
    expect(index.chats[0].id).toBe(`c${CHATS_MAX + 3}`);
    expect(dropped).toEqual(["c1", "c2", "c3"]);
  });
  it("drops the oldest past BYTES_MAX but never the chat being written", () => {
    let index = parseIndex(undefined);
    index = upsert(index, meta(1, BYTES_MAX / 2)).index;
    index = upsert(index, meta(2, BYTES_MAX / 2)).index;
    const r = upsert(index, meta(3, BYTES_MAX));
    expect(r.index.chats.map(c => c.id)).toEqual(["c3"]);
    expect(r.dropped).toEqual(["c2", "c1"]);
  });
  it("moves an updated chat to the top without duplicating it", () => {
    let index = upsert(upsert(parseIndex(undefined), meta(1)).index, meta(2)).index;
    index = upsert(index, { ...meta(1), updated: 9 }).index;
    expect(index.chats.map(c => c.id)).toEqual(["c1", "c2"]);
  });
  it("parseIndex drops malformed rows", () => {
    expect(parseIndex({ current: "c1", chats: [{ id: "c1", title: "t", updated: 1 }, { id: 2 }, null] }).chats).toEqual([{ id: "c1", title: "t", updated: 1, created: 1, bytes: 0 }]);
    expect(parseIndex("junk")).toEqual({ v: 1, chats: [] });
  });
});

describe("ChatStore", () => {
  it("restores the open chat on reopen", async () => {
    const area = fakeArea();
    let t = 1_000;
    const a = new ChatStore(area, OWNER, () => t++);
    expect((await a.load()).items).toEqual([]);
    await a.save("chat_1", convo("Who do I know at Shopify?"));
    const b = new ChatStore(area, OWNER);
    const c = await b.load();
    expect(c.chatId).toBe("chat_1");
    expect(c.items.map(i => i.id)).toEqual(["a0", "u1", "a1"]);
    expect(b.chats.map(x => x.title)).toEqual(["Who do I know at Shopify?"]);
  });

  it("keeps every conversation; opening one continues it with its chatId", async () => {
    const area = fakeArea();
    let t = 1_000;
    const s = new ChatStore(area, OWNER, () => t++);
    await s.load();
    await s.save("chat_1", convo("first"));
    await s.save("chat_2", convo("second"));
    expect(s.chats.map(c => c.id)).toEqual(["chat_2", "chat_1"]);
    const one = await s.open("chat_1");
    expect(one?.chatId).toBe("chat_1");
    await s.save("chat_1", [...one!.items, { id: "u2", kind: "user", text: "more" }]);
    expect(s.chats.map(c => c.id)).toEqual(["chat_1", "chat_2"]);
    expect((await new ChatStore(area, OWNER).load()).chatId).toBe("chat_1");
  });

  it("doesn't list a chat before she says anything", async () => {
    const area = fakeArea();
    const s = new ChatStore(area, OWNER);
    await s.load();
    await s.save("chat_g", [{ id: "a0", kind: "assistant", text: "Good morning." }]);
    expect(s.chats).toEqual([]);
    expect(area.data.has(itemsKey(OWNER, "chat_g"))).toBe(false);
  });

  it("caps the number of chats and deletes the dropped rows", async () => {
    const area = fakeArea();
    let t = 1_000;
    const s = new ChatStore(area, OWNER, () => t++);
    await s.load();
    for (let i = 0; i < CHATS_MAX + 2; i++) await s.save(`chat_${i}`, convo(`q${i}`));
    expect(s.chats).toHaveLength(CHATS_MAX);
    expect(area.data.has(itemsKey(OWNER, "chat_0"))).toBe(false);
    expect(area.data.has(itemsKey(OWNER, "chat_1"))).toBe(false);
    expect(area.data.has(itemsKey(OWNER, "chat_2"))).toBe(true);
  });

  it("deletes one chat; deleting the open one starts fresh on reopen", async () => {
    const area = fakeArea();
    let t = 1_000;
    const s = new ChatStore(area, OWNER, () => t++);
    await s.load();
    await s.save("chat_1", convo("first"));
    await s.save("chat_2", convo("second"));
    await s.delete("chat_1");
    expect(s.chats.map(c => c.id)).toEqual(["chat_2"]);
    expect(area.data.has(itemsKey(OWNER, "chat_1"))).toBe(false);
    await s.delete("chat_2");
    const c = await new ChatStore(area, OWNER).load();
    expect(c.items).toEqual([]);
    expect(c.chatId).not.toBe("chat_2");
  });

  it("migrates the single chat earlier builds stored", async () => {
    const area = fakeArea({ [chatKey(OWNER)]: { chatId: "chat_old", items: convo("old question") } });
    const s = new ChatStore(area, OWNER);
    const c = await s.load();
    expect(c.chatId).toBe("chat_old");
    expect(s.chats.map(x => x.title)).toEqual(["old question"]);
    expect(area.data.has(chatKey(OWNER))).toBe(false);
    expect(area.data.has(indexKey(OWNER))).toBe(true);
  });

  it("keeps owners apart", async () => {
    const area = fakeArea();
    const a = new ChatStore(area, OWNER);
    await a.load(); await a.save("chat_1", convo("mine"));
    const b = new ChatStore(area, "https://example.com/someone-else");
    expect((await b.load()).items).toEqual([]);
    expect(b.chats).toEqual([]);
  });
});

describe("when", () => {
  const now = new Date(2026, 11, 6, 15, 0).getTime();
  it("today, yesterday, weekday, date", () => {
    expect(when(new Date(2026, 11, 6, 9, 5).getTime(), now)).toMatch(/^Today, 9:05/);
    expect(when(new Date(2026, 11, 5, 9).getTime(), now)).toBe("Yesterday");
    expect(when(new Date(2026, 11, 2, 9).getTime(), now)).toBe("Wed");
    expect(when(new Date(2026, 10, 12, 9).getTime(), now)).toBe("Nov 12");
    expect(when(new Date(2025, 10, 12, 9).getTime(), now)).toBe("Nov 12, 2025");
  });
});
