"use client";
// The lab's People tab: the personal CRM (dev/docs/08-personal-crm.md § 3, § 9) against
// /api/crm/*. A 404 from the list means the routes haven't landed yet, and says so.
import { useEffect, useRef, useState } from "react";
import type { Know, Person, Target } from "@/lib/types";
import { allNudges, fmtDate, parseFrame, seedFromRun, sortPeople, summary, type Closeness, type CrmPerson, type SaveBody } from "./crm";

const btnBase = "rounded border border-gray-400 px-2 py-1 text-sm disabled:opacity-40";
const btn = `${btnBase} bg-white hover:bg-gray-100`;
const btnRed = `${btnBase} bg-red-600 text-white`;
const box = "rounded border border-gray-300 bg-white p-2";
const CLOSE: Record<Closeness, string> = { 3: "know well", 2: "know a bit", 1: "met once" };
const PILL: Record<Closeness, string> = { 3: "bg-green-200", 2: "bg-green-100", 1: "bg-gray-100" };
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Load = { state: "loading" } | { state: "missing" } | { state: "error"; message: string } | { state: "ok"; people: CrmPerson[] };
type Run = { knows: Record<string, Know>; people: Record<string, Person>; targets: Target[] };

async function call(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try { msg = ((await res.json()) as { error?: string }).error ?? msg; } catch {}
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return res.json().catch(() => ({}));
}
const postJson = (url: string, body: unknown, signal?: AbortSignal) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

