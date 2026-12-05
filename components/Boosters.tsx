"use client";
// Boosters on the Orbit screen's right rail: ways to add people the public research missed.
// Every one goes through a server check or is labelled as the user's own data; none of them
// creates a path without a tap.
import { useState } from "react";
import { VoiceButton } from "./VoiceButton";

// #29: "Know anyone at {org}? Type or say a name." The server only adds the person when a
// search result shows they work there. onSubmit resolves to an error message, or null.
export function KnowAnyone({ org, onSubmit }: { org: string; onSubmit: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async (value = name) => {
    const n = value.trim();
    if (n.length < 3 || busy) return;
    setBusy(true);
    setMsg(null);
    const err = await onSubmit(n).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: `Added ${n} at ${org} and tapped them.` });
    if (!err) setName("");
  };

  return (
    <section aria-label={`Know anyone at ${org}`} className="rounded-card border border-line bg-surface p-3 shadow-card" data-know-name>
      <label htmlFor="know-name" className="text-[15px] font-semibold">Know anyone at {org}?</label>
      <p className="text-sm text-muted">Type or say a name. We check it against public results first.</p>
      <form className="mt-2 flex items-center gap-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <VoiceButton size="sm" label="Hold to say a name" onInterim={setName} onFinal={t => { if (t) { setName(t); void submit(t); } }} />
        <input id="know-name" value={name} onChange={e => setName(e.target.value)} placeholder="First and last name" maxLength={80}
          className="min-w-0 flex-1 rounded-card border border-line px-3 py-2 text-[15px] outline-none focus:border-accent" />
        <button type="submit" disabled={busy || name.trim().length < 3}
          className="shrink-0 rounded-card bg-ink px-3 py-2 text-[15px] font-semibold text-white disabled:opacity-50">
          {busy ? "Checking…" : "Check"}
        </button>
      </form>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-warn"}`}>{msg.text}</p>}
    </section>
  );
}
