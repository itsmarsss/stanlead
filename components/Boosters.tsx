"use client";
// Boosters on the Orbit screen's right rail: ways to add people the public research missed,
// grouped in one card with a row per booster. Every one goes through a server check or is
// labelled as the user's own data; none of them creates a path without a tap.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { parseConnections } from "@/lib/client/connections";
import type { Connection } from "@/lib/types";
import { firstName } from "@/lib/client/labels";
import { VoiceButton } from "./VoiceButton";
import { useCharLimit } from "./CharLimit";
import { LIMITS } from "@/lib/client/limit";
import { Transcript } from "./Dialogue";

type Msg = { ok: boolean; text: string } | null;
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function Status({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p role="status" className={`mt-3 rounded-ctl px-3 py-2 text-[14px] font-medium ${msg.ok ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"}`}>{msg.text}</p>;
}

type Row = "name" | "shot" | "csv";

// The grouped card. Panels stay mounted while closed, so pasting a screenshot works anytime.
export function Boosters({ targetName, org, showKnowAnyone, onKnowName, onMutuals, onConnections }: {
  targetName: string; org?: string; showKnowAnyone: boolean;
  onKnowName?: (name: string) => Promise<string | null>;
  onMutuals?: (image: string) => Promise<string>;
  onConnections?: (list: Connection[]) => Promise<string>;
}) {
  const [open, setOpen] = useState<Row | null>(showKnowAnyone ? "name" : null);
  // "Know anyone at {org}?" opens itself when research ends with no one tapped near the target.
  useEffect(() => { if (showKnowAnyone) setOpen(o => o ?? "name"); }, [showKnowAnyone]);
  const rows: { id: Row; title: string; body: ReactNode }[] = [];
  if (showKnowAnyone && org && onKnowName) rows.push({ id: "name", title: `Know anyone at ${org}?`, body: <KnowAnyone org={org} onSubmit={onKnowName} /> });
  if (onMutuals) rows.push({ id: "shot", title: `Screenshot of ${firstName(targetName)}'s mutuals`, body: <MutualsPaste targetName={targetName} onSubmit={onMutuals} /> });
  if (onConnections) rows.push({ id: "csv", title: "Your LinkedIn connections", body: <ConnectionsUpload onUpload={onConnections} /> });
  if (!rows.length) return null;
  return (
    <section aria-label="Add people we missed" className="card h-full overflow-hidden">
      <h2 className="border-b border-line px-5 py-4 text-[18px] font-semibold">Know someone we missed?</h2>
      <ul className="divide-y divide-line">
        {rows.map(r => (
          <li key={r.id}>
            <button type="button" aria-expanded={open === r.id} aria-controls={`booster-${r.id}`} onClick={() => setOpen(o => o === r.id ? null : r.id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-5 py-3 text-left text-[15px] font-medium transition hover:bg-soft">
              {r.title}
              <svg viewBox="0 0 24 24" aria-hidden className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open === r.id ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
            </button>
            <div id={`booster-${r.id}`} hidden={open !== r.id} className="px-5 pb-5">{r.body}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Numbered how-to steps for a booster: each one short, in order, with its action inline.
function Steps({ children }: { children: ReactNode }) {
  return <ol className="steps">{children}</ol>;
}

// LinkedIn's own "Get a copy of your data" page. Opened by the user in a new tab; the app
// itself never requests linkedin.com.
const LINKEDIN_EXPORT = "https://www.linkedin.com/mypreferences/d/download-my-data";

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
    <div data-connections>
      <Steps>
        <li>
          <span>Open LinkedIn&rsquo;s data export page.</span>
          <a href={LINKEDIN_EXPORT} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">
            Open LinkedIn
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h7v7M13 3L5 11" /></svg>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </li>
        <li><span>Tick <b>Connections</b> only, then <b>Request archive</b>. LinkedIn emails you when it&rsquo;s ready.</span></li>
        <li>
          <span>Download it and choose <b>Connections.csv</b> here.</span>
          <label className="btn btn-outline btn-sm cursor-pointer">
            {busy ? "Reading…" : "Choose file"}
            <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy}
              onChange={e => { void read(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </li>
      </Steps>
      <p className="steps-note">Read on this device. Emails are never sent.</p>
      <Status msg={msg} />
    </div>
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
    if (!file || !/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return setMsg({ ok: false, text: "Use a PNG, JPEG, WebP or GIF." });
    if (file.size > IMAGE_MAX_BYTES) return setMsg({ ok: false, text: "Use an image under 4 MB." });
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
    <div data-mutuals>
      <Steps>
        <li><span>Open {firstName(targetName)}&rsquo;s LinkedIn profile.</span></li>
        <li><span>Screenshot the mutual connections line under their name, or the full list.</span></li>
        <li><span>Paste it here with Ctrl/⌘+V, or upload it.</span></li>
      </Steps>
      <p className="steps-note">We read the names once and don&rsquo;t keep the image.</p>
      {image && (
        <img src={image} alt="Screenshot preview" className="mt-2 max-h-40 w-full rounded-ctl border border-line object-contain" />
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="btn btn-outline btn-sm cursor-pointer">
          {image ? "Change" : "Upload image"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only"
            onChange={e => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {image && (
          <>
            <button type="button" onClick={() => void send()} disabled={busy} className="btn btn-ink btn-sm">
              {busy ? "Reading names…" : "Read names"}
            </button>
            <button type="button" onClick={() => setImage(null)} disabled={busy} className="btn btn-ghost btn-sm">Remove</button>
          </>
        )}
      </div>
      <Status msg={msg} />
    </div>
  );
}

// #29: "Know anyone at {org}? Type or say a name." The server only adds the person when a
// search result shows they work there. onSubmit resolves to an error message, or null. Asked as
// one plain line that changes with the result; each name tried stays as a reply (click one to
// put it back in the field and try again).
export function KnowAnyone({ org, onSubmit }: { org: string; onSubmit: (name: string) => Promise<string | null> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState<{ name: string; ok: boolean; text: string }[]>([]);
  const limit = useCharLimit(LIMITS.knowName, name, setName);
  const field = useRef<HTMLInputElement>(null);

  const submit = async (value = name) => {
    const n = value.trim();
    if (n.length < 3 || busy) return;
    setBusy(true);
    const err = await onSubmit(n).catch((e: unknown) => (e instanceof Error ? e.message : String(e)));
    setBusy(false);
    setTries(t => [...t, err ? { name: n, ok: false, text: err } : { name: n, ok: true, text: `Added ${n} at ${org} and tapped them.` }]);
    if (!err) setName("");
  };

  const last = tries.at(-1);
  const line = busy ? `Checking **${name.trim()}** at ${org}…`
    : !last ? `Know anyone at **${org}?** Say or type a name. I check public results first.`
    : last.ok ? `Got it! I added **${last.name}** and tapped them. Anyone else at ${org}?`
    : `Hmm, I couldn't add **${last.name}.** ${last.text}`;

  return (
    <div data-know-name className="flex flex-col gap-3">
      {tries.length > 0 && (
        <Transcript label="Names you tried" items={tries.map((t, i) => ({
          key: `${i}`, question: t.ok ? "Added" : "Not found", answer: t.name,
          onJump: () => { setName(t.name); field.current?.focus(); },
        }))} />
      )}
      <p id="know-name-line" className="text-[15px]">{line.replace(/\*\*/g, "")}</p>
      <form className="composer flex items-center gap-2 p-2" onSubmit={e => { e.preventDefault(); void submit(); }}>
        <VoiceButton size="sm" label="Hold to say a name" onInterim={setName} onFinal={t => { if (t) { setName(t); void submit(t); } }} />
        <label htmlFor="know-name" className="sr-only">A name at {org}</label>
        <input ref={field} id="know-name" value={name} onChange={e => setName(e.target.value)} placeholder="First and last name" {...limit.inputProps}
          aria-describedby="know-name-line" className="min-w-0 flex-1 bg-transparent py-2 text-[16px] font-semibold outline-none focus-visible:outline-none placeholder:text-muted" />
        <button type="submit" disabled={busy || name.trim().length < 3} className="btn btn-ink btn-sm shrink-0">
          {busy ? "Checking…" : "Check"}
        </button>
      </form>
      <p className="-mt-2 text-right">{limit.counter}</p>
      {last && <p role="status" className="sr-only">{last.text}</p>}
    </div>
  );
}