export function People({ defaultOwner, run }: { defaultOwner: string; run: Run }) {
  const [ownerEdit, setOwnerEdit] = useState<string>();
  const owner = (ownerEdit ?? defaultOwner).trim();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [forgetting, setForgetting] = useState<string>();   // a personKey, or "*" for everyone
  const [msg, setMsg] = useState<string>();
  const [add, setAdd] = useState({ name: "", url: "", org: "", closeness: "2", wantToMeet: false });
  const [log, setLog] = useState<string[]>([]);
  const [scouting, setScouting] = useState(false);
  const scoutCtl = useRef<AbortController | null>(null);

  const q = (extra = "") => `owner=${encodeURIComponent(owner)}${extra}`;

  const refresh = async () => {
    if (!owner) return setLoad({ state: "error", message: "Set an owner first" });
    try {
      const r = (await call(`/api/crm/people?${q()}`)) as { people: CrmPerson[] };
      setLoad({ state: "ok", people: r.people ?? [] });
    } catch (err) {
      setLoad((err as { status?: number }).status === 404 ? { state: "missing" } : { state: "error", message: errText(err) });
    }
  };
  useEffect(() => { void refresh(); }, [owner]);

  const save = (body: SaveBody) => call("/api/crm/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const addPerson = async () => {
    if (!add.name.trim() || !add.url.trim()) return setMsg("Name and url are required");
    try {
      await save({
        owner, person: { name: add.name.trim(), url: add.url.trim(), ...(add.org.trim() ? { org: add.org.trim() } : {}) },
        ...(add.closeness ? { closeness: Number(add.closeness) as Closeness } : {}), wantToMeet: add.wantToMeet,
      });
      setMsg(`Saved ${add.name.trim()}`);
      setAdd({ name: "", url: "", org: "", closeness: "2", wantToMeet: false });
      await refresh();
    } catch (err) { setMsg(`save: ${errText(err)}`); }
  };

  const seed = async () => {
    const bodies = seedFromRun(owner, run);
    if (!bodies.length) return setMsg("Nothing to seed: start a run and tap people first (targets count too)");
    let ok = 0; const failed: string[] = [];
    for (const b of bodies) {
      try { await save(b); ok++; } catch (err) { failed.push(`${b.person.name}: ${errText(err)}`); }
    }
    setMsg(`Seeded ${ok}/${bodies.length} from this run${failed.length ? ` · failed: ${failed.join("; ")}` : ""}`);
    await refresh();
  };

  const forget = async (key: string) => {
    try {
      await call(key === "*" ? `/api/crm/people?${q("&all=1")}` : `/api/crm/people/${encodeURIComponent(key)}?${q()}`, { method: "DELETE" });
      setMsg(key === "*" ? "Forgot everyone" : "Forgotten");
    } catch (err) { setMsg(`forget: ${errText(err)}`); }
    setForgetting(undefined);
    await refresh();
  };

  const scout = async () => {
    scoutCtl.current?.abort();
    const c = new AbortController();
    scoutCtl.current = c;
    setScouting(true); setLog(["POST /api/crm/scout"]);
    const line = (s: string) => setLog(l => [...l, s].slice(-500));
    try {
      const res = await postJson("/api/crm/scout", { owner }, c.signal);
      if (!res.ok || !res.body) throw new Error(res.status === 404 ? "CRM API not available yet (404)" : `HTTP ${res.status}`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const f = parseFrame(buf.slice(0, i)); buf = buf.slice(i + 2);
          if (!f) continue;
          line(`${new Date().toLocaleTimeString()} ${f.type} ${typeof f.data === "string" ? f.data : JSON.stringify(f.data)}`);
          if (f.type === "scout.update" || f.type === "scout.nudge" || f.type === "scout.done") void refresh();
        }
      }
      line("stream ended");
    } catch (err) {
      line(c.signal.aborted ? "stopped" : `error: ${errText(err)}`);
    } finally {
      if (scoutCtl.current === c) setScouting(false);
    }
  };

  const people = load.state === "ok" ? sortPeople(load.people) : [];
  const sum = summary(people);
  const nudges = allNudges(people);
  const seedCount = seedFromRun(owner, run).length;

  return (
    <section className="space-y-2">
      <div className={`${box} flex flex-wrap items-center gap-2`}>
        <label htmlFor="crm-owner">owner</label>
        <input id="crm-owner" value={ownerEdit ?? defaultOwner} onChange={e => setOwnerEdit(e.target.value)} className="w-80 border p-1" />
        {ownerEdit !== undefined && <button className={btn} onClick={() => setOwnerEdit(undefined)}>Use form link</button>}
        <span className="text-xs text-gray-600">this is your CRM key for the hackathon (issue #119): the form&apos;s first link, until there are accounts</span>
        <button className={btn} onClick={() => void refresh()}>Reload</button>
        {msg && <span className="text-xs text-blue-800">{msg}</span>}
      </div>

      {load.state === "missing" && (
        <div className="rounded border border-amber-400 bg-amber-50 p-3">
          <b>CRM API not available yet.</b> <code>GET /api/crm/people</code> returned 404: the routes (<code>/api/crm/people</code>, <code>/save</code>, <code>/scout</code>) haven&apos;t landed on this build. Everything below works once they do.
        </div>)}
      {load.state === "error" && <div className="rounded border border-red-400 bg-red-50 p-2 text-red-800">people: {load.message}</div>}

      <div className={`${box} flex flex-wrap gap-4`}>
        <span><b>{sum.people}</b> people</span>
        <span><b>{sum.knowWell}</b> know well</span>
        <span><b>{sum.wantToMeet}</b> want to meet</span>
        <span><b>{sum.nudges}</b> nudges</span>
        {load.state === "loading" && <span className="text-gray-500">loading…</span>}
      </div>

      <div className={box}>
        <b>nudges ({nudges.length})</b>
        {nudges.length === 0 && <div className="text-xs text-gray-500">None yet. Scout finds job changes and new posts.</div>}
        {nudges.map((n, i) => (
          <div key={i} className="text-xs">
            <span className={`rounded px-1 ${n.kind === "job_change" ? "bg-orange-100" : "bg-blue-100"}`}>{n.kind === "job_change" ? "job change" : "new post"}</span>{" "}
            <b>{n.name}</b>: {n.text} <a href={n.url} target="_blank" rel="noreferrer" className="text-blue-700 underline">{n.url}</a> <span className="text-gray-500">{fmtDate(n.at)}</span>
          </div>))}
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        <div className={`${box} space-y-1`}>
          <b>seed from this run</b>
          <div className="text-xs text-gray-700">Saves the current run&apos;s tapped people (with their closeness) and its targets (want to meet). {seedCount} ready.</div>
          <button className={btn} onClick={() => void seed()} disabled={!seedCount || !owner}>Seed from this run</button>
          <div className="text-xs text-gray-600">Start a run with my network: after seeding, start a new goal with the same first link and these people glow in the orbit before you tap (the run reads them from memory, D40).</div>
        </div>
        <div className={`${box} space-y-1`}>
          <b>add person</b>
          <div className="flex flex-wrap items-center gap-1">
            <input placeholder="name" value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} className="w-36 border p-1" />
            <input placeholder="url" value={add.url} onChange={e => setAdd({ ...add, url: e.target.value })} className="w-56 border p-1" />
            <input placeholder="org" value={add.org} onChange={e => setAdd({ ...add, org: e.target.value })} className="w-28 border p-1" />
            <select value={add.closeness} onChange={e => setAdd({ ...add, closeness: e.target.value })} className="border p-1">
              <option value="">closeness: none</option><option value="3">3 know well</option><option value="2">2 know a bit</option><option value="1">1 met once</option>
            </select>
            <label className="text-xs"><input type="checkbox" checked={add.wantToMeet} onChange={e => setAdd({ ...add, wantToMeet: e.target.checked })} /> want to meet</label>
            <button className={btn} onClick={() => void addPerson()} disabled={!owner}>Save</button>
          </div>
        </div>
      </div>

      <div className={box}>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <b>people ({people.length})</b>
          {forgetting === "*"
            ? <span className="text-xs">Forget everyone for this owner? <button className={btnRed} onClick={() => void forget("*")}>Yes, forget all</button> <button className={btn} onClick={() => setForgetting(undefined)}>Cancel</button></span>
            : <button className={btn} onClick={() => setForgetting("*")} disabled={!people.length}>Forget all</button>}
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b text-gray-600">
            <tr><th className="py-1">name</th><th>role / org</th><th>closeness</th><th>want to meet</th><th>source</th><th>last seen</th><th>tags</th><th /></tr>
          </thead>
          <tbody>
            {people.map(p => (
              <Row key={p.personKey} p={p} open={!!open[p.personKey]} toggle={() => setOpen(o => ({ ...o, [p.personKey]: !o[p.personKey] }))}
                confirming={forgetting === p.personKey} askForget={() => setForgetting(p.personKey)} cancel={() => setForgetting(undefined)} forget={() => void forget(p.personKey)} />
            ))}
            {!people.length && <tr><td colSpan={8} className="py-2 text-gray-500">No people yet. Seed from a run, add one, or save from the extension.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className={box}>
        <div className="mb-1 flex items-center gap-2">
          <b>scout</b>
          <button className={btn} onClick={() => void scout()} disabled={scouting || !owner}>Refresh from the open web</button>
          <button className={btn} onClick={() => scoutCtl.current?.abort()} disabled={!scouting}>Stop</button>
          {scouting && <span className="text-xs">scouting…</span>}
        </div>
        <div className="max-h-64 overflow-y-auto bg-gray-100 p-1 text-xs">
          {log.length ? log.map((l, i) => <div key={i} className={l.startsWith("error") ? "text-red-700" : ""}>{l}</div>) : <span className="text-gray-500">Scout events (scout.page, scout.update, scout.nudge, scout.done) stream here.</span>}
        </div>
      </div>
    </section>
  );
}

