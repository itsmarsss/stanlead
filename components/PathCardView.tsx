"use client";
// The Path Card pages (06 § Path Card pages), mobile-first at 390 px. With a valid `?k=` the
// bridge (B) sees the ask, the path with receipts, the four vouch levels and the recorder;
// without it the target (D) sees the ladder, the path, B's voice, the opener, the talking
// points and Book a call. The target view polls every 3 s so the ladder stays current.
import { useEffect, useMemo, useRef, useState } from "react";
import { makeApi } from "@/lib/client/api";
import { domainOf, edgesBetween, firstName } from "@/lib/client/labels";
import type { Path, Person, PublicCard, VouchLevel } from "@/lib/types";
import { AudioPlayer } from "./AudioPlayer";
import { Ladder } from "./Ladder";
import { CopyButton, copyText } from "./MessagePanel";
import { SourceChip } from "./SourceChip";
import { VouchRecorder } from "./VouchRecorder";

const api = makeApi({ mock: false });
const POLL_MS = 3000;

const LEVELS: { id: VouchLevel; label: string; sub: string; voice: boolean }[] = [
  { id: "intro", label: "Intro", sub: "I'll introduce them", voice: true },
  { id: "mention", label: "Mention me", sub: "They can use my name", voice: true },
  { id: "advice", label: "Advice only", sub: "I'll share tips, no intro", voice: false },
  { id: "not_now", label: "Not now", sub: "I'd rather not", voice: false },
];

const shortDate = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The cast of a card: A, the bridge (absent on a 2-node path) and D.
function cast(card: PublicCard) {
  const n = card.path.nodes;
  const person = (id: string): Person => card.people[id] ?? { id, name: id, aliases: [], handles: [], urls: [] };
  return { a: person(n[0]), b: n.length > 2 ? person(n[1]) : undefined, d: person(n.at(-1)!) };
}

export function PathCardView({ initial, token }: { initial: PublicCard; token?: string }) {
  const [card, setCard] = useState(initial);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-[480px] flex-col gap-5 px-4 pb-32 pt-5">
      <header className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <span aria-hidden className="flex h-6 w-6 items-center justify-center rounded-md bg-ink text-[13px] font-bold text-white">B</span>
          Bridge <span className="font-normal text-muted">· Path Card</span>
        </span>
      </header>
      {card.bridge && token
        ? <BridgeView card={card} token={token} onCard={setCard} />
        : <TargetView card={card} onCard={setCard} />}
    </main>
  );
}

// ---- Shared pieces ----

