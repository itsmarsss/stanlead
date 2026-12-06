"use client";
// /people (D57): everything StanLead keeps for her, organised in sticky tabs. Leads (people she
// wants to meet or StanLead suggested, with their receipts), Network (her personal CRM: search,
// filters, inline edits, add someone), Goals (every run she started, web or chat) and Extension
// (install steps, or "Save on any profile" with saves appearing live). Same owner as /chat
// (localStorage); her other links ("Also me") join one network, set in the chip by the title.
// Reads and writes only the CRM routes; no LLM.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mark, TopBar } from "@/components/Brand";
import { Avatar } from "@/components/Avatar";
import { MiniBackdrop } from "@/components/MiniBackdrop";
import { fetchMe, signOut } from "@/lib/client/auth";
import { cleanOwner, OWNER_KEY } from "@/lib/client/chat";
import {
  ago, CLOSENESS_LABEL, extensionState, facets, filterNetwork, groupGoals, isLead, leadGoal, NO_FILTER, ownerLabel, parseTags,
  SOURCE_LABEL, STATUS_LABEL, unlinkedExtensionOwner,
  type CrmPerson, type ExtensionState, type GoalGroup, type GoalRun, type NetworkFilter,
} from "@/lib/client/people";
import { receiptUrl } from "@/lib/client/receipt";
import "./people.css";

// Leads first: they are what StanLead made for her and each has a next step (met them, keep,
// dismiss). Network is the CRM she edits, Goals the history she opens runs from, and the
// extension tab is setup, so it goes last.
type Tab = "goals" | "leads" | "network" | "extension";
const TABS: { id: Tab; label: string }[] = [
  { id: "leads", label: "Leads" }, { id: "network", label: "Network" }, { id: "goals", label: "Goals" }, { id: "extension", label: "Extension" },
];
type LiStatus = { people: Record<"1" | "2" | "3", number>; links: number; lastSync?: number; jobs: { label: string }[] };
type Ids = { canonical: string; aliases: string[] };
type Patch = { note?: string | null; tags?: string[]; closeness?: 1 | 2 | 3 | null; wantToMeet?: boolean; contacted?: boolean };

const POLL_MS = 5_000;
const PAGE = 60;

const store = {
  get: (k: string) => { try { return window.localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { window.localStorage.setItem(k, v); } catch { /* private mode */ } },
  del: (k: string) => { try { window.localStorage.removeItem(k); } catch { /* ignore */ } },
};

async function errorText(res: Response): Promise<string> {
  if (res.status === 429) return "StanLead is busy. Wait a minute and try again.";
  try { const j = await res.json(); return typeof j?.error === "string" ? j.error : `HTTP ${res.status}`; } catch { return `HTTP ${res.status}`; }
}
async function call<T>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, init ? { method: init.method, headers: { "content-type": "application/json" }, ...(init.body ? { body: JSON.stringify(init.body) } : {}) } : { cache: "no-store" });
  if (!res.ok) throw new Error(await errorText(res));
  return res.json() as Promise<T>;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const isHttp = (u: string) => /^https?:\/\//i.test(u);
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

