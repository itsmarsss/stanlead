"use client";
// The lab's one screen. State comes from the real client reducer (app/state.ts) fed by the same
// streams, plus the server snapshot (GET /api/run/:id) for what events don't carry: rejected
// links, places, known names. Every call goes through lib/client/api.ts or streamEvents.
import { useEffect, useReducer, useRef, useState } from "react";
import { initial, msgKey, reducer } from "@/app/state";
import { makeApi, type Api, type CardLinks, type KnowBody, type OnEvent } from "@/lib/client/api";
import { streamEvents } from "@/lib/client/sse";
import { domainOf, edgesBetween } from "@/lib/client/labels";
import type { RunEvent } from "@/lib/events";
import { RunRequest } from "@/lib/schemas";
import type { Edge, PublicCard, RunSnapshot } from "@/lib/types";
import { parseLinks, runBody, summarize, type RunForm } from "./format";
import { People } from "./People";

type Tab = "research" | "paths" | "snapshot" | "doctor" | "people";
const TABS: Tab[] = ["research", "paths", "snapshot", "doctor", "people"];
type CardView = { links: CardLinks; target?: PublicCard; bridge?: PublicCard; error?: string };

const TERMINAL: RunEvent["type"][] = ["research.done", "run.completed"];
const FEED_MAX = 3000;
const btnBase = "rounded border border-gray-400 px-2 py-1 text-sm disabled:opacity-40";
const btn = `${btnBase} bg-white hover:bg-gray-100`;
const btnOn = `${btnBase} bg-gray-800 text-white`;
const box = "rounded border border-gray-300 bg-white p-2";
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function Src({ url }: { url?: string }) {
  if (!url) return null;
  return <a href={url} target="_blank" rel="noreferrer" className="rounded bg-gray-100 px-1 text-xs text-blue-700 underline">{domainOf(url) ?? url}</a>;
}

function Receipt({ e }: { e: Edge }) {
  return (
    <div className="text-xs">
      <b>{e.relation}</b> {e.from} → {e.to} <Src url={e.evidenceUrl} /> <span className="text-gray-500">{e.evidenceVia} · conf {e.confidence.toFixed(2)}</span>
      {e.authorMatch && <span className="ml-1 rounded bg-yellow-100 px-1">authorMatch: {e.authorMatch}</span>}
      <div className="italic text-gray-700">&ldquo;{e.displayQuote ?? e.evidenceQuote}&rdquo;</div>
    </div>
  );
}

// Test profiles for the form, passed in by the page from dev/lab-profiles.local.json (gitignored):
// real people's details never live in the repo. The generic one is the fallback.
export type LabProfile = { label: string; goal: string; links: string; name: string; about: string; knows: string };
export const GENERIC_PROFILE: LabProfile = {
  label: "Example student",
  goal: "Get a 20-minute chat with a product manager at Shopify about breaking into PM",
  links: "https://github.com/yourname",
  name: "Alex Chen",
  about: "CS student",
  knows: "",
};

