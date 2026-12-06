// Chat history in the side panel: every conversation is kept per account (the server id from phone
// sign-in, never sent anywhere) in chrome.storage.local,
// the newest CHATS_MAX (and at most BYTES_MAX in all), oldest dropped first. One small index key
// lists them (title, dates, size) and points at the open one; each chat's rows live under their
// own key, so a streaming turn rewrites one chat, not all of them. The web app's /chat keeps one
// conversation; the same chatId and history go to /api/chat when she reopens an old one.
// Pure parts and the store are tested in Node with a fake storage area.
import { chatKey, forStorage, fromStorage, newId } from "./model";
import type { Item } from "./types";

export const CHATS_MAX = 30;
export const BYTES_MAX = 4_000_000;   // chrome.storage.local holds 10 MB; settings and the LinkedIn queue need room too
export const TITLE_MAX = 60;

export interface ChatMeta { id: string; title: string; created: number; updated: number; bytes: number }
export interface ChatIndex { v: 1; current?: string; chats: ChatMeta[] }

export const indexKey = (owner: string) => `chats:${owner.trim().toLowerCase()}`;
export const itemsKey = (owner: string, id: string) => `chat:${owner.trim().toLowerCase()}:${id}`;

/** The first thing she asked, on one line, ≤ TITLE_MAX; "New chat" before she asks anything. */
export function chatTitle(items: Item[]): string {
  const first = items.find((x): x is Extract<Item, { kind: "user" }> => x.kind === "user");
  const t = first?.text.replace(/\s+/g, " ").trim() ?? "";
  if (!t) return "New chat";
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1).trimEnd()}…` : t;
}

/** A chat is listed once she has said something in it (a greeting alone isn't a conversation). */
export const worthKeeping = (items: Item[]) => items.some(x => x.kind === "user");

export function parseIndex(v: unknown): ChatIndex {
  const o = v as Partial<ChatIndex> | undefined;
  const chats = Array.isArray(o?.chats) ? o!.chats.filter((c): c is ChatMeta =>
    !!c && typeof c.id === "string" && typeof c.title === "string" && typeof c.updated === "number") : [];
  return { v: 1, ...(typeof o?.current === "string" ? { current: o.current } : {}), chats: chats.map(c => ({ ...c, created: c.created ?? c.updated, bytes: c.bytes ?? 0 })) };
}

/**
 * Puts `meta` in the index (newest first) and drops the oldest past CHATS_MAX or BYTES_MAX. The
 * chat being written (`meta.id`) is never dropped. Returns the new index and the ids to delete.
 */
export function upsert(index: ChatIndex, meta: ChatMeta): { index: ChatIndex; dropped: string[] } {
  const chats = [meta, ...index.chats.filter(c => c.id !== meta.id)].sort((a, b) => b.updated - a.updated);
  const keep: ChatMeta[] = [], dropped: string[] = [];
  let bytes = 0;
  for (const c of chats) {
    const fits = keep.length < CHATS_MAX && bytes + c.bytes <= BYTES_MAX;
    if (fits || c.id === meta.id) { keep.push(c); bytes += c.bytes; } else dropped.push(c.id);
  }
  return { index: { ...index, chats: keep }, dropped };
}

export function without(index: ChatIndex, id: string): ChatIndex {
  const chats = index.chats.filter(c => c.id !== id);
  return { v: 1, ...(index.current && index.current !== id ? { current: index.current } : {}), chats };
}

/** "Today, 3:05 PM", "Yesterday", "Mon", "Nov 12". */
export function when(t: number, now = Date.now()): string {
  const d = new Date(t), n = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(n) - day(d)) / 86_400_000);
  if (days <= 0) return `Today, ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString("en-US", { weekday: "short" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== n.getFullYear() ? { year: "numeric" } : {}) });
}

// ---- The store ----

export interface Area {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string[]): Promise<void>;
}

export interface Chat { chatId: string; items: Item[] }

export class ChatStore {
  private index: ChatIndex = { v: 1, chats: [] };
  constructor(private area: Area, private owner: string, private now: () => number = Date.now) {}

  get chats(): ChatMeta[] { return this.index.chats; }

  /** The open conversation (the one she left), migrating the single stored chat of earlier builds. */
  async load(): Promise<Chat> {
    const ik = indexKey(this.owner), legacy = chatKey(this.owner);
    const s = await this.area.get([ik, legacy]).catch(() => ({} as Record<string, unknown>));
    this.index = parseIndex(s[ik]);
    const old = s[legacy] as { chatId?: unknown; items?: unknown } | undefined;
    if (old && typeof old === "object") {
      const items = fromStorage(old.items);
      const chatId = typeof old.chatId === "string" ? old.chatId : newId("chat");
      if (items.length && !this.index.chats.some(c => c.id === chatId)) {
        await this.save(chatId, items);
        if (!this.index.current) await this.setCurrent(chatId);
      }
      await this.area.remove([legacy]).catch(() => {});
    }
    if (this.index.current) {
      const c = await this.open(this.index.current);
      if (c) return c;
    }
    return { chatId: newId("chat"), items: [] };
  }

  /** Reads one stored conversation (undefined when it's gone). */
  async open(id: string): Promise<Chat | undefined> {
    const k = itemsKey(this.owner, id);
    const s = await this.area.get([k]).catch(() => ({} as Record<string, unknown>));
    const v = s[k] as { items?: unknown } | undefined;
    if (!v) return undefined;
    return { chatId: id, items: fromStorage(v.items) };
  }

  async setCurrent(id: string | undefined): Promise<void> {
    this.index = { v: 1, ...(id ? { current: id } : {}), chats: this.index.chats };
    await this.area.set({ [indexKey(this.owner)]: this.index }).catch(() => {});
  }

  /** Stores a conversation and makes it the open one. Before she says anything, only the pointer is kept. */
  async save(chatId: string, items: Item[]): Promise<void> {
    const rows = forStorage(items);
    // A fresh chat (maybe only a greeting) isn't stored: reopening starts it fresh and greets again.
    if (!worthKeeping(rows)) return this.index.current === chatId ? undefined : this.setCurrent(chatId);
    const body = { items: rows };
    const bytes = JSON.stringify(body).length;
    const prev = this.index.chats.find(c => c.id === chatId);
    const t = this.now();
    const { index, dropped } = upsert({ ...this.index, current: chatId }, { id: chatId, title: chatTitle(rows), created: prev?.created ?? t, updated: t, bytes });
    this.index = index;
    await this.area.set({ [itemsKey(this.owner, chatId)]: body, [indexKey(this.owner)]: index }).catch(() => {});
    if (dropped.length) await this.area.remove(dropped.map(id => itemsKey(this.owner, id))).catch(() => {});
  }

  async delete(id: string): Promise<void> {
    this.index = without(this.index, id);
    await this.area.set({ [indexKey(this.owner)]: this.index }).catch(() => {});
    await this.area.remove([itemsKey(this.owner, id)]).catch(() => {});
  }
}