function Row({ p, open, toggle, confirming, askForget, cancel, forget }: {
  p: CrmPerson; open: boolean; toggle: () => void; confirming: boolean; askForget: () => void; cancel: () => void; forget: () => void;
}) {
  return (
    <>
      <tr className="cursor-pointer border-b border-gray-100 hover:bg-gray-50" onClick={toggle}>
        <td className="py-1"><span className="text-gray-400">{open ? "▾" : "▸"}</span> <b>{p.name}</b></td>
        <td>{[p.headline, p.org].filter(Boolean).join(" · ")}</td>
        <td>{p.closeness ? <span className={`rounded px-1 ${PILL[p.closeness]}`}>{p.closeness} {CLOSE[p.closeness]}</span> : <span className="text-gray-400">none</span>}</td>
        <td>{p.wantToMeet && <span className="rounded bg-purple-100 px-1">want to meet</span>}</td>
        <td>{p.source}</td>
        <td>{fmtDate(p.lastSeen)}</td>
        <td>{p.tags.map(t => <span key={t} className="mr-1 rounded bg-gray-100 px-1">{t}</span>)}</td>
        <td onClick={e => e.stopPropagation()}>
          {confirming
            ? <span>Forget {p.name}? <button className={btnRed} onClick={forget}>Forget</button> <button className={btn} onClick={cancel}>Cancel</button></span>
            : <button className={btn} onClick={askForget}>Forget</button>}
        </td>
      </tr>
      {open && (
        <tr className="border-b bg-gray-50">
          <td colSpan={8} className="space-y-1 p-2">
            {p.note && <div><b>note:</b> {p.note}</div>}
            <div><b>links:</b> {p.urls.map(u => <a key={u} href={u} target="_blank" rel="noreferrer" className="mr-2 text-blue-700 underline">{u}</a>)}{p.handles.length > 0 && ` · ${p.handles.join(", ")}`}</div>
            <div><b>first seen</b> {fmtDate(p.firstSeen)}</div>
            <div><b>evidence ({p.evidence.length})</b></div>
            {p.evidence.map((e, i) => (
              <div key={i} className="ml-2">
                <i>&ldquo;{e.quote}&rdquo;</i> <a href={e.url} target="_blank" rel="noreferrer" className="text-blue-700 underline">{e.url}</a> <span className="text-gray-500">via {e.via} · {fmtDate(e.at)}</span>
              </div>))}
            {p.nudges.map((n, i) => <div key={i} className="ml-2">nudge: {n.text} <a href={n.url} className="text-blue-700 underline">{n.url}</a> {fmtDate(n.at)}</div>)}
          </td>
        </tr>)}
    </>
  );
}
