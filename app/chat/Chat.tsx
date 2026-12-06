"use client";
// /chat: StanLead's chat (D55) in the web app. The same conversation as the extension's side
// panel, under her phone sign-in (signed out: /login): she asks; one collapsible "Working…" row,
// Stop, result cards with their buttons, New chat; history in localStorage per signed-in owner.
// Server tools run fully from here. Browser tools (browse, the LinkedIn reads) need the extension: the page answers them with
// an error the model turns into "That needs the StanLead extension…" and shows an install hint.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { TopBar } from "@/components/Brand";
import { MiniBackdrop } from "@/components/MiniBackdrop";
import { SignedIn } from "@/components/SignedIn";
import { fetchMe, guardSignIn, loginHref, signOut } from "@/lib/client/auth";
import {
  applyEvent, chatKey, extensionPresent, finish, forStorage, greeting, historyForServer, MESSAGE_MAX,
  newId, noExtensionResult, personAct, readChat, sseFeed, SUGGESTIONS, DONE_LABEL, withInstallHint,
  type CardItem, type ChatEvent, type ClientTool, type Hello, type Item, type MessagesCard, type PathCard, type PersonAction, type PersonCard,
} from "@/lib/client/chat";
import { Mark, Row, type Handlers } from "./cards";
import "./chat.css";

const store = {
  get: (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* private mode: the chat still works */ } },
  del: (k: string) => { try { window.localStorage.removeItem(k); } catch { /* ignore */ } },
};