function Avatar({ person, accent }: { person: Person; accent?: boolean }) {
  const initials = person.name.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${accent ? "bg-accent text-white" : "bg-[#ECECE8] text-ink/80"}`}>
      {initials}
    </span>
  );
}

// The path as a vertical chain, each hop with its receipts. `me` is the reader's person id, so
// their own name reads "you".
function Chain({ card, me }: { card: PublicCard; me?: string }) {
  const p: Path = card.path;
  const byId = useMemo(() => Object.fromEntries(p.edges.map(e => [e.id, e])), [p.edges]);
  const name = (id: string) => id === me ? "You" : card.people[id]?.name ?? id;
  const short = (id: string) => id === me ? "you" : firstName(card.people[id]?.name);
  return (
    <ol className="flex flex-col">
      {p.nodes.map((id, i) => {
        const person = card.people[id];
        const next = p.nodes[i + 1];
        const edges = next ? edgesBetween(byId, id, next) : [];
        const org = next && !edges.length && p.kind === "company" && i === p.nodes.length - 2 ? p.orgEvidence : undefined;
        const isLast = i === p.nodes.length - 1;
        return (
          <li key={id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <Avatar person={person ?? { id, name: id, aliases: [], handles: [], urls: [] }} accent={isLast} />
              {!isLast && <span aria-hidden className="my-1 w-0.5 flex-1 rounded bg-accent/40" />}
            </div>
            <div className={`min-w-0 flex-1 ${isLast ? "" : "pb-4"}`}>
              <p className="text-[18px] font-semibold leading-tight">{name(id)}</p>
              {person && (person.headline || person.org) && id !== me && (
                <p className="text-[14px] text-muted">{[person.headline, person.org].filter(Boolean).join(" · ")}</p>
              )}
              {next && (
                <div className="mt-2 flex flex-col gap-1.5">
                  <p className="text-[14px] text-muted">
                    {edges.length || org ? `${short(id) === "you" ? "You" : short(id)} and ${short(next)}:` : `${short(id) === "you" ? "You" : short(id)} and ${short(next)} know each other`}
                  </p>
                  {(edges.length > 0 || org) && (
                    <div className="flex flex-wrap gap-1.5">
                      {edges.map(e => <SourceChip key={e.id} edge={e} size="sm" />)}
                      {org && <SourceChip orgEvidence={org} org={card.people[next]?.org} size="sm" />}
                    </div>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{title}</h2>
      {children}
    </section>
  );
}

const Panel = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`rounded-2xl border border-line bg-surface p-4 shadow-card ${className}`}>{children}</div>
);

function Quote({ text }: { text: string }) {
  return <p className="whitespace-pre-line rounded-2xl rounded-tl-md bg-accent-soft px-4 py-3 text-[16px] leading-relaxed text-ink">{text}</p>;
}

async function share(url: string, title: string) {
  const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
  if (nav.share) { try { await nav.share({ title, url }); return; } catch {} }
  window.open(url, "_blank", "noopener");
}

// ---- Bridge view ----

function BridgeView({ card, token, onCard }: { card: PublicCard; token: string; onCard: (c: PublicCard) => void }) {
  const { a, b, d } = cast(card);
  const [level, setLevel] = useState<VouchLevel>();
  const [audio, setAudio] = useState<Blob>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const [editing, setEditing] = useState(!card.vouch);
  const chosen = LEVELS.find(l => l.id === level);
  const targetUrl = typeof window === "undefined" ? `/c/${card.id}` : new URL(`/c/${card.id}`, window.location.origin).toString();

  const send = async () => {
    if (!level) return;
    setSending(true); setError(undefined);
    try {
      onCard(await api.vouch(card.id, token, level, chosen?.voice ? audio : undefined));
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setSending(false); }
  };

  const aFirst = firstName(a.name), dFirst = firstName(d.name);
  return (
    <>
      <section className="rise flex flex-col gap-3">
        <h1 className="text-[24px] font-bold leading-tight tracking-tight">
          {a.name} is asking you for an intro to <span className="text-accent">{d.name}</span>{d.org ? <span className="font-semibold text-muted"> ({d.org})</span> : null}.
        </h1>
        {card.a.about && <p className="text-[15px] text-muted">{card.a.about}</p>}
      </section>

      {card.toB && (
        <Section title={`${aFirst}'s ask`}>
          <Quote text={card.toB} />
        </Section>
      )}

      <Section title="How you're connected">
        <Panel><Chain card={card} me={b?.id} /></Panel>
      </Section>

      {!editing && card.vouch ? (
        <Sent card={card} dName={d.name} dFirst={dFirst} aFirst={aFirst} targetUrl={targetUrl} onChange={() => { setEditing(true); setLevel(undefined); setAudio(undefined); }} />
      ) : (
        <Section title="Your answer">
          <div role="radiogroup" aria-label="How would you like to help?" className="grid grid-cols-2 gap-2.5">
            {LEVELS.map(l => {
              const on = l.id === level;
              return (
                <button key={l.id} type="button" role="radio" aria-checked={on} onClick={() => { setLevel(l.id); setError(undefined); }}
                  className={`flex min-h-[64px] flex-col items-start justify-center rounded-2xl border px-3.5 py-2.5 text-left transition ${on
                    ? "border-accent bg-accent-soft shadow-[0_0_0_1px_var(--accent)]" : "border-line bg-surface shadow-card hover:border-ink/30"}`}>
                  <span className={`text-[17px] font-semibold ${on ? "text-accent" : ""}`}>{l.label}</span>
                  <span className="text-[13px] leading-snug text-muted">{l.sub}</span>
                </button>
              );
            })}
          </div>

          {chosen?.voice && (
            <div className="rise flex flex-col gap-2">
              <VouchRecorder prompt={`Say 10 seconds about ${aFirst}, for ${dFirst}.`} onChange={setAudio} />
            </div>
          )}

          {error && <p role="alert" className="rounded-card bg-[#FFF7ED] px-3 py-2 text-[15px] text-warn">Couldn&apos;t send: {error}</p>}

          {chosen && (
            <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 backdrop-blur">
              <div className="mx-auto max-w-[480px]">
                <button type="button" onClick={send} disabled={sending}
                  className="min-h-12 w-full rounded-card bg-accent px-4 py-3 text-[17px] font-semibold text-white shadow-card transition hover:brightness-110 active:scale-[.99] disabled:opacity-70">
                  {sending ? "Sending…" : chosen.voice ? (audio ? `Send ${chosen.label} with my voice note` : `Send ${chosen.label} without a voice note`) : `Send “${chosen.label}”`}
                </button>
              </div>
            </div>
          )}
        </Section>
      )}
    </>
  );
}