export function People() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState<string | null>(null);
  const [tab, setTabState] = useState<Tab>("leads");
  const [people, setPeople] = useState<CrmPerson[] | null>(null);
  const [runs, setRuns] = useState<GoalRun[] | null>(null);
  const [ids, setIds] = useState<Ids | null>(null);
  const [li, setLi] = useState<LiStatus | null>(null);
  const [ext, setExt] = useState<ExtensionState>({ installed: false });
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);

  // Load: her session's phone (D65), else the owner /chat uses; and the tab from the URL.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (TABS.some(x => x.id === t)) setTabState(t as Tab);
    let live = true;
    void fetchMe().then(me => {
      if (!live) return;
      if (me.signedIn) setSignedIn(me.masked);
      setOwner(me.signedIn ? me.phone : store.get(OWNER_KEY));
      setReady(true);
    });
    return () => { live = false; };
  }, []);
  const setTab = (t: Tab) => {
    setTabState(t);
    const q = new URLSearchParams(window.location.search); q.set("tab", t);
    window.history.replaceState(null, "", `?${q}`);
  };

  // The extension marks <html> at document_idle: read now, then whenever the marks change.
  useEffect(() => {
    const read = () => setExt(extensionState(document.documentElement));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-stanlead-extension", "data-stanlead-linkedin", "data-stanlead-owner", "data-stanlead-owner-link"] });
    return () => mo.disconnect();
  }, []);

  const q = owner ? `owner=${encodeURIComponent(owner)}` : "";

  const loadPeople = useCallback(async () => {
    if (!owner) return;
    try {
      const r = await call<{ people: CrmPerson[] }>(`/api/crm/people?${q}`);
      const keys = new Set(r.people.map(p => p.personKey));
      // Someone who wasn't here on the last read (a save from the extension) is marked new for a while.
      if (seen.current) {
        const added = [...keys].filter(k => !seen.current!.has(k));
        if (added.length) {
          setFresh(s => new Set([...s, ...added]));
          setToast(added.length === 1 ? `Saved: ${r.people.find(p => p.personKey === added[0])?.name}` : `${added.length} people saved`);
          setTimeout(() => setFresh(s => { const n = new Set(s); for (const k of added) n.delete(k); return n; }), 60_000);
        }
      }
      seen.current = keys;
      setPeople(r.people); setError("");
    } catch (err) { setError((err as Error).message); }
  }, [owner, q]);

  const loadRuns = useCallback(async () => {
    if (!owner) return;
    try { setRuns((await call<{ runs: GoalRun[] }>(`/api/crm/goals?${q}`)).runs); } catch (err) { setError((err as Error).message); }
  }, [owner, q]);

  const loadIds = useCallback(async () => {
    if (!owner) return;
    try { setIds(await call<Ids>(`/api/crm/aliases?${q}`)); } catch { /* the identity line is a nicety */ }
  }, [owner, q]);

  const loadLi = useCallback(async () => {
    if (!owner) return;
    try { setLi(await call<LiStatus>(`/api/li/status?${q}`)); } catch { /* counts are optional */ }
  }, [owner, q]);

  useEffect(() => {
    if (!owner) return;
    seen.current = null;
    setPeople(null); setRuns(null); setIds(null); setLi(null);
    void loadPeople(); void loadRuns(); void loadIds(); void loadLi();
  }, [owner, loadPeople, loadRuns, loadIds, loadLi]);

  // Live while visible: people every 5 s (saves from the extension appear), runs while one is active.
  const active = !!runs?.some(r => r.stage === "active");
  useEffect(() => {
    if (!owner) return;
    let n = 0;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      n++;
      void loadPeople();
      if (active || n % 3 === 0) void loadRuns();
      if (ext.installed && n % 2 === 0) void loadLi();
    };
    const t = setInterval(tick, POLL_MS);
    const onVis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [owner, active, ext.installed, loadPeople, loadRuns, loadLi]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4_000);
    return () => clearTimeout(t);
  }, [toast]);

  // The extension reports indexing progress as it runs: refresh the counts.
  useEffect(() => {
    const on = () => void loadLi();
    window.addEventListener("stanlead:indexing", on);
    return () => window.removeEventListener("stanlead:indexing", on);
  }, [loadLi]);

  // ---- Writes ----

  async function patch(p: CrmPerson, body: Patch, done: string) {
    try {
      const r = await call<{ person: CrmPerson }>(`/api/crm/people/${encodeURIComponent(p.personKey)}`, { method: "PATCH", body: { owner, ...body } });
      setPeople(xs => xs?.map(x => (x.personKey === p.personKey ? r.person : x)) ?? xs);
      setToast(done);
    } catch (err) { setToast(`Couldn't save that: ${(err as Error).message}`); }
  }

  async function remove(p: CrmPerson) {
    if (!window.confirm(`Forget ${p.name}? Their notes and receipts go too.`)) return;
    try {
      await call(`/api/crm/people/${encodeURIComponent(p.personKey)}?${q}`, { method: "DELETE" });
      setPeople(xs => xs?.filter(x => x.personKey !== p.personKey) ?? xs);
      setToast(`Forgot ${p.name}`);
    } catch (err) { setToast(`Couldn't forget them: ${(err as Error).message}`); }
  }

  async function add(f: { name: string; org: string; url: string; closeness: 0 | 1 | 2 | 3; want: boolean }): Promise<string | null> {
    try {
      await call("/api/crm/save", { method: "POST", body: {
        owner, person: { name: f.name, url: f.url, ...(f.org ? { org: f.org } : {}) },
        ...(f.closeness ? { closeness: f.closeness } : {}), ...(f.want ? { wantToMeet: true } : {}),
      } });
      await loadPeople();
      setToast(`Saved ${f.name}`);
      return null;
    } catch (err) { return (err as Error).message; }
  }

  async function link(alias: string): Promise<string | null> {
    try {
      const r = await call<{ merged: number }>("/api/crm/aliases", { method: "POST", body: { owner, alias } });
      setToast(r.merged ? `Linked. ${r.merged} ${r.merged === 1 ? "person" : "people"} moved into this network.` : "Linked.");
      await Promise.all([loadIds(), loadPeople(), loadRuns(), loadLi()]);
      return null;
    } catch (err) { return (err as Error).message; }
  }

  function changeOwner() {
    store.del(OWNER_KEY);
    setOwner(null);
  }

  async function out() {
    await signOut();
    setSignedIn(null); setIds(null); setPeople(null); setRuns(null); setLi(null);
    setOwner(store.get(OWNER_KEY));
  }

  // ---- Screens ----

  const bar = (
    <TopBar onHome={() => router.push("/")}>
    </TopBar>
  );

  if (!ready) return <div className="run min-h-dvh"><MiniBackdrop />{bar}</div>;
  if (!owner) return (
    <div className="run min-h-dvh">
      <MiniBackdrop />
      {bar}
      <main className="pp-setup"><Setup onDone={o => { store.set(OWNER_KEY, o); setOwner(o); }} /></main>
    </div>
  );

  const leads = people?.filter(isLead) ?? null;
  const offer = unlinkedExtensionOwner(ext, ids?.canonical, ids?.aliases ?? []);
  const count = (t: Tab) => (t === "goals" ? runs?.length : t === "leads" ? leads?.length : t === "network" ? people?.length : undefined);

  return (
    <div className="run pp-page">
      <MiniBackdrop />
      {bar}
      <main className="pp-main">
        <header className="pp-head">
          <div className="pp-head-text">
            <h1 className="run-h1">Your people</h1>
            <p className="pp-sub">The people to meet, everyone you know, and every goal you&rsquo;ve started.</p>
          </div>
          <Identity owner={owner} signedIn={signedIn} ids={ids} ext={ext} offer={offer} onLink={link} onChange={signedIn ? () => void out() : changeOwner} onExtension={() => setTab("extension")} />
        </header>

        {error && <p className="pp-error" role="alert">{error}</p>}

        <div className="pp-tabs-bar">
          <div className="pp-tabs" role="tablist" aria-label="Sections" onKeyDown={e => {
            // Arrow keys move between tabs (the ARIA tabs pattern); Home and End jump to the ends.
            const i = TABS.findIndex(t => t.id === tab);
            const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : null;
            if (j === null) return;
            e.preventDefault();
            const next = TABS[(j + TABS.length) % TABS.length]!.id;
            setTab(next);
            document.getElementById(`pp-tab-${next}`)?.focus();
          }}>
            {TABS.map(t => (
              <button key={t.id} type="button" role="tab" id={`pp-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`pp-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1} className="pp-tab" onClick={() => setTab(t.id)}>
                {t.label}
                {count(t.id) !== undefined && <span className="pp-count" aria-label={`, ${count(t.id)}`}>{count(t.id)}</span>}
                {t.id === "extension" && ext.installed && <span aria-label=", on" className="pp-dot pp-dot-on" />}
              </button>
            ))}
          </div>
        </div>

        <section id={`pp-panel-${tab}`} role="tabpanel" aria-labelledby={`pp-tab-${tab}`} className="pp-panel">
          {tab === "goals" && <Goals runs={runs} />}
          {tab === "leads" && <Leads leads={leads} runs={runs ?? []} fresh={fresh} onPatch={patch} onRemove={remove} />}
          {tab === "network" && <>
            {offer && <LinkOffer link={offer} onLink={link} />}
            <Network people={people} li={li} fresh={fresh} onPatch={patch} onRemove={remove} onAdd={add} />
          </>}
          {/* The extension has no session (D65): it keeps a link, which must be linked to her phone. */}
          {tab === "extension" && <Extension ext={ext} owner={signedIn ? ids?.aliases.find(a => a.startsWith("web:")) ?? "a link to you, then link it here (Link your link too…)" : owner}
            people={people ?? []} fresh={fresh} offer={offer} onLink={link} li={li} />}
        </section>
      </main>
      {toast && <p className="pp-toast" role="status">{toast}</p>}
    </div>
  );
}