async function errorText(res: Response): Promise<string> {
  if (res.status === 429) return "StanLead is busy. Wait a minute and try again.";
  try { const j = await res.json(); return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`; } catch { return `HTTP ${res.status}`; }
}
const post = (url: string, body: unknown, signal?: AbortSignal) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
async function postJson<T>(url: string, body: unknown, onSignIn: () => void): Promise<T> {
  const res = await guardSignIn(await post(url, body), onSignIn);
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<T>;
}

export function Chat() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  // Her session's owner key, only to keep her conversation in this browser: the server reads the
  // cookie, so no request carries it.
  const [owner, setOwner] = useState<string | null>(null);
  const [masked, setMasked] = useState("");
  const [items, setItemsState] = useState<Item[]>([]);
  const [hello, setHello] = useState<Hello | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState("");
  const itemsRef = useRef<Item[]>([]);
  const chatId = useRef(newId("chat"));
  const ctl = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  // The one writer of the conversation: state, the ref the async code reads, and storage.
  const setItems = useCallback((next: Item[] | ((prev: Item[]) => Item[]), scroll = true) => {
    const v = typeof next === "function" ? next(itemsRef.current) : next;
    itemsRef.current = v;
    setItemsState(v);
    if (scroll) requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end", behavior: "smooth" }));
  }, []);
  const patch = (id: string, f: (it: CardItem) => Item) => setItems(xs => xs.map(x => (x.id === id && x.kind === "card" ? f(x) : x)), false);
  const hold = (id: string, on: boolean) => setPending(s => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  // Signed out (on load, or a sign_in 401 mid-chat): to /login, and back here after.
  const toLogin = useCallback(() => { ctl.current?.abort(); router.replace(loginHref("/chat")); }, [router]);

  // Load: who is signed in, then her conversation.
  useEffect(() => {
    let live = true;
    void fetchMe().then(me => {
      if (!live) return;
      if (!me) { toLogin(); return; }
      setOwner(me.owner); setMasked(me.masked);
      const c = readChat(store.get(chatKey(me.owner))); chatId.current = c.chatId; setItems(c.items, false);
      setReady(true);
    });
    return () => { live = false; };
  }, [setItems, toLogin]);

  // Save (debounced) whenever the conversation changes.
  useEffect(() => {
    if (!owner) return;
    const t = setTimeout(() => store.set(chatKey(owner), JSON.stringify({ chatId: chatId.current, items: forStorage(items) })), 150);
    return () => clearTimeout(t);
  }, [items, owner]);

  // The greeting, on load: always the heading of an empty chat; with news, also a row and its cards.
  const greet = useCallback(async () => {
    const hour = new Date().getHours();
    try {
      const res = await guardSignIn(await fetch(`/api/chat/hello?hour=${hour}`), toLogin);
      if (!res.ok) return;
      const j = await res.json();
      const h: Hello = { text: String(j.text ?? ""), cards: Array.isArray(j.cards) ? j.cards : [], suggestions: Array.isArray(j.suggestions) ? j.suggestions : [] };
      setHello(h);
      const today = new Date().toDateString();
      if (!h.cards.length || itemsRef.current.some(i => i.kind === "assistant" && i.hello === today)) return;
      setItems(xs => [...xs, { id: newId("a"), kind: "assistant", text: h.text || `${greeting(hour)}.`, hello: today, ...(h.suggestions.length ? { suggestions: h.suggestions.slice(0, 3) } : {}) },
        ...h.cards.map(card => ({ id: newId("c"), kind: "card" as const, card }))]);
    } catch { /* the greeting is a nicety */ }
  }, [setItems, toLogin]);
  useEffect(() => { if (owner) void greet(); }, [owner, greet]);

  // ---- A turn ----

  async function clientTool(callId: string, tool: ClientTool, signal: AbortSignal) {
    // The web page can't browse. The extension marks <html> when it's here; handing it the job
    // needs a route it polls (not on main yet), so for now both cases answer in words.
    const r = noExtensionResult(tool, extensionPresent(document.documentElement));
    setItems(xs => withInstallHint(xs, tool));
    if (signal.aborted) return;
    await post("/api/chat/tool-result", { callId, ...r }).then(res => guardSignIn(res, toLogin)).catch(() => {});
  }

  async function submit(text: string) {
    const msg = text.trim().slice(0, MESSAGE_MAX);
    if (!msg || ctl.current || !owner) return;
    setDraft("");
    const history = historyForServer(itemsRef.current);
    const work = newId("w");
    setItems(xs => [...xs, { id: newId("u"), kind: "user", text: msg }]);
    const c = new AbortController();
    ctl.current = c; setBusy(true);
    const tools: Promise<void>[] = [];
    const onEvent = (e: ChatEvent) => {
      if (e.type === "client_tool") { tools.push(clientTool(e.callId, e.tool, c.signal)); return; }
      setItems(xs => applyEvent(xs, e, work), e.type !== "progress");
    };
    try {
      // LinkedIn on: its tools then reach this page and come back with the install hint, rather
      // than the model pointing at a menu the web app doesn't have.
      const res = await post("/api/chat", { chatId: chatId.current, message: msg, history, linkedin: true }, c.signal)
        .catch(err => { throw c.signal.aborted ? err : new Error("Can't reach StanLead. Check your connection and try again."); });
      await guardSignIn(res, toLogin);
      if (!res.ok || !res.body) throw new Error(await errorText(res));
      const feed = sseFeed(onEvent);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) { const { done, value } = await reader.read(); if (done) break; feed(value); }
      feed("\n\n");
      setItems(xs => finish(xs, work, "done"));
    } catch (err) {
      if (c.signal.aborted) setItems(xs => finish(xs, work, "stopped"));
      else setItems(xs => [...finish(xs, work, "error"), { id: newId("e"), kind: "error", text: (err as Error).message || "Something went wrong." }]);
    } finally {
      await Promise.allSettled(tools);
      ctl.current = null; setBusy(false);
      input.current?.focus();
    }
  }

  // ---- Card buttons ----

  async function personAction(item: CardItem, c: PersonCard, a: PersonAction) {
    const body = personAct(c, a);
    if ("error" in body) { patch(item.id, x => ({ ...x, error: `Couldn't do that: ${body.error}` })); return; }
    hold(item.id, true);
    try {
      const r = await postJson<{ text?: string }>("/api/chat/act", body, toLogin);
      patch(item.id, x => ({ ...x, done: r.text || DONE_LABEL[a], error: undefined }));
    } catch (err) { patch(item.id, x => ({ ...x, error: `Couldn't do that: ${(err as Error).message}` })); }
    finally { hold(item.id, false); }
  }

  async function writeFor(item: CardItem, c: PathCard) {
    hold(item.id, true);
    try {
      const r = await postJson<{ card?: MessagesCard }>("/api/chat/act", { act: "messages", runId: c.runId, pathId: c.pathId }, toLogin);
      if (!r.card || r.card.kind !== "messages") throw new Error("StanLead didn't send the messages");
      const card = r.card;
      setItems(xs => {
        const at = xs.findIndex(x => x.id === item.id);
        const next = xs.map(x => (x.id === item.id ? { ...x, done: "written", error: undefined } as Item : x));
        next.splice(at + 1, 0, { id: newId("c"), kind: "card", card });
        return next;
      });
    } catch (err) { patch(item.id, x => ({ ...x, error: `Couldn't write the messages: ${(err as Error).message}` })); }
    finally { hold(item.id, false); }
  }

  async function pathCard(item: CardItem, c: MessagesCard) {
    hold(item.id, true);
    try {
      const r = await postJson<{ bridgeUrl: string }>("/api/cards", { runId: c.runId, pathId: c.pathId }, toLogin);
      patch(item.id, x => ({ ...x, cardUrl: r.bridgeUrl, error: undefined }));
    } catch (err) { patch(item.id, x => ({ ...x, error: `Couldn't create the Lead: ${(err as Error).message}` })); }
    finally { hold(item.id, false); }
  }

  async function copy(item: CardItem, i: number, text: string) {
    try { await navigator.clipboard.writeText(text); patch(item.id, x => ({ ...x, copied: i })); }
    catch { patch(item.id, x => ({ ...x, error: "Couldn't copy. Select the text instead." })); }
  }

  const handlers: Handlers = {
    onPerson: (i, c, a) => void personAction(i, c, a), onWrite: (i, c) => void writeFor(i, c),
    onPathCard: (i, c) => void pathCard(i, c), onCopy: (i, n, t) => void copy(i, n, t),
    onSuggest: t => void submit(t), busy, pending,
  };

  function newChat() {
    ctl.current?.abort();
    chatId.current = newId("chat");
    setItems([], false);
    if (owner) void greet();
    input.current?.focus();
  }

  async function out() {
    ctl.current?.abort();
    await signOut();
    router.replace(loginHref("/chat"));
  }

  // ---- Screens ----

  const bar = (
    <TopBar onHome={() => router.push("/")}>
      {owner && <button type="button" onClick={newChat} aria-label="New chat" title="New chat" className="btn btn-outline btn-sm">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
        <span className="hidden sm:inline">New chat</span>
      </button>}
      {masked && <SignedIn masked={masked} onSignOut={() => void out()} />}
    </TopBar>
  );

  if (!ready) return <div className="run min-h-dvh"><MiniBackdrop />{bar}</div>;

  const starters = (hello?.suggestions.length ? [...new Set([...hello.suggestions, ...SUGGESTIONS])] : SUGGESTIONS).slice(0, 5);
  const heading = hello?.text || `${greeting(new Date().getHours())}. What can I find for you?`;

  return (
    <div className="run sc-page">
      <MiniBackdrop />
      <h1 className="sr-only">Chat with StanLead</h1>
      {bar}
      <main className="sc-main">
        {items.length === 0 ? (
          <section className="sc-empty" aria-label="Start">
            <Mark />
            <p className="sc-empty-title">{heading}</p>
            <p className="sc-empty-sub">Ask for the people who can say yes, and StanLead finds them, the warm path to them and the messages to send.</p>
            <div className="sc-starters">
              {starters.map(s => <button key={s} type="button" className="sc-starter" onClick={() => void submit(s)}>{s}</button>)}
            </div>
          </section>
        ) : (
          <div className="sc-thread" aria-live="polite">
            {items.map(it => <Row key={it.id} item={it} h={handlers} />)}
          </div>
        )}
        <div ref={end} />
      </main>
      <div className="sc-dock">
        <form className="sc-composer" onSubmit={e => { e.preventDefault(); if (busy) ctl.current?.abort(); else void submit(draft); }}>
          <textarea ref={input} rows={1} value={draft} maxLength={MESSAGE_MAX} aria-label="Message StanLead" placeholder="Ask StanLead…"
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) void submit(draft); } }} />
          <button type="submit" className={`sc-send${busy ? " stop" : ""}`} disabled={!busy && !draft.trim()} aria-label={busy ? "Stop" : "Send"} title={busy ? "Stop" : "Send (Enter)"}>
            {busy
              ? <svg viewBox="0 0 24 24" aria-hidden><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
              : <svg viewBox="0 0 24 24" aria-hidden><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </button>
        </form>
      </div>
    </div>
  );
}
