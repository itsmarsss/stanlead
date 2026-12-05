"use client";
// Boosters on the Orbit screen's right rail: ways to add people the public research missed.
// Every one goes through a server check or is labelled as the user's own data; none of them
// creates a path without a tap.
import { useEffect, useState } from "react";
import { parseConnections } from "@/lib/client/connections";
import type { Connection } from "@/lib/types";
import { VoiceButton } from "./VoiceButton";

type Msg = { ok: boolean; text: string } | null;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// #31: LinkedIn's Connections.csv, read and parsed here. Only names, companies, positions,
// dates and profile URLs are sent; the file and its emails stay in the browser.
export function ConnectionsUpload({ onUpload }: { onUpload: (list: Connection[]) => Promise<string> }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const read = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const { connections } = parseConnections(await file.text());
      setMsg({ ok: true, text: await onUpload(connections) });
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="LinkedIn connections" className="rounded-card border border-line bg-surface p-3 shadow-card" data-connections>
      <p className="text-[15px] font-semibold">Add your LinkedIn connections</p>
      <p className="text-sm text-muted">
        LinkedIn → Settings → Data privacy → Get a copy of your data → Connections. Read on this device; emails are never sent.
      </p>
      <label className="mt-2 inline-flex cursor-pointer items-center rounded-card border border-line px-3 py-1.5 text-[15px] font-medium hover:border-ink/40">
        {busy ? "Reading…" : "Choose Connections.csv"}
        <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
          onChange={e => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-warn"}`}>{msg.text}</p>}
    </section>
  );
}

const IMAGE_MAX_BYTES = 4 * 1024 * 1024;

const readDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(r.error ?? new Error("Couldn't read the image"));
  r.readAsDataURL(file);
});

// #30: "Paste a screenshot of {D}'s mutual connections". Cmd/Ctrl+V anywhere on the page (outside
// a text field) or upload. The image is sent once, read by the server, and not kept (D29).
export function MutualsPaste({ targetName, onSubmit }: { targetName: string; onSubmit: (dataUrl: string) => Promise<string> }) {
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const take = async (file: File | null | undefined) => {
    if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return setMsg({ ok: false, text: "That isn't a PNG, JPEG, WebP or GIF image" });
    if (file.size > IMAGE_MAX_BYTES) return setMsg({ ok: false, text: "That image is over 4 MB" });
    setMsg(null);
    setImage(await readDataUrl(file));
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      const file = [...(e.clipboardData?.items ?? [])].find(i => i.kind === "file" && i.type.startsWith("image/"))?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void take(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const send = async () => {
    if (!image || busy) return;
    setBusy(true);
    try {
      setMsg({ ok: true, text: await onSubmit(image) });
      setImage(null);      // nothing to keep once the names are read
    } catch (e) {
      setMsg({ ok: false, text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={`Screenshot of ${targetName}'s mutual connections`} className="rounded-card border border-line bg-surface p-3 shadow-card" data-mutuals>
      <p className="text-[15px] font-semibold">Paste a screenshot of {targetName}&apos;s mutual connections</p>
      <p className="text-sm text-muted">Their &ldquo;Followed by…&rdquo; line or mutuals list. Press Ctrl/⌘+V, or upload. It isn&apos;t stored.</p>
      {image && (
        <img src={image} alt="Screenshot preview" className="mt-2 max-h-40 w-full rounded-card border border-line object-contain" />
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center rounded-card border border-line px-3 py-1.5 text-[15px] font-medium hover:border-ink/40">
          Upload
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only"
            onChange={e => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {image && (
          <>
            <button type="button" onClick={() => void send()} disabled={busy}
              className="rounded-card bg-ink px-3 py-1.5 text-[15px] font-semibold text-white disabled:opacity-50">
              {busy ? "Reading names…" : "Read names"}
            </button>
            <button type="button" onClick={() => setImage(null)} disabled={busy} className="text-sm text-muted underline">Remove</button>
          </>
        )}
      </div>
      {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-warn"}`}>{msg.text}</p>}
    </section>
  );
}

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