function Sent({ card, dName, dFirst, aFirst, targetUrl, onChange }: {
  card: PublicCard; dName: string; dFirst: string; aFirst: string; targetUrl: string; onChange: () => void;
}) {
  const v = card.vouch!;
  const forward = v.level === "intro" || v.level === "mention";
  const label = LEVELS.find(l => l.id === v.level)?.label ?? v.level;
  return (
    <section className="rise flex flex-col gap-3" aria-live="polite">
      <Panel className="flex flex-col gap-3 border-ok/30">
        <p className="flex items-center gap-2 text-[17px] font-semibold">
          <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-full bg-ok text-white">✓</span>
          {forward ? "Thanks! Now send " + dFirst + " this link:" : `Thanks. ${aFirst} will see your answer.`}
        </p>
        <p className="text-[14px] text-muted">
          You chose <span className="font-semibold text-ink">{label}</span>{v.hasAudio ? " with a voice note" : ""} on <span suppressHydrationWarning>{shortDate(v.at)}</span>.
        </p>
        {forward && (
          <>
            <input readOnly value={targetUrl} aria-label={`Link for ${dName}`} onFocus={e => e.currentTarget.select()}
              className="w-full rounded-card border border-line bg-[#F6F6F3] px-3 py-2.5 font-mono text-[14px]" />
            <div className="grid grid-cols-2 gap-2">
              <CopyButtonLarge text={targetUrl} />
              <button type="button" onClick={() => share(targetUrl, `${aFirst} would like to talk`)}
                className="min-h-12 rounded-card bg-accent px-3 text-[16px] font-semibold text-white shadow-card hover:brightness-110">
                Send to {dFirst}
              </button>
            </div>
            {card.forwardable && (
              <details className="group">
                <summary className="min-h-11 cursor-pointer py-2 text-[15px] font-semibold text-muted hover:text-ink">A note you can forward with it</summary>
                <div className="flex flex-col gap-2">
                  <Quote text={card.forwardable} />
                  <div className="self-start"><CopyButton text={`${card.forwardable}\n\n${targetUrl}`} label="Copy note + link" /></div>
                </div>
              </details>
            )}
          </>
        )}
      </Panel>
      <button type="button" onClick={onChange} className="min-h-11 self-start px-1 text-[15px] font-semibold text-muted underline underline-offset-4 hover:text-ink">
        Change my answer
      </button>
    </section>
  );
}

function CopyButtonLarge({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1500); }
  };
  return (
    <button type="button" onClick={copy} data-copy
      className="min-h-12 rounded-card border border-line bg-surface px-3 text-[16px] font-semibold shadow-card hover:border-ink/40">
      {done ? <span className="text-ok">Copied ✓</span> : "Copy link"}
    </button>
  );
}

// ---- Target view ----

