"use client";
// The web chat's rows (D55 in the web app): what each conversation item looks like. Server text is
// rendered as text nodes, <strong> and checked <a> only (lib/client/chat.ts formatText), never HTML.
import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { Mark as BrandMark } from "@/components/Brand";
import { Fragment } from "react";
import {
  ACTION_LABEL, formatText, hostOf, runHref, safeHref, STATUS_LABEL, workLabel,
  type CardItem, type Item, type MessagesCard, type NudgeCard, type PathCard, type PersonAction, type PersonCard, type WorkItem,
} from "@/lib/client/chat";

export interface Handlers {
  onPerson(item: CardItem, card: PersonCard, a: PersonAction): void;
  onWrite(item: CardItem, card: PathCard): void;
  onPathCard(item: CardItem, card: MessagesCard): void;
  onCopy(item: CardItem, index: number, text: string): void;
  onSuggest(text: string): void;
  busy: boolean;
  /** Card ids with a request in flight (their buttons wait). */
  pending: Set<string>;
}

export function RichText({ text }: { text: string }) {
  return <>{formatText(text).map((t, i) => {
    if (t.t === "br") return <br key={i} />;
    if (t.t === "bold") return <strong key={i}>{t.s}</strong>;
    if (t.t === "link") {
      const href = safeHref(t.href);
      return href
        ? <a key={i} href={href} target="_blank" rel="noopener noreferrer">{t.s.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a>
        : <Fragment key={i}>{t.s}</Fragment>;
    }
    return <Fragment key={i}>{t.s}</Fragment>;
  })}</>;
}

function LinkIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="sc-ico">
      <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function Source({ url, label }: { url?: string; label?: string }) {
  const href = safeHref(url);
  if (!href) return label ? <span className="sc-src">{label}</span> : null;
  return <a className="sc-src" href={href} target="_blank" rel="noopener noreferrer"><LinkIcon />{label || hostOf(href)}</a>;
}

function Outcome({ item }: { item: CardItem }) {
  return <>
    {item.done && <p className="sc-done" role="status">{item.done}</p>}
    {item.error && <p className="sc-error" role="alert">{item.error}</p>}
  </>;
}

function Person({ item, c, h }: { item: CardItem; c: PersonCard; h: Handlers }) {
  const role = [c.role, c.org].filter(Boolean).join(" · ");
  return (
    <article className="card sc-card" aria-label={c.name}>
      <div className="sc-top">
        <Avatar name={c.name} photoUrl={c.photoUrl} className="sc-avatar" />
        <div className="sc-who">
          <h3 className="sc-name">{c.name}</h3>
          {role && <p className="sc-role">{role}</p>}
        </div>
        {c.status && <span className={`sc-tag sc-tag-${c.status}`}>{STATUS_LABEL[c.status]}</span>}
      </div>
      {c.why && <p className="sc-why">{c.why}</p>}
      {c.quote && <blockquote className="sc-quote">“{c.quote}”</blockquote>}
      <Source url={c.sourceUrl} label={c.sourceLabel} />
      {c.actions.length > 0 && !item.done && (
        <div className="sc-actions">
          {c.actions.map(a => (
            <button key={a} type="button" disabled={h.pending.has(item.id)} aria-label={`${ACTION_LABEL[a]}: ${c.name}`} onClick={() => h.onPerson(item, c, a)}
              className={`btn btn-sm ${a === "save" ? "btn-primary" : a === "dismiss" ? "btn-ghost" : "btn-outline"}`}>{ACTION_LABEL[a]}</button>
          ))}
        </div>
      )}
      <Outcome item={item} />
    </article>
  );
}

function Path({ item, c, h }: { item: CardItem; c: PathCard; h: Handlers }) {
  const writing = h.pending.has(item.id), written = item.done === "written";
  return (
    <article className="card sc-card" aria-label={`Path: ${c.nodes.join(" to ")}`}>
      <p className="sc-eyebrow">Warm path</p>
      <ol className="sc-chain">
        {c.nodes.map((node, i) => (
          <Fragment key={i}>
            {i > 0 && <li aria-hidden className="sc-arrow">→</li>}
            <li className={`sc-node${i === 0 ? " me" : i === c.nodes.length - 1 ? " goal" : ""}`}>{node}</li>
          </Fragment>
        ))}
      </ol>
      {c.why && <p className="sc-why">{c.why}</p>}
      <p className="sc-receipt"><span className="sc-receipt-k">Receipt</span><span>{c.receipt}</span></p>
      {c.own ? <span className="sc-src">from your LinkedIn</span> : <Source url={c.receiptUrl} />}
      <div className="sc-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={writing || written} onClick={() => h.onWrite(item, c)}>
          {writing ? "Writing…" : written ? "Messages below" : "Write the messages"}
        </button>
        <Link href={runHref(c.runId)} className="btn btn-outline btn-sm">Open</Link>
      </div>
      {item.error && <p className="sc-error" role="alert">{item.error}</p>}
    </article>
  );
}

function Messages({ item, c, h }: { item: CardItem; c: MessagesCard; h: Handlers }) {
  return (
    <article className="card sc-card" aria-label="Messages">
      <p className="sc-eyebrow">Messages</p>
      {c.items.map((m, i) => (
        <section key={i} className="sc-msg">
          <div className="sc-msg-top">
            <h3 className="sc-msg-label">{m.label}</h3>
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Copy: ${m.label}`} onClick={() => h.onCopy(item, i, m.text)}>
              {item.copied === i ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="sc-msg-text"><RichText text={m.text} /></p>
        </section>
      ))}
      <div className="sc-actions">
        {item.cardUrl
          ? <a href={item.cardUrl} target="_blank" rel="noopener noreferrer" className="btn btn-outline btn-sm">Open the Lead</a>
          : <button type="button" className="btn btn-outline btn-sm" disabled={h.pending.has(item.id)} onClick={() => h.onPathCard(item, c)}>Create Lead</button>}
        <Link href={runHref(c.runId)} className="btn btn-ghost btn-sm">Open the run</Link>
      </div>
      {item.error && <p className="sc-error" role="alert">{item.error}</p>}
    </article>
  );
}

function Nudge({ c }: { c: NudgeCard }) {
  return (
    <article className="card sc-card sc-nudge">
      <span className="sc-nudge-dot" aria-hidden />
      <div className="sc-nudge-body">
        <p>{c.text}</p>
        <Source url={c.url} />
      </div>
    </article>
  );
}

function Work({ item }: { item: WorkItem }) {
  return (
    <details className={`sc-work sc-work-${item.state}`}>
      <summary aria-label={item.state === "working" ? `Working: ${workLabel(item)}` : undefined}>
        <span className={item.state === "working" ? "sc-spinner" : "sc-work-dot"} aria-hidden />
        <span className="sc-work-label">{workLabel(item)}</span>
        <svg viewBox="0 0 24 24" className="sc-chev" aria-hidden><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      </summary>
      <ol className="sc-steps">{item.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </details>
  );
}

function Install() {
  return (
    <aside className="card sc-card sc-install" aria-label="Get the StanLead extension">
      <p className="sc-eyebrow">Browsing runs in the extension</p>
      <p className="sc-why">The web app can search, research and write. Opening pages and reading your LinkedIn happen in the StanLead Chrome extension, in your own browser.</p>
      <ol className="sc-install-steps">
        <li>Open <code>chrome://extensions</code> and turn on Developer mode.</li>
        <li>Load unpacked → the <code>extension/dist</code> folder (build it with <code>pnpm ext:build</code>).</li>
        <li>Reload this page and ask again.</li>
      </ol>
    </aside>
  );
}

export const Mark = ({ className = "sc-mark" }: { className?: string }) => <BrandMark className={className} />;

/** One conversation row. */
export function Row({ item, h }: { item: Item; h: Handlers }) {
  switch (item.kind) {
    case "user": return <div className="sc-row sc-row-user"><div className="sc-bubble"><RichText text={item.text} /></div></div>;
    case "assistant": return (
      <div className="sc-row sc-row-assistant">
        <Mark />
        <div className="sc-say">
          <div className="sc-say-text"><RichText text={item.text} /></div>
          {!!item.suggestions?.length && (
            <div className="sc-chips">
              {item.suggestions.map(s => <button key={s} type="button" className="sc-chip" disabled={h.busy} onClick={() => h.onSuggest(s)}>{s}</button>)}
            </div>
          )}
        </div>
      </div>
    );
    case "work": return <div className="sc-row"><Work item={item} /></div>;
    case "install": return <div className="sc-row sc-row-card"><Install /></div>;
    case "error": return <div className="sc-row"><p className="sc-chat-error" role="alert">{item.text}</p></div>;
    case "card": {
      const c = item.card;
      return (
        <div className="sc-row sc-row-card">
          {c.kind === "person" ? <Person item={item} c={c} h={h} />
            : c.kind === "path" ? <Path item={item} c={c} h={h} />
            : c.kind === "messages" ? <Messages item={item} c={c} h={h} />
            : <Nudge c={c} />}
        </div>
      );
    }
  }
}