export function Lab({ profiles: fromFile }: { profiles?: Record<string, LabProfile> }) {
  const PROFILES: Record<string, LabProfile> = fromFile && Object.keys(fromFile).length ? fromFile : { generic: GENERIC_PROFILE };
  const first = Object.values(PROFILES)[0];
  const [form, setForm] = useState<RunForm>({ goal: "", links: "", name: "", about: "", knows: "", live: true });
  const [mock, setMock] = useState(false);
  const [loadId, setLoadId] = useState("");
  const [s, dispatch] = useReducer(reducer, initial);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [snap, setSnap] = useState<RunSnapshot | null>(null);
  const [tab, setTab] = useState<Tab>("research");
  const [showDebug, setShowDebug] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState<string>();
  const [streaming, setStreaming] = useState(false);
  const [cards, setCards] = useState<Record<string, CardView>>({});
  const [health, setHealth] = useState<string>();
  const runId = useRef<string | undefined>(undefined);
  const seq = useRef(-1);
  const ctl = useRef<AbortController | null>(null);

  // ?mock=1 ticks Mock, ?run=<id> fills the id; with &go=1 either one starts at once.
  const [go, setGo] = useState<"start" | "load">();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("mock") === "1") setMock(true);
    if (q.get("run")) setLoadId(q.get("run")!);
    if (q.get("go") === "1") setGo(q.get("mock") === "1" ? "start" : q.get("run") ? "load" : undefined);
    // #people (or any tab name) opens that tab.
    const h = window.location.hash.slice(1) as Tab;
    if (TABS.includes(h)) setTab(h);
  }, []);

  const pickTab = (t: Tab) => { setTab(t); window.history.replaceState(null, "", `#${t}`); };

  const api = (): Api => makeApi({ mock, speed: mock ? 0.2 : undefined });

  const refreshSnap = async () => {
    if (mock || !runId.current) return;
    try { setSnap(await api().getRun(runId.current)); } catch (err) { setError(`snapshot: ${errText(err)}`); }
  };

  // While a real stream runs, re-read the snapshot every 4 s for the server-only fields.
  useEffect(() => {
    if (!streaming || mock) return;
    const id = setInterval(() => void refreshSnap(), 4000);
    return () => clearInterval(id);
  });

  const on: OnEvent = e => {
    if (e.seq > seq.current) seq.current = e.seq;
    if (e.type === "run.started") runId.current = e.runId;
    setEvents(list => [...list, e].slice(-FEED_MAX));
    dispatch({ type: "event", event: e });
  };

  // One stream to its end, then a final snapshot read. Re-attaches up to 3 times from the last
  // seq when it drops before a terminal event, like the real client.
  async function follow(open: (on: OnEvent, signal: AbortSignal) => Promise<void>, label: string) {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setStreaming(true); setStatus(`${label}…`); setError(undefined);
    let ended = false;
    const watch: OnEvent = e => { if (TERMINAL.includes(e.type) || (e.type === "error" && !e.recoverable)) ended = true; on(e); };
    try {
      await open(watch, c.signal);
      for (let i = 0; i < 3 && !ended && !c.signal.aborted && !mock && runId.current; i++) {
        setStatus(`${label}: re-attaching (${i + 1}/3)`);
        await new Promise(r => setTimeout(r, 1000));
        await api().attach(runId.current, seq.current, watch, c.signal).catch(() => {});
      }
      setStatus(ended ? `${label}: done` : `${label}: stream ended`);
    } catch (err) {
      if (!c.signal.aborted) { setError(`${label}: ${errText(err)}`); setStatus(`${label}: failed`); }
    } finally {
      if (ctl.current === c) setStreaming(false);
      await refreshSnap();
    }
  }

  const reset = () => {
    ctl.current?.abort();
    runId.current = undefined; seq.current = -1;
    setEvents([]); setSnap(null); setCards({}); setError(undefined);
  };

  const start = () => {
    const body = runBody(form);
    if (!mock) {
      const ok = RunRequest.safeParse(body);
      if (!ok.success) return setError(ok.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; "));
    }
    reset();
    dispatch({ type: "submit", profile: { name: body.profile.name ?? "", about: body.profile.about, links: body.profile.links }, goal: body.goal });
    setTab("research");
    // The real client's startRun has no `knows`, so the body goes through streamEvents directly.
    void follow((cb, signal) => (mock
      ? api().startRun({ name: "", links: [] }, "", "auto", cb, signal)
      : streamEvents("/api/run", body, cb, signal)), "phase 1");
  };

  const load = async () => {
    const id = loadId.trim();
    if (!id) return;
    reset();
    try {
      const snapshot = await api().getRun(id);
      runId.current = id;
      dispatch({ type: "hydrate", snapshot });
      setSnap(snapshot);
      setTab(snapshot.paths ? "paths" : "research");
      void follow((cb, signal) => api().attach(id, -1, cb, signal), "load");
    } catch (err) { setError(`load: ${errText(err)}`); }
  };

  const findPaths = () => {
    if (!runId.current) return setError("No run yet");
    dispatch({ type: "findPaths" });
    setTab("paths");
    void follow((cb, signal) => api().findPaths(runId.current!, s.focusD, cb, signal), "phase 2");
  };

  const know = async (personId: string, body: KnowBody) => {
    if (!runId.current) return;
    if ("closeness" in body) dispatch({ type: "know", know: { personId, closeness: body.closeness, at: Date.now() } });
    else if ("remove" in body) dispatch({ type: "unknow", personId });
    else dispatch({ type: "dismiss", personId });
    try { await api().know(runId.current, body); await refreshSnap(); } catch (err) { setError(`know: ${errText(err)}`); }
  };

  const setStyle = async (pathId: string, style: "mine" | "generic") => {
    dispatch({ type: "setStyle", style });
    if (style !== "generic" || messages[msgKey(pathId, "generic")] || !runId.current || mock) return;
    try { dispatch({ type: "messages", pathId, messages: await api().regenerate(runId.current, pathId, { style }) }); }
    catch (err) { setError(`messages: ${errText(err)}`); }
  };

  const createCard = async (pathId: string) => {
    if (!runId.current) return;
    try {
      const a = api();
      const links = await a.createCard(runId.current, pathId);
      const k = new URL(links.bridgeUrl, window.location.origin).searchParams.get("k") ?? undefined;
      const [target, bridge] = await Promise.all([a.getCard(links.id), k ? a.getCard(links.id, k) : Promise.resolve(undefined)]);
      setCards(c => ({ ...c, [pathId]: { links, target, bridge } }));
    } catch (err) { setCards(c => ({ ...c, [pathId]: { links: { id: "?", bridgeUrl: "", targetUrl: "" }, error: errText(err) } })); }
  };

  const checkHealth = async () => {
    try { setHealth(JSON.stringify(await (await fetch("/api/health")).json(), null, 2)); } catch (err) { setHealth(errText(err)); }
  };

  useEffect(() => {
    if (!go) return;
    setGo(undefined);
    if (go === "start") start(); else void load();
  });

  // Server fields win where they exist; events fill in while the snapshot lags.
  // Taps: the snapshot (re-read right after each know call) also holds the server's own taps
  // from `knows`; mock mode has only the local ones.
  const knows = !mock && snap ? snap.knows : s.knows;
  const messages = { ...(snap?.messages ?? {}), ...s.messages };
  const edges = s.edges;
  const given = new Set((snap?.knowsGiven ?? []).map(k => k.name.toLowerCase()));
  const shared = [
    ...(snap?.places?.shared ?? []),
    ...events.flatMap(e => (e.type === "place.shared" && !snap?.places?.shared.some(p => p.personId === e.personId && p.place.name === e.place.name)
      ? [{ personId: e.personId, place: e.place, aQuote: e.aQuote, theirQuote: e.theirQuote, urls: e.urls }] : [])),
  ];
  const memoryEdges = Object.values(edges).filter(e => e.evidenceVia === "memory");
  const messageNotes = events.flatMap(e => (e.type === "debug" && e.kind === "messages" && e.detail.note ? [`${e.detail.tag}: ${e.detail.note}`] : []));
  const feed = showDebug ? events : events.filter(e => e.type !== "debug");
  const snapshotText = JSON.stringify(snap ?? { note: "reduced client state (no server snapshot)", ...s, feed: undefined }, null, 2);
  const name = (id: string) => s.people[id]?.name ?? (id === "a" ? "You" : id);

  const knowControls = (pid: string) => (
    <span className="ml-1 inline-flex gap-1">
      <button className={btn} onClick={() => know(pid, { personId: pid, closeness: 3 })}>Know well</button>
      <button className={btn} onClick={() => know(pid, { personId: pid, closeness: 2 })}>Know a bit</button>
      <button className={btn} disabled={!knows[pid]} onClick={() => know(pid, { personId: pid, remove: true })}>Untap</button>
    </span>
  );
  const labels = (pid: string) => (
    <>
      {knows[pid] && <span className="ml-1 rounded bg-green-100 px-1 text-xs">tapped {knows[pid].closeness}{knows[pid].voiceNote ? ` · “${knows[pid].voiceNote}”` : ""}</span>}
      {s.suggested[pid] && !s.dismissed[pid] && (
        <span className="ml-1 rounded bg-blue-100 px-1 text-xs">we think you know them
          <button className="ml-1 underline" onClick={() => know(pid, { personId: pid, dismiss: true })}>dismiss</button></span>)}
      {(given.has(name(pid).toLowerCase()) || memoryEdges.some(e => e.from === pid || e.to === pid)) &&
        <span className="ml-1 rounded bg-purple-100 px-1 text-xs">you told StanLead</span>}
    </>
  );

  return (
    <main className="min-h-screen bg-gray-50 p-3 font-mono text-sm text-gray-900">
      <header className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold">StanLead lab</h1>
        <span>status: <b>{status}</b>{runId.current && <> · run <code>{runId.current}</code></>}{s.replay && " (replay)"}</span>
        <a href="/dev/phone" className="text-blue-700 underline">Text StanLead (/dev/phone)</a>
        {error && <span className="text-red-700">error: {error}</span>}
      </header>

      <section className={`${box} mb-2 flex flex-wrap items-center gap-2`}>
        <label htmlFor="lab-profile">Profile</label>
        <select id="lab-profile" defaultValue="" className="border p-1"
          onChange={e => { const p = PROFILES[e.target.value]; if (p) setForm({ ...form, goal: p.goal, links: p.links, name: p.name, about: p.about, knows: p.knows }); }}>
          <option value="" disabled>Choose a profile…</option>
          {Object.entries(PROFILES).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
        </select>
        <button className={btn} onClick={() => { const p = first; setForm({ ...form, goal: p.goal, links: p.links, name: p.name, about: p.about, knows: p.knows }); }}>Default</button>
        <button className={btn} onClick={() => setForm({ ...form, goal: "", links: "", name: "", about: "", knows: "" })}>Clear</button>
      </section>

      <section className={`${box} mb-2 grid gap-2 lg:grid-cols-[2fr_1fr_1fr_1fr]`}>
        <label className="flex flex-col">goal
          <textarea rows={3} value={form.goal} onChange={e => setForm({ ...form, goal: e.target.value })} className="border p-1" />
        </label>
        <label className="flex flex-col">links (one per line)
          <textarea rows={3} value={form.links} onChange={e => setForm({ ...form, links: e.target.value })} className="border p-1" />
        </label>
        <div className="flex flex-col gap-1">
          <label className="flex flex-col">name (optional)<input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className="border p-1" /></label>
          <label className="flex flex-col">about (optional)<input value={form.about} onChange={e => setForm({ ...form, about: e.target.value })} className="border p-1" /></label>
        </div>
        <label className="flex flex-col">people you know (Name[:3])
          <textarea rows={3} value={form.knows} onChange={e => setForm({ ...form, knows: e.target.value })} className="border p-1" />
        </label>
        <div className="flex flex-wrap items-center gap-3 lg:col-span-4">
          <label><input type="checkbox" checked={form.live} onChange={e => setForm({ ...form, live: e.target.checked })} /> Live (off = replay if cached)</label>
          <label><input type="checkbox" checked={mock} onChange={e => setMock(e.target.checked)} /> Mock (recorded fixture, no keys)</label>
          <button className={btn} onClick={start}>Start</button>
          <input placeholder="run id" value={loadId} onChange={e => setLoadId(e.target.value)} className="border p-1" />
          <button className={btn} onClick={load} disabled={mock}>Load run by id</button>
          <button className={btn} onClick={() => { ctl.current?.abort(); setStatus("stopped"); }} disabled={!streaming}>Stop stream</button>
          <button className={btn} onClick={findPaths} disabled={!runId.current}>Find my path</button>
        </div>
      </section>

      <nav className="mb-2 flex gap-1">
        {TABS.map(t => (
          <button key={t} className={tab === t ? btnOn : btn} onClick={() => pickTab(t)}>{t}</button>
        ))}
      </nav>

      {tab === "research" && (
        <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className={box}>
            <div className="mb-1 flex items-center justify-between"><b>events ({events.length})</b>
              <label className="text-xs"><input type="checkbox" checked={showDebug} onChange={e => setShowDebug(e.target.checked)} /> show debug</label></div>
            <div className="max-h-[70vh] overflow-y-auto text-xs">
              {feed.map(e => (
                <div key={`${e.seq}-${e.type}`} className={`border-b border-gray-100 py-0.5 ${e.type === "error" ? "text-red-700" : e.type === "debug" ? "text-gray-500" : ""}`}>
                  <span className="text-gray-400">{e.seq} {(e.t / 1000).toFixed(1)}s</span> <b>{e.type}</b> {summarize(e)}
                </div>
              ))}
            </div>
          </section>

          <section className={`${box} max-h-[78vh] overflow-y-auto`}>
            <b>targets ({s.targets.length})</b>
            {s.targets.map(t => {
              const dId = t.person.id;
              const near = s.near[dId] ?? [];
              return (
                <div key={dId} className="mt-2 border-t pt-2">
                  <div>
                    <b>{t.person.name}</b>{t.person.org && ` @ ${t.person.org}`} · fit {t.fit.toFixed(2)}{t.named && " · named"}
                    {t.weak && <span className="ml-1 rounded bg-orange-100 px-1 text-xs">weak</span>}
                    {t.stale && <span className="ml-1 rounded bg-red-100 px-1 text-xs">stale ({t.stale.kind}): {t.stale.reason} <Src url={t.stale.hookUrl} /></span>}
                    {labels(dId)}{knowControls(dId)}
                  </div>
                  <div className="text-xs text-gray-700">{t.fitReason} <Src url={t.sourceUrl} /></div>
                  <div className="mt-1 text-xs"><i>orbit: {near.filter(n => n.ring === "linked").length} linked · {near.filter(n => n.ring === "org").length} org</i></div>
                  {near.map(n => {
                    const p = s.people[n.personId];
                    if (!p) return null;
                    const es = edgesBetween(edges, p.id, dId);
                    return (
                      <div key={n.personId} className="ml-2 mt-1 border-l-2 border-gray-200 pl-2">
                        <div><span className="text-gray-500">[{n.ring}]</span> <b>{p.name}</b>{p.headline && <span className="text-xs text-gray-600"> · {p.headline}</span>}{labels(p.id)}{knowControls(p.id)}</div>
                        {es.map(e => <Receipt key={e.id} e={e} />)}
                        {n.ring === "org" && p.orgEvidence && (
                          <div className="text-xs">org {p.org}: <Src url={p.orgEvidence.url} />{p.orgEvidence.via && ` (${p.orgEvidence.via})`} <i>&ldquo;{p.orgEvidence.quote}&rdquo;</i></div>)}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </section>

          <section className={`${box} max-h-[78vh] space-y-3 overflow-y-auto`}>
            <div><b>stats</b>{s.researchDone && " (research done)"}
              <div>pages {s.stats?.pagesRead ?? 0} · verified {s.stats?.edgesVerified ?? 0} · rejected {s.stats?.edgesRejected ?? 0} · people {s.stats?.people ?? 0}</div></div>
            <div><b>steps</b>
              {Object.entries(s.steps).map(([id, st]) => <div key={id} className="text-xs">{id}: {st.status}{st.ms !== undefined && ` ${st.ms} ms`}</div>)}</div>
            <div><b>progress</b>
              <div className="max-h-48 overflow-y-auto text-xs">{s.feed.map(l => <div key={`${l.seq}-${l.message}`} className={l.kind === "warn" ? "text-red-700" : ""}>{l.step}: {l.message} {l.url && <Src url={l.url} />}</div>)}</div></div>
            <div><b>rejected ({snap?.rejected.length ?? "snapshot only"})</b>
              <div className="max-h-48 overflow-y-auto text-xs">{snap?.rejected.map((r, i) => <div key={i}><b>{r.reason}</b> {r.from} → {r.to} <Src url={r.url} /> <i>{r.quote.slice(0, 100)}</i></div>)}</div></div>
            <div><b>shared places ({shared.length})</b>
              {shared.map((p, i) => <div key={i} className="text-xs">{name(p.personId)}: {p.place.name} ({p.place.type}) {p.urls.map(u => <Src key={u} url={u} />)}<div className="italic">A: &ldquo;{p.aQuote}&rdquo; · them: &ldquo;{p.theirQuote}&rdquo;</div></div>)}
              {Object.entries(snap?.places?.found ?? {}).map(([pid, list]) => <div key={pid} className="text-xs text-gray-600">{name(pid)} places: {list.map(p => p.name).join(", ")}</div>)}</div>
            <div><b>memory / known names</b>
              <div className="text-xs">given: {(snap?.knowsGiven ?? []).map(k => `${k.name}${k.closeness ? `:${k.closeness}` : ""}`).join(", ") || "none"}</div>
              <div className="text-xs">unmatched: {(snap?.knowsUnmatched ?? []).join(", ") || "none"}</div>
              <div className="text-xs">suggested: {Object.keys(s.suggested).map(name).join(", ") || "none"}</div>
              {memoryEdges.map(e => <Receipt key={e.id} e={e} />)}</div>
          </section>
        </div>
      )}

      {tab === "paths" && (
        <section className={`${box} space-y-3`}>
          <div className="flex items-center gap-2"><button className={btn} onClick={findPaths} disabled={!runId.current}>Find my path</button>
            {s.ranking && <span>ranking…</span>}{snap?.partial && <span className="text-red-700">partial: {snap.partial.step}: {snap.partial.message}</span>}</div>
          {s.paths.map((p, i) => {
            const m = messages[msgKey(p.id, s.style)];
            const card = cards[p.id];
            return (
              <div key={p.id} className="border-t pt-2">
                <div><b>#{i + 1} {p.kind}</b> score {p.score.toFixed(3)} · fit {p.fit.toFixed(2)} · links [{p.linkStrengths.map(x => x.toFixed(2)).join(", ")}] {p.flags.length > 0 && `· ${p.flags.join(", ")}`} <span className="text-gray-400">{p.id}</span></div>
                <div>hops: {p.nodes.map(name).join(" → ")}</div>
                <div className="text-xs">weakest: {p.weakest.label}</div>
                {p.edges.map(e => <Receipt key={e.id} e={e} />)}
                {p.orgEvidence && <div className="text-xs">org evidence <Src url={p.orgEvidence.url} /> <i>&ldquo;{p.orgEvidence.quote}&rdquo;</i></div>}
                <div className="mt-1"><b>why:</b> {p.why}</div>
                <div className="mt-1 flex gap-1">
                  <button className={s.style === "mine" ? btnOn : btn} onClick={() => setStyle(p.id, "mine")}>Your voice</button>
                  <button className={s.style === "generic" ? btnOn : btn} onClick={() => setStyle(p.id, "generic")}>Generic</button>
                </div>
                {m ? (
                  <div className="mt-1 space-y-1 text-xs">
                    {m.subjectLine && <div><b>subject:</b> {m.subjectLine}</div>}
                    {m.toB && <div><b>to B:</b><pre className="whitespace-pre-wrap">{m.toB}</pre></div>}
                    {m.forwardable && <div><b>forwardable:</b><pre className="whitespace-pre-wrap">{m.forwardable}</pre></div>}
                    <div><b>to D:</b><pre className="whitespace-pre-wrap">{m.toD}</pre></div>
                    <div><b>talking points with B:</b> {m.talkingPoints.withB.join(" · ") || "none"}</div>
                    <div><b>with D:</b> {m.talkingPoints.withD.map((t, j) => <span key={j}>{t.point} <Src url={t.url ?? undefined} />{" · "}</span>)}</div>
                    {"flagged" in m && Array.isArray(m.flagged) && m.flagged.length > 0 && <div className="text-orange-700">lint flagged: {m.flagged.join(", ")}</div>}
                  </div>
                ) : <div className="text-xs text-gray-500">no {s.style} messages yet</div>}
                <div className="mt-1"><button className={btn} onClick={() => createCard(p.id)}>Create Path Card</button></div>
                {card && (
                  <div className="mt-1 text-xs">
                    {card.error ? <span className="text-red-700">card: {card.error}</span> : <>
                      <a className="text-blue-700 underline" href={card.links.targetUrl} target="_blank" rel="noreferrer">target view {card.links.targetUrl}</a>{" · "}
                      <a className="text-blue-700 underline" href={card.links.bridgeUrl} target="_blank" rel="noreferrer">friend's view {card.links.bridgeUrl}</a>
                      <pre className="mt-1 max-h-96 overflow-auto bg-gray-100 p-1">{JSON.stringify({ links: card.links, target: card.target, bridge: card.bridge }, null, 2)}</pre></>}
                  </div>)}
              </div>
            );
          })}
          {messageNotes.length > 0 && <div><b>message notes (lint / voice)</b>{messageNotes.map((n, i) => <div key={i} className="text-xs">{n}</div>)}</div>}
          {s.fallback && (
            <div className="border-t pt-2"><b>earn-a-link plan for {name(s.fallback.dId)}</b>
              {s.fallback.note && <div className="italic">{s.fallback.note}</div>}
              {s.fallback.steps.map((st, i) => <div key={i} className="text-xs">{i + 1}. {st.action} ({st.where}) <Src url={st.url} /> · {st.why}</div>)}</div>)}
          {!s.paths.length && !s.fallback && <div className="text-gray-500">No paths yet. Tap people, then Find my path.</div>}
        </section>
      )}

      {tab === "snapshot" && (
        <section className={box}>
          <div className="mb-1 flex gap-2"><b>{snap ? `GET /api/run/${snap.id}` : "reduced client state"}</b>
            <button className={btn} onClick={() => void refreshSnap()} disabled={mock || !runId.current}>Refresh</button>
            <button className={btn} onClick={() => void navigator.clipboard.writeText(snapshotText)}>Copy</button></div>
          <pre className="max-h-[75vh] overflow-auto bg-gray-100 p-2 text-xs">{snapshotText}</pre>
        </section>
      )}

      {tab === "people" && (
        <People defaultOwner={parseLinks(form.links)[0] ?? first.links} run={{ knows, people: s.people, targets: s.targets }} />
      )}

      {tab === "doctor" && (
        <section className={`${box} space-y-2`}>
          <div>There is no doctor route. Run it in the repo:</div>
          <pre className="bg-gray-100 p-2">npm run doctor</pre>
          <div>It prints a PASS/WARN/FAIL table (env names, database, pinned runs, search and model calls). Names only, never values.</div>
          <button className={btn} onClick={checkHealth}>GET /api/health</button>
          {health && <pre className="bg-gray-100 p-2 text-xs">{health}</pre>}
        </section>
      )}
    </main>
  );
}
