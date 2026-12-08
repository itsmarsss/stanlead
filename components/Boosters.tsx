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

// One flat card: a row of tabs (quickest first) and the open one's body. Each tab says what it
// is and what it gets you. Panels stay mounted while hidden, so pasting a screenshot works anytime.
export function Boosters({ targetName, org, showKnowAnyone, onKnowName, onMutuals, onConnections }: {
  targetName: string; org?: string; showKnowAnyone: boolean;
  onKnowName?: (name: string) => Promise<string | null>;
  onMutuals?: (image: string) => Promise<string>;
  onConnections?: (list: Connection[]) => Promise<string>;
}) {
  const first = firstName(targetName);
  const rows: { id: Row; title: string; gain: string; body: ReactNode }[] = [];
  if (showKnowAnyone && org && onKnowName) rows.push({ id: "name", title: `Name someone at ${org}`,
    gain: `Checked against public results, then tapped for you.`, body: <KnowAnyone org={org} onSubmit={onKnowName} /> });
  if (onMutuals) rows.push({ id: "shot", title: `Add ${first}'s mutuals`,
    gain: `Finds paths through people you both know.`, body: <MutualsPaste targetName={targetName} org={org} onSubmit={onMutuals} /> });
  if (onConnections) rows.push({ id: "csv", title: "Import your LinkedIn connections",
    gain: `Once, for every goal: finds who you know at each target's company.`, body: <ConnectionsUpload onUpload={onConnections} /> });
  const [pick, setPick] = useState<Row | null>(null);
  if (!rows.length) return null;
  const open = rows.find(r => r.id === pick) ?? rows[0];
  return (
    <section aria-label="Add people we missed" className="boosters">
      <div role="tablist" aria-label="Ways to add people" className="boosters-tabs">
        {rows.map(r => (
          <button key={r.id} type="button" role="tab" id={`booster-tab-${r.id}`} aria-selected={open.id === r.id} aria-controls={`booster-${r.id}`}
            onClick={() => setPick(r.id)} className={open.id === r.id ? "on" : ""}>
            <span className="boosters-title">{r.title}</span>
            <span className="boosters-gain">{r.gain}</span>
          </button>
        ))}
      </div>
      {rows.map(r => (
        <div key={r.id} role="tabpanel" id={`booster-${r.id}`} aria-labelledby={`booster-tab-${r.id}`} hidden={open.id !== r.id} className="boosters-body">{r.body}</div>
      ))}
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
export function MutualsPaste({ targetName, org, onSubmit }: { targetName: string; org?: string; onSubmit: (dataUrl: string) => Promise<string> }) {
  const [image, setImage] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [key, setKey] = useState("Ctrl+V");
  useEffect(() => { if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setKey("⌘V"); }, []);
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
      <p className="boosters-who">For <b>{targetName}</b>{org ? <>, your target at {org}</> : null}.</p>
      <Steps>
        <li><span>Open {firstName(targetName)}&rsquo;s LinkedIn profile.</span></li>
        <li><span>Screenshot the mutual connections line under their name, or the full list.</span></li>
        <li><span>Paste it with <kbd>{key}</kbd>, drop it below, or choose a file.</span></li>
      </Steps>
      {image ? (
        <>
          <img src={image} alt="Screenshot preview" className="mt-3 max-h-40 w-full rounded-ctl border border-line object-contain" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void send()} disabled={busy} className="btn btn-primary btn-sm">
              {busy ? "Reading names…" : "Read names"}
            </button>
            <button type="button" onClick={() => setImage(null)} disabled={busy} className="btn btn-ghost btn-sm">Remove</button>
          </div>
        </>
      ) : (
        <label className={`dropzone ${over ? "over" : ""}`}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={e => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files?.[0]); }}>
          <span className="dropzone-main">Paste or drop the screenshot here</span>
          <span className="dropzone-sub">or <u>choose a file</u> (PNG, JPEG, WebP or GIF, under 4 MB)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only"
            onChange={e => { void take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <p className="steps-note">We read the names once and don&rsquo;t keep the image.</p>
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
        <button type="submit" disabled={busy || name.trim().length < 3} className="btn btn-primary btn-sm shrink-0">
          {busy ? "Checking…" : "Check"}
        </button>
      </form>
      <p className="-mt-2 text-right">{limit.counter}</p>
      {last && <p role="status" className="sr-only">{last.text}</p>}
    </div>
  );
}
