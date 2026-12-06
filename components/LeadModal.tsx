"use client";
// The Lead, stage by stage: who gets what along the intro. Review and edit, then create it; once
// created, the link to send and how far it has got (the ladder). On a direct path there is one
// stage before the card: you send the link to D yourself.
import { useEffect, useRef, useState } from "react";
import type { CardRef, MessageField } from "@/app/state";
import type { Messages } from "@/lib/types";
import { CopyButton, FlaggedTextarea } from "./MessagePanel";
import { Ladder } from "./Ladder";
import { PointList, type Point } from "./PathFlow";

const absolute = (url: string) => {
  try { return new URL(url, window.location.origin).toString(); } catch { return url; }
};

type Props = {
  bName?: string; dName: string; first: string;
  messages?: Messages & { flagged?: string[] }; withD: Point[];
  card?: CardRef; cardError?: string; busy: boolean; error: string | null;
  onCreate(): Promise<void>; onEdit(field: MessageField, value: string): void; onClose(): void;
};

export function LeadModal(p: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  // Edits made here (or on the page) go onto an existing Lead when you send, copy or leave;
  // the server keeps them until someone vouches on it.
  const [dirty, setDirty] = useState(false);
  const sync = () => { if (p.card && dirty) { setDirty(false); void p.onCreate(); } };
  const leave = () => { sync(); p.onClose(); };
  const close = useRef(leave);
  close.current = leave;
  const edit = (f: MessageField, v: string) => { setDirty(true); p.onEdit(f, v); };

  useEffect(() => {
    dialog.current?.querySelector<HTMLElement>(".modal-x")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close.current(); } };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, []);

  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !dialog.current) return;
    const els = [...dialog.current.querySelectorAll<HTMLElement>("button, a[href], textarea, input")].filter(el => !el.hasAttribute("disabled"));
    if (!els.length) return;
    const [a, z] = [els[0], els[els.length - 1]];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };

  const m = p.messages;
  const flagged = m?.flagged ?? [];
  const bridge = p.card ? absolute(p.card.bridgeUrl) : "";
  const share = async () => {
    sync();
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (nav.share) { try { await nav.share({ title: "Lead", url: bridge }); return; } catch {} }
    window.open(bridge, "_blank", "noopener");
  };

  const stages: { who: string; title: string; body: React.ReactNode }[] = [
    { who: "You", title: `You send ${p.first} your Lead`,
      body: <p className="text-[15px] text-muted">With your message. {p.bName ? `${p.bName} records a quick vouch on it.` : ""}</p> },
  ];
  if (p.bName) stages.push({
    who: p.bName, title: `${p.bName} forwards it to ${p.dName}`,
    body: m?.forwardable !== undefined
      ? <Editable label={`What ${p.bName} forwards`} value={m.forwardable ?? ""} flagged={flagged} onChange={v => edit("forwardable", v)} />
      : <p className="text-[15px] text-muted">As is, or in their own words.</p>,
  });
  stages.push({
    who: p.dName, title: `${p.dName} opens your card`,
    body: <>
      {m ? <Editable label="Your note on the card" value={m.toD ?? ""} flagged={flagged} onChange={v => edit("toD", v)} />
        : <p className="text-[15px] text-muted">Your note, and who vouched for you.</p>}
      <PointList title="If you get the call" points={p.withD} />
    </>,
  });

  return (
    <div className="modal-scrim" onMouseDown={e => { if (e.target === e.currentTarget) leave(); }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="lead-title" onKeyDown={trap} className="modal lead-modal">
        <header className="modal-head">
          <div className="min-w-0 flex-1">
            <h2 id="lead-title" className="text-[18px] font-semibold leading-tight">Your Lead</h2>
            <p className="truncate text-[14px] text-muted">{p.bName ? `You to ${p.bName} to ${p.dName}` : `You to ${p.dName}`}</p>
          </div>
          <button type="button" onClick={leave} aria-label="Close" aria-keyshortcuts="Escape" className="modal-x">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </header>

        <div className="modal-body">
          {p.card && (p.card.card
            ? <Ladder rung={p.card.card.rung} vouch={p.card.card.vouch} />
            : p.cardError && <p className="text-sm text-muted">Live status unavailable ({p.cardError})</p>)}
          <ol className="lead-stages">
            {stages.map((st, n) => (
              <li key={n} className="lead-stage">
                <span className="lead-n" aria-hidden>{n + 1}</span>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <div>
                    <p className="lead-who">{st.who}</p>
                    <h3 className="text-[16px] font-semibold">{st.title}</h3>
                  </div>
                  {st.body}
                </div>
              </li>
            ))}
          </ol>
        </div>

        <footer className="modal-foot lead-foot">
          {p.card ? <>
            <input readOnly value={bridge} aria-label={`Link for ${p.first}`} onFocus={e => e.currentTarget.select()}
              className="field min-w-0 flex-1 bg-soft py-2 font-mono text-[13px]" />
            <span onClickCapture={sync} className="contents"><CopyButton text={bridge} label="Copy link" /></span>
            <button type="button" onClick={share} className="btn btn-primary btn-sm">Send to {p.first}</button>
          </> : <>
            <p className="min-w-0 flex-1 text-[14px] text-muted">
              {p.error ? <span className="font-medium text-warn">Couldn&apos;t create it: {p.error}</span> : "Check each stage, then create the link."}
            </p>
            <button type="button" onClick={() => void p.onCreate()} disabled={p.busy} className="btn btn-primary">
              {p.busy ? "Creating…" : p.error ? "Try again" : "Create Lead"}
            </button>
          </>}
        </footer>
      </div>
    </div>
  );
}

function Editable({ label, value, flagged, onChange }: { label: string; value: string; flagged: string[]; onChange(v: string): void }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted">{label}</span>
        <CopyButton text={value} />
      </div>
      <FlaggedTextarea value={value} flagged={flagged} label={label} onChange={onChange} />
    </div>
  );
}