function TargetView({ card, onCard }: { card: PublicCard; onCard: (c: PublicCard) => void }) {
  const { a, b, d } = cast(card);
  const [booked, setBooked] = useState<"done" | "error">();
  const accepted = card.rung === "accepted";
  const cardRef = useRef(card);
  cardRef.current = card;

  // Poll until accepted; a failed poll just waits for the next one.
  useEffect(() => {
    if (accepted) return;
    const t = setInterval(async () => {
      try {
        const next = await api.getCard(card.id);
        const cur = cardRef.current;
        if (next.rung !== cur.rung || next.vouch?.at !== cur.vouch?.at || next.acceptedAt !== cur.acceptedAt) onCard(next);
      } catch {}
    }, POLL_MS);
    return () => clearInterval(t);
  }, [card.id, accepted, onCard]);

  const bookingUrl = card.a.bookingUrl;
  // The booking page opens from the click itself (a real link), so no popup blocker stops it;
  // the accept call runs alongside it.
  const onBook = async () => {
    try {
      await api.accept(card.id);
      setBooked("done");
      onCard({ ...cardRef.current, rung: "accepted", acceptedAt: cardRef.current.acceptedAt ?? Date.now() });
    } catch { setBooked("error"); }
  };

  const aFirst = firstName(a.name), bFirst = b ? firstName(b.name) : undefined;
  const vouchLine = card.vouch && b && (card.vouch.level === "intro" || card.vouch.level === "mention");
  return (
    <>
      <Ladder rung={card.rung} variant="stepper" />

      <section className="rise flex flex-col gap-2">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight">{a.name} would like to talk with you</h1>
        <p className="text-[17px] leading-snug">about <span className="font-semibold">{card.goal.charAt(0).toLowerCase() + card.goal.slice(1)}</span>.</p>
        {card.a.about && <p className="text-[15px] text-muted">{card.a.about}</p>}
      </section>

      <Section title="How you're connected">
        <Panel><Chain card={card} me={d.id} /></Panel>
      </Section>

      {vouchLine && (
        <Section title={`${bFirst}'s voice`}>
          {card.vouch!.hasAudio && <AudioPlayer src={`/api/cards/${encodeURIComponent(card.id)}/audio?v=${card.vouch!.at}`} label={`${bFirst}'s voice note`} />}
          <p className="flex items-center gap-2 text-[15px]">
            <span aria-hidden className="text-ok">✓</span>
            <span>{b!.name} vouched for {aFirst} on <span suppressHydrationWarning>{shortDate(card.vouch!.at)}</span>
              {card.vouch!.level === "mention" ? " (happy for you to use their name)." : "."}</span>
          </p>
        </Section>
      )}

      <Section title={`${aFirst}'s note to you`}>
        <Quote text={card.toD} />
      </Section>

      {card.talkingPointsWithD.length > 0 && (
        <Section title="Things to talk about">
          <ul className="flex flex-col gap-2">
            {card.talkingPointsWithD.map((t, i) => (
              <li key={i} className="flex flex-col gap-1.5 rounded-2xl border border-line bg-surface px-4 py-3 text-[16px] shadow-card">
                {t.point}
                {t.url && (
                  <a href={t.url} target="_blank" rel="noopener noreferrer"
                    className="inline-flex min-h-8 items-center gap-1 self-start rounded-full border border-line px-2.5 py-0.5 text-[13px] font-medium text-ink/80 hover:border-ink/40">
                    <span className="text-ok" aria-hidden>✓</span>{domainOf(t.url) ?? "source"} ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="text-center text-[13px] text-muted">Every link above opens its public source. This card shows only the people on the path.</p>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 pb-[max(env(safe-area-inset-bottom),16px)] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-[480px] flex-col gap-1.5">
          {booked === "error" && <p role="alert" className="text-center text-[14px] text-warn">Couldn&apos;t record that. Try again.</p>}
          {accepted && !bookingUrl ? (
            <p className="rounded-card bg-accent-soft px-4 py-3 text-center text-[15px] font-medium text-ink">
              {aFirst} will reach out.{bFirst ? ` Reply to ${bFirst}'s message to say yes.` : ""}
            </p>
          ) : bookingUrl ? (
            <a href={bookingUrl} target="_blank" rel="noopener noreferrer" onClick={onBook}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-card px-4 py-3 text-[17px] font-semibold shadow-card transition active:scale-[.99] ${accepted
                ? "border border-line bg-surface text-ink" : "bg-accent text-white hover:brightness-110"}`}>
              {accepted ? "Booked ✓ · open the booking page again" : `Book a call with ${aFirst}`}
            </a>
          ) : (
            <button type="button" onClick={onBook}
              className="min-h-12 rounded-card bg-accent px-4 py-3 text-[17px] font-semibold text-white shadow-card hover:brightness-110 active:scale-[.99]">
              Book a call with {aFirst}
            </button>
          )}
          {booked === "done" && bookingUrl && <p className="text-center text-[13px] text-muted">{aFirst} has been told. The booking page opened in a new tab.</p>}
        </div>
      </div>
    </>
  );
}
