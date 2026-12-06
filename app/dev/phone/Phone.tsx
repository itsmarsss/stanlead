"use client";
// An iMessage-style thread. Talks only to /api/sms/sim (send) and /api/sms/sim/stream (thread).
import { useEffect, useRef, useState } from "react";

type Msg = { dir: "in" | "out"; text: string; at: number };

const linkify = (text: string) =>
  text.split(/(https?:\/\/\S+)/g).map((part, i) =>
    /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer" className="underline break-all">{part}</a> : part);

export function Phone() {
  const [from, setFrom] = useState("+15550001");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMsgs([]);
    const h = from.trim();
    if (!h) return;
    const es = new EventSource(`/api/sms/sim/stream?from=${encodeURIComponent(h)}`);
    es.onmessage = e => setMsgs(m => [...m, JSON.parse(e.data) as Msg]);
    return () => es.close();
  }, [from]);

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  // StanLead is working when the sender spoke last, or its last text trails off ("Looking…").
  const last = msgs.at(-1);
  const typing = !!last && (last.dir === "in" || /…$/.test(last.text));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !from.trim()) return;
    setDraft("");
    await fetch("/api/sms/sim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from: from.trim(), text }) });
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-soft p-4">
      <div className="card-raised flex h-[760px] max-h-[92vh] w-full max-w-[390px] flex-col overflow-hidden rounded-[40px]">
        <header className="border-b border-line px-4 pb-3 pt-5 text-center">
          <div className="text-sm font-semibold">StanLead</div>
          <label className="mt-1 flex items-center justify-center gap-2 text-xs text-muted">
            from
            <input value={from} onChange={e => setFrom(e.target.value)} className="field w-32 rounded-md border border-line px-2 py-0.5 text-center text-xs" aria-label="From handle" />
          </label>
        </header>
        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {msgs.map((m, i) => (
            <div key={i} className={`rise flex ${m.dir === "in" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[78%] whitespace-pre-wrap rounded-[18px] px-3 py-2 text-[15px] leading-snug ${m.dir === "in" ? "bg-[#0A84FF] text-white" : "bg-[#E9E9EB] text-ink"}`}>
                {linkify(m.text)}
              </div>
            </div>
          ))}
          {typing && (
            <div className="flex justify-start" aria-label="StanLead is typing">
              <div className="flex gap-1 rounded-[18px] bg-[#E9E9EB] px-3 py-3">
                {[0, 200, 400].map(d => <span key={d} className="shimmer h-2 w-2 rounded-full bg-muted" style={{ animationDelay: `${d}ms` }} />)}
              </div>
            </div>
          )}
          <div ref={end} />
        </div>
        <form onSubmit={send} className="flex items-center gap-2 border-t border-line px-3 py-3">
          <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="iMessage" className="field flex-1 rounded-full border border-line px-4 py-2 text-[15px]" aria-label="Message" />
          <button type="submit" disabled={!draft.trim()} className="h-9 w-9 rounded-full bg-[#0A84FF] font-bold text-white disabled:opacity-40" aria-label="Send">↑</button>
        </form>
      </div>
    </main>
  );
}