// ---- Owner and her other links ----

function Setup({ onDone }: { onDone: (owner: string) => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  return (
    <form className="card pp-setup-card" onSubmit={e => {
      e.preventDefault();
      const o = cleanOwner(v);
      if (!o) { setErr("Paste a link to you, like your GitHub, your site or your Stan Store."); return; }
      onDone(o);
    }}>
      <Mark className="h-10 w-10" />
      <h1 className="run-h1">Your people</h1>
      <p className="pp-sub">Your StanLead link is whose network this is: the same link you use in the chat and the extension.</p>
      <label className="label" htmlFor="pp-owner">Your StanLead link</label>
      <div className="pp-row">
        <input id="pp-owner" className="field pp-field" value={v} onChange={e => { setV(e.target.value); setErr(""); }} autoFocus inputMode="url"
          autoComplete="url" placeholder="https://github.com/you" aria-invalid={!!err} aria-describedby={err ? "pp-owner-err" : undefined} />
        <button type="submit" className="btn btn-primary" disabled={!v.trim()}>Open</button>
      </div>
      {err && <p id="pp-owner-err" className="pp-error" role="alert">{err}</p>}
      <p className="pp-sub">Or <Link className="pp-link" href="/login?next=/people">sign in with your phone</Link>: the number you text StanLead from is the same network.</p>
    </form>
  );
}

// Whose network this is, her other links and the extension's state: setup, so it folds into one
// chip beside the title instead of sitting above the tabs. A dot on the chip asks for attention
// when the extension saves under a link that isn't linked yet.
function Identity({ owner, signedIn, ids, ext, offer, onLink, onChange, onExtension }: {
  owner: string; signedIn: string | null; ids: Ids | null; ext: ExtensionState; offer?: string;
  onLink: (alias: string) => Promise<string | null>; onChange: () => void; onExtension: () => void;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  // Close on Escape or a click outside, like a menu.
  useEffect(() => {
    const close = (e: Event) => {
      const d = box.current;
      if (!d?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !d.contains(e.target as Node)) { d.open = false; if (e instanceof KeyboardEvent) d.querySelector("summary")?.focus(); }
    };
    document.addEventListener("keydown", close); document.addEventListener("pointerdown", close);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("pointerdown", close); };
  }, []);
  return (
    <details ref={box} className="pp-me">
      <summary aria-label={`Your setup: ${signedIn ?? ownerLabel(owner)}`}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" /></svg>
        <span className="pp-me-name">{signedIn ?? ownerLabel(owner)}</span>
        {offer && <span aria-hidden className="pp-dot" />}
        <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden className="pp-me-caret" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4" /></svg>
      </summary>
      <div className="card pp-me-pop">
        <IdentityForm owner={owner} signedIn={signedIn} ids={ids} onLink={onLink} onChange={onChange} />
        <p className="pp-ident-line">
          <span>Extension: <b>{ext.installed ? (ext.ownerSet ? "on" : "needs setup") : "not installed"}</b></span>
          <button type="button" className="pp-link" onClick={() => { if (box.current) box.current.open = false; onExtension(); }}>{ext.installed ? "Open" : "Get it"}</button>
        </p>
        {offer && <LinkOffer link={offer} onLink={onLink} />}
      </div>
    </details>
  );
}

function IdentityForm({ owner, signedIn, ids, onLink, onChange }: { owner: string; signedIn: string | null; ids: Ids | null; onLink: (alias: string) => Promise<string | null>; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const o = cleanOwner(v);
    if (!o) { setErr("Paste a link to you (https://…), an email or a phone number."); return; }
    setBusy(true);
    const r = await onLink(o);
    setBusy(false);
    if (r) setErr(r); else { setV(""); setOpen(false); }
  }
  const others = ids ? [ids.canonical, ...ids.aliases].filter(k => ownerLabel(k) !== ownerLabel(owner) && !(signedIn && k.startsWith("sms:"))) : [];
  return (
    <div className="pp-ident">
      <p className="pp-ident-line">
        {signedIn ? <span>Signed in as <b>{signedIn}</b></span> : <span>Your link: <b title={owner}>{ownerLabel(owner)}</b></span>}
        {others.length > 0 && <span className="pp-muted">Also you: {others.map(ownerLabel).join(", ")}</span>}
        <button type="button" className="pp-link" onClick={() => setOpen(o => !o)} aria-expanded={open}>{signedIn ? "Link your link too…" : "Also me…"}</button>
        <button type="button" className="pp-link" onClick={onChange}>{signedIn ? "Sign out" : "Change"}</button>
        {!signedIn && <Link className="pp-link" href="/login?next=/people">Sign in</Link>}
      </p>
      {open && (
        <form className="pp-row pp-also" onSubmit={go}>
          <label className="sr-only" htmlFor="pp-alias">Another link that is you</label>
          <input id="pp-alias" className="field pp-field" value={v} onChange={e => { setV(e.target.value); setErr(""); }} inputMode="url"
            placeholder="https://www.linkedin.com/in/you" aria-invalid={!!err} />
          <button type="submit" className="btn btn-outline btn-sm" disabled={busy || !v.trim()}>{busy ? "Linking…" : "Link"}</button>
          <p className="pp-hint">If the chat or the extension knows you by another link, link it here: both become one network, and everyone saved under it moves here.</p>
          {err && <p className="pp-error" role="alert">{err}</p>}
        </form>
      )}
    </div>
  );
}

function LinkOffer({ link, onLink }: { link: string; onLink: (alias: string) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <aside className="card pp-offer" aria-label="Link the extension's identity">
      <div>
        <p className="pp-offer-title">Your extension saves as <b>{ownerLabel(link)}</b></p>
        <p className="pp-muted">That&rsquo;s a different link from this page&rsquo;s, so its saves land in another network. If it&rsquo;s you too, link it: one network everywhere.</p>
        {err && <p className="pp-error" role="alert">{err}</p>}
      </div>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy}
        onClick={async () => { setBusy(true); const r = await onLink(link); setBusy(false); if (r) setErr(r); }}>
        {busy ? "Linking…" : "Link this identity"}
      </button>
    </aside>
  );
}

// ---- Goals ----

function Goals({ runs }: { runs: GoalRun[] | null }) {
  const g = useMemo(() => groupGoals(runs ?? []), [runs]);
  if (!runs) return <Loading />;
  if (!runs.length) return (
    <Empty title="No goals yet" body="Start one in the chat (“Get me a 20-minute chat with a PM at Shopify”) or on the home page. Every run shows up here.">
      <Link href="/" className="btn btn-primary btn-sm">Start a goal</Link>
      <Link href="/chat" className="btn btn-ghost btn-sm">Open the chat</Link>
    </Empty>
  );
  const sections: [keyof typeof g, string][] = [["active", "Running now"], ["done", "Done"], ["failed", "Didn’t finish"]];
  return (
    <div className="pp-stack">
      <div className="pp-toolbar">
        <p className="pp-muted">{plural(runs.length, "run")} for {plural(g.active.length + g.done.length + g.failed.length, "goal")}, newest first</p>
        <Link href="/" className="btn btn-outline btn-sm">New goal</Link>
      </div>
      {sections.filter(([k]) => g[k].length).map(([k, label]) => (
        <div key={k} className="pp-section">
          <h2 className="pp-h2">{label} <span className="pp-muted">{g[k].length}</span></h2>
          <ul className="pp-list">{g[k].map(x => <li key={x.key}><GoalCard g={x} /></li>)}</ul>
        </div>
      ))}
    </div>
  );
}

function GoalCard({ g }: { g: GoalGroup }) {
  const r = g.latest;
  // The best path's card, else any card made for this goal (an earlier run of it may have one).
  const card = r.best?.cardUrl ?? r.cards[0]?.url ?? g.earlier.flatMap(e => e.cards)[0]?.url;
  return (
    <article className="card pp-card">
      <div className="pp-top">
        <div className="pp-who">
          <h3 className="pp-name">{g.goal}</h3>
          <p className="pp-muted">{ago(r.createdAt)} · {r.targets.length} {r.targets.length === 1 ? "target" : "targets"} · {r.paths} {r.paths === 1 ? "path" : "paths"}{r.replay ? " · replayed" : ""}</p>
        </div>
        <span className={`pp-pill pp-pill-${r.stage}`}>{STATUS_LABEL[r.status]}</span>
      </div>
      {r.targets.length > 0 && (
        <ul className="pp-chips" aria-label="Targets">
          {r.targets.slice(0, 5).map(t => <li key={t.name} className="pp-chip">{t.name}{t.org && <span className="pp-muted"> · {t.org}</span>}</li>)}
        </ul>
      )}
      {r.best && (
        <div className="pp-path">
          <p className="pp-eyebrow">Best path</p>
          <ol className="pp-chain">
            {r.best.names.map((n, i) => (
              <li key={`${n}${i}`}>
                {i > 0 && <span aria-hidden className="pp-arrow">→</span>}
                <span className={`pp-node${i === 0 ? " me" : i === r.best!.names.length - 1 ? " goal" : ""}`}>{n}</span>
              </li>
            ))}
          </ol>
          {r.best.why && <p className="pp-why">{r.best.why}</p>}
        </div>
      )}
      <div className="pp-actions">
        <a className="btn btn-outline btn-sm" href={`/?run=${encodeURIComponent(r.runId)}`}>Open run</a>
        {card && <a className="btn btn-ghost btn-sm" href={card}>Lead</a>}
      </div>
      {g.earlier.length > 0 && (
        <details className="pp-earlier">
          <summary>{g.earlier.length} earlier {g.earlier.length === 1 ? "run" : "runs"}</summary>
          <ul>
            {g.earlier.map(e => (
              <li key={e.runId}>
                <a href={`/?run=${encodeURIComponent(e.runId)}`}>{ago(e.createdAt)}</a>
                <span className="pp-muted"> · {STATUS_LABEL[e.status]} · {e.targets.length} targets{e.best ? ` · ${e.best.names.join(" → ")}` : ""}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

// ---- Leads ----

type Edits = { onPatch: (p: CrmPerson, body: Patch, done: string) => Promise<void>; onRemove: (p: CrmPerson) => Promise<void> };

function Leads({ leads, runs, fresh, onPatch, onRemove }: { leads: CrmPerson[] | null; runs: GoalRun[]; fresh: Set<string> } & Edits) {
  if (!leads) return <Loading />;
  if (!leads.length) return (
    <Empty title="No leads yet" body="Ask the chat to find people for a goal (“Find casting producers at MrBeast”), or save someone you want to meet from the extension. They land here with where StanLead found them.">
      <Link href="/chat" className="btn btn-primary btn-sm">Find people in the chat</Link>
      <Link href="/" className="btn btn-ghost btn-sm">Start a goal</Link>
    </Empty>
  );
  const sorted = [...leads].sort((a, b) => Number(!!b.suggested) - Number(!!a.suggested) || b.lastSeen - a.lastSeen);
  const suggested = leads.filter(p => p.suggested).length;
  return (
    <div className="pp-stack pp-stack-tight">
      <div className="pp-toolbar">
        <p className="pp-muted">{suggested ? `${suggested} suggested by StanLead, ${leads.length - suggested} you want to meet` : `${leads.length} you want to meet`}</p>
        <Link href="/chat" className="btn btn-outline btn-sm">Find more</Link>
      </div>
      <ul className="pp-list">
        {sorted.map(p => {
          const from = leadGoal(p, runs);
          return (
            <li key={p.personKey}>
              <article className={`card pp-card${fresh.has(p.personKey) ? " pp-fresh" : ""}`}>
                <PersonTop p={p} fresh={fresh.has(p.personKey)} tag={p.suggested ? "Suggested" : "Want to meet"} />
                {from && (
                  <p className="pp-from">For <b>{from.goal}</b>{from.runId && <> · <a href={`/?run=${encodeURIComponent(from.runId)}`}>open the run</a></>}</p>
                )}
                <Receipts p={p} />
                {p.lastContact && <p className="pp-done">Met or contacted {ago(p.lastContact)}</p>}
                <div className="pp-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void onPatch(p, { contacted: true, ...(p.closeness ? {} : { closeness: 1 }) }, `Marked ${p.name} as met`)}>Met them</button>
                  {p.suggested
                    ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onPatch(p, { wantToMeet: true }, `Kept ${p.name}`)}>Keep</button>
                    : <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onPatch(p, { wantToMeet: false }, `${p.name} moved to your network`)}>Not anymore</button>}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onRemove(p)}>{p.suggested ? "Dismiss" : "Delete"}</button>
                  {p.urls.find(isHttp) && <a className="btn btn-ghost btn-sm" href={p.urls.find(isHttp)} target="_blank" rel="noreferrer">Open source</a>}
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PersonTop({ p, fresh, tag }: { p: CrmPerson; fresh?: boolean; tag?: string }) {
  const initials = p.name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join("");
  const role = [p.headline, p.org && !p.headline?.includes(p.org) ? p.org : undefined].filter(Boolean).join(" · ");
  return (
    <div className="pp-top">
      <Avatar name={p.name} photoUrl={p.photoUrl} className="pp-avatar">{initials}</Avatar>
      <div className="pp-who">
        <h3 className="pp-name">{p.name}</h3>
        {role && <p className="pp-muted pp-role">{role}</p>}
      </div>
      {fresh && <span className="pp-pill pp-pill-new">New</span>}
      {tag && <span className={`pp-pill${tag === "Suggested" ? " pp-pill-active" : ""}`}>{tag}</span>}
    </div>
  );
}

function Receipts({ p, max = 2 }: { p: CrmPerson; max?: number }) {
  const ev = p.evidence.filter(e => isHttp(e.url)).slice(0, max);
  if (!ev.length) return null;
  return (
    <ul className="pp-receipts" aria-label="Where StanLead saw them">
      {ev.map(e => (
        <li key={`${e.url}|${e.quote}`}>
          <q>{e.quote}</q>
          <a href={receiptUrl(e.url, e.quote)} target="_blank" rel="noreferrer">{host(e.url)}</a>
          <span className="pp-muted"> · {e.via === "save" ? "you saved" : e.via === "linkedin" ? "your LinkedIn" : e.via === "run" ? "a run" : "StanLead found"} · {ago(e.at)}</span>
        </li>
      ))}
    </ul>
  );
}

// ---- Network: her personal CRM ----

function Network({ people, li, fresh, onPatch, onRemove, onAdd }: {
  people: CrmPerson[] | null; li: LiStatus | null; fresh: Set<string>;
  onAdd: (f: { name: string; org: string; url: string; closeness: 0 | 1 | 2 | 3; want: boolean }) => Promise<string | null>;
} & Edits) {
  const [f, setF] = useState<NetworkFilter>(NO_FILTER);
  const [shown, setShown] = useState(PAGE);
  const fc = useMemo(() => facets(people ?? []), [people]);
  const list = useMemo(() => filterNetwork(people ?? [], f), [people, f]);
  useEffect(() => setShown(PAGE), [f]);
  if (!people) return <Loading />;
  const set = (k: keyof NetworkFilter) => (e: { target: { value: string } }) => setF(x => ({ ...x, [k]: e.target.value }));
  const known = people.filter(p => p.closeness).length;
  return (
    <div className="pp-stack">
      <div className="pp-toolbar">
        <div className="pp-stats">
          <span><b>{people.length}</b> people</span>
          <span><b>{known}</b> you know</span>
          <span><b>{people.reduce((n, p) => n + p.nudges.length, 0)}</b> updates</span>
          {li && (li.people["1"] > 0 || li.people["2"] > 0) && (
            <span title="From your LinkedIn, read in your own browser by the extension">Your LinkedIn: <b>{li.people["1"]}</b> connections, <b>{li.people["2"]}</b> one step away</span>
          )}
        </div>
        <AddPerson onAdd={onAdd} />
      </div>
      <div className="pp-filters" role="search">
        <label className="sr-only" htmlFor="pp-q">Search your network</label>
        <input id="pp-q" className="field pp-field" type="search" value={f.q} onChange={set("q")} placeholder="Search names, orgs, notes, tags" />
        <select className="field pp-field pp-select" value={f.closeness} onChange={set("closeness")} aria-label="Closeness">
          <option value="any">Anyone</option><option value="3">Know well</option><option value="2">Know</option><option value="1">Know a bit</option><option value="none">Don&rsquo;t know yet</option>
        </select>
        {fc.tags.length > 0 && (
          <select className="field pp-field pp-select" value={f.tag} onChange={set("tag")} aria-label="Tag">
            <option value="">Any tag</option>{fc.tags.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <select className="field pp-field pp-select" value={f.source} onChange={set("source")} aria-label="Source">
          <option value="">Any source</option>{fc.sources.map(s => <option key={s} value={s}>{SOURCE_LABEL[s] ?? s}</option>)}
        </select>
      </div>
      {!people.length ? (
        <Empty title="Nobody here yet" body="Add someone above, tap who you know in a run, or save people from any profile with the StanLead extension." />
      ) : !list.length ? (
        <p className="pp-muted">Nobody matches. <button type="button" className="pp-link" onClick={() => setF(NO_FILTER)}>Clear filters</button></p>
      ) : (
        <>
          <ul className="pp-list">{list.slice(0, shown).map(p => <li key={p.personKey}><NetworkRow p={p} fresh={fresh.has(p.personKey)} onPatch={onPatch} onRemove={onRemove} /></li>)}</ul>
          {list.length > shown && <button type="button" className="btn btn-outline btn-sm pp-more" onClick={() => setShown(n => n + PAGE)}>Show more ({list.length - shown} left)</button>}
        </>
      )}
    </div>
  );
}

function NetworkRow({ p, fresh, onPatch, onRemove }: { p: CrmPerson; fresh: boolean } & Edits) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(p.note ?? "");
  const [tags, setTags] = useState(p.tags.join(", "));
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (!editing) { setNote(p.note ?? ""); setTags(p.tags.join(", ")); } }, [p.note, p.tags, editing]);
  const week = Date.now() - 14 * 86_400_000;
  return (
    <article className={`card pp-card pp-net${fresh ? " pp-fresh" : ""}`}>
      <PersonTop p={p} fresh={fresh} {...(p.wantToMeet ? { tag: "Want to meet" } : p.suggested ? { tag: "Suggested" } : {})} />
      <div className="pp-meta">
        <label className="pp-close">
          <span className="sr-only">How well you know {p.name}</span>
          <select value={p.closeness ?? 0} onChange={e => { const c = Number(e.target.value) as 0 | 1 | 2 | 3; void onPatch(p, { closeness: c || null }, c ? `${p.name}: ${CLOSENESS_LABEL[c]}` : `${p.name}: don't know yet`); }}>
            <option value={0}>Don&rsquo;t know yet</option><option value={1}>{CLOSENESS_LABEL[1]}</option><option value={2}>{CLOSENESS_LABEL[2]}</option><option value={3}>{CLOSENESS_LABEL[3]}</option>
          </select>
        </label>
        <span className="pp-muted">{SOURCE_LABEL[p.source] ?? p.source} · {p.lastContact ? `last contact ${ago(p.lastContact)}` : `added ${ago(p.firstSeen)}`}</span>
        {p.tags.map(t => <span key={t} className="pp-tagchip">{t}</span>)}
      </div>
      {p.note && !editing && <p className="pp-note">{p.note}</p>}
      {p.nudges.filter(n => n.at >= week).slice(0, 2).map(n => (
        <p key={n.url} className="pp-nudge"><span aria-hidden className="pp-dot" />{n.text} · <a href={n.url} target="_blank" rel="noreferrer">{host(n.url)}</a></p>
      ))}
      {editing && (
        <form className="pp-edit" onSubmit={async e => {
          e.preventDefault(); setSaving(true);
          await onPatch(p, { note: note.trim() || null, tags: parseTags(tags) }, `Saved ${p.name}`);
          setSaving(false); setEditing(false);
        }}>
          <label className="label" htmlFor={`n-${p.personKey}`}>Note</label>
          <textarea id={`n-${p.personKey}`} className="field pp-field" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} placeholder="How you know them, what you talked about" />
          <label className="label" htmlFor={`t-${p.personKey}`}>Tags</label>
          <input id={`t-${p.personKey}`} className="field pp-field" value={tags} onChange={e => setTags(e.target.value)} placeholder="alumni, investor" />
          <div className="pp-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
      {!editing && (
        <div className="pp-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit note &amp; tags</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onPatch(p, { contacted: true }, `Marked ${p.name} as contacted`)}>Contacted today</button>
          {p.urls.find(isHttp) && <a className="btn btn-ghost btn-sm" href={p.urls.find(isHttp)} target="_blank" rel="noreferrer">Open</a>}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onRemove(p)}>Delete</button>
        </div>
      )}
      <details className="pp-earlier">
        <summary>Receipts ({p.evidence.length})</summary>
        <Receipts p={p} max={10} />
      </details>
    </article>
  );
}

function AddPerson({ onAdd }: { onAdd: (f: { name: string; org: string; url: string; closeness: 0 | 1 | 2 | 3; want: boolean }) => Promise<string | null> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(""), [org, setOrg] = useState(""), [url, setUrl] = useState("");
  const [closeness, setCloseness] = useState<0 | 1 | 2 | 3>(2);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="btn btn-primary btn-sm pp-add-btn" onClick={() => setOpen(true)}>+ Add someone</button>;
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const link = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (name.trim().length < 2) { setErr("Add their name."); return; }
    try { new URL(link); } catch { setErr("Add a link to them (their site, profile or a page about them)."); return; }
    setBusy(true);
    const r = await onAdd({ name: name.trim(), org: org.trim(), url: link, closeness, want: closeness === 0 });
    setBusy(false);
    if (r) { setErr(r); return; }
    setName(""); setOrg(""); setUrl(""); setErr(""); setOpen(false);
  }
  return (
    <form className="card pp-card pp-add" onSubmit={go}>
      <p className="pp-eyebrow">Add someone</p>
      <div className="pp-grid">
        <input className="field pp-field" value={name} onChange={e => setName(e.target.value)} placeholder="Name" aria-label="Name" maxLength={100} autoFocus />
        <input className="field pp-field" value={org} onChange={e => setOrg(e.target.value)} placeholder="Org (optional)" aria-label="Org" maxLength={120} />
        <input className="field pp-field" value={url} onChange={e => setUrl(e.target.value)} placeholder="Link to them" aria-label="Link" inputMode="url" />
        <select className="field pp-field pp-select" value={closeness} onChange={e => setCloseness(Number(e.target.value) as 0 | 1 | 2 | 3)} aria-label="How well you know them">
          <option value={3}>Know well</option><option value={2}>Know</option><option value={1}>Know a bit</option><option value={0}>Want to meet</option>
        </select>
      </div>
      {err && <p className="pp-error" role="alert">{err}</p>}
      <div className="pp-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim() || !url.trim()}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

// ---- Add from the extension ----

function Extension({ ext, owner, people, fresh, offer, onLink, li }: {
  ext: ExtensionState; owner: string; people: CrmPerson[]; fresh: Set<string>; offer?: string; onLink: (alias: string) => Promise<string | null>; li: LiStatus | null;
}) {
  const [zip, setZip] = useState<boolean | null>(null);
  useEffect(() => { fetch("/api/extension", { method: "HEAD" }).then(r => setZip(r.ok)).catch(() => setZip(false)); }, []);
  const recent = [...people].filter(p => p.source === "save" || p.evidence.some(e => e.via === "save")).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, 8);
  if (!ext.installed) return (
    <div className="pp-stack">
      <div className="card pp-card">
        <p className="pp-eyebrow">Get the StanLead extension</p>
        <p className="pp-why">With it, one click on any profile (a site, a Stan Store, LinkedIn) saves that person here, with the page as their receipt.</p>
        <ol className="pp-steps">
          <li>{zip ? <><a href="/api/extension" download>Download stanlead-extension.zip</a> and unzip it.</> : <>Build it: <code>corepack pnpm ext:build</code> (makes <code>extension/dist</code>).</>}</li>
          <li>Open <code>chrome://extensions</code> and turn on <b>Developer mode</b>.</li>
          <li><b>Load unpacked</b> → the unzipped folder{zip ? "" : <> (<code>extension/dist</code>)</>}.</li>
          <li>Open the StanLead side panel and finish setup with this link: <code>{ownerLabel(owner)}</code>.</li>
        </ol>
        <div className="pp-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => window.location.reload()}>Check again</button></div>
      </div>
    </div>
  );
  return (
    <div className="pp-stack">
      <div className="card pp-card">
        <div className="pp-top">
          <div className="pp-who">
            <p className="pp-eyebrow">StanLead extension {ext.version} is here</p>
            <h3 className="pp-name">Save on any profile</h3>
          </div>
          <span className="pp-live" aria-label="Live"><span aria-hidden className="pp-dot pp-dot-live" />Live</span>
        </div>
        {!ext.ownerSet ? (
          <p className="pp-why">Open the StanLead side panel and finish setup with this link: <code>{ownerLabel(owner)}</code>.</p>
        ) : (
          <ol className="pp-steps">
            <li>Open someone&rsquo;s page: their site, Stan Store, GitHub or LinkedIn profile.</li>
            <li>Click the StanLead icon → <b>Save</b>, and say how well you know them (or that you want to meet them).</li>
            <li>They show up below within a few seconds, and in <b>Network</b> with the page as a receipt.</li>
          </ol>
        )}
        {offer && <p className="pp-hint">Its saves go to <b>{ownerLabel(offer)}</b>. <button type="button" className="pp-link" onClick={() => void onLink(offer)}>Link it to this network</button> so they land here.</p>}
        {!ext.ownerLink && ext.ownerSet && <p className="pp-hint">If the extension&rsquo;s setup uses a different link from <b>{ownerLabel(owner)}</b>, add it with <b>Also me…</b> above so its saves land here.</p>}
        <p className="pp-muted">LinkedIn: {ext.linkedin ? <>on{li ? ` · ${li.people["1"]} connections, ${li.people["2"]} one step away` : ""}{li?.jobs[0] ? ` · ${li.jobs[0].label}` : ""}</> : "off (side panel → ⋯ → Edit setup → Use my LinkedIn too)"}</p>
      </div>
      <div className="pp-section">
        <h2 className="pp-h2">Recently saved</h2>
        {recent.length ? (
          <ul className="pp-list">
            {recent.map(p => (
              <li key={p.personKey}>
                <article className={`card pp-card pp-compact${fresh.has(p.personKey) ? " pp-fresh" : ""}`}>
                  <PersonTop p={p} fresh={fresh.has(p.personKey)} />
                  <p className="pp-muted">Saved {ago(p.lastSeen)}{p.closeness ? ` · ${CLOSENESS_LABEL[p.closeness]}` : p.wantToMeet ? " · want to meet" : ""}</p>
                </article>
              </li>
            ))}
          </ul>
        ) : <p className="pp-muted">Nothing saved from the extension yet. Save someone and watch them appear here.</p>}
      </div>
    </div>
  );
}

// ---- Small parts ----

const Loading = () => <div className="pp-stack" aria-busy="true"><div className="skeleton pp-skel" /><div className="skeleton pp-skel" /></div>;

function Empty({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <div className="card pp-card pp-empty">
      <p className="pp-name">{title}</p>
      <p className="pp-muted">{body}</p>
      {children && <div className="pp-actions">{children}</div>}
    </div>
  );
}
