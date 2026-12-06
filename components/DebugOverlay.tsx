"use client";
// Debug overlay (#32, 06 § Components): `d` on any screen shows the run id, the replay flag, step
// timings, tokens per model, the cache-hit rate and the rejected edges. The server's numbers come
// from GET /api/run/:id, so "was that run real?" is answered by the stored run, not the UI.
import { useEffect, useState } from "react";
import type { UIState } from "@/app/state";
import type { RunSnapshot } from "@/lib/types";
import { makeApi } from "@/lib/client/api";
import { cacheRate, fmtMs, isToggleKey, stepRows, tokenTotals } from "@/lib/client/debug";

const DEBUG_CAP = 500;   // app/state.ts keeps the last 500 debug events

export type Server = { snap?: RunSnapshot; error?: string; loading?: boolean };

export function DebugOverlay({ state }: { state: UIState }) {
  const [open, setOpen] = useState(false);
  const [server, setServer] = useState<Server>({});
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isToggleKey(e, e.target as HTMLElement | null)) return;
      e.preventDefault();
      setOpen(o => !o);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const runId = state.runId;
  useEffect(() => {
    if (!open || !runId || state.mock) return setServer({});
    let live = true;
    setServer(s => ({ ...s, loading: true }));
    makeApi({ mock: false }).getRun(runId)
      .then(snap => { if (live) setServer({ snap }); })
      .catch(err => { if (live) setServer({ error: err instanceof Error ? err.message : String(err) }); });
    return () => { live = false; };
  }, [open, runId, state.mock, nonce]);

  if (!open) return null;
  return <DebugPanel state={state} server={server} onRefresh={() => setNonce(n => n + 1)} onClose={() => setOpen(false)} />;
}

export function DebugPanel({ state, server, onRefresh, onClose }: { state: UIState; server: Server; onRefresh: () => void; onClose: () => void }) {
  const runId = state.runId;
  const snap = server.snap;
  const steps = stepRows(state.steps, snap?.stepTimings);
  const tokens = tokenTotals(state.debug);
  const cache = cacheRate(state.debug);
  const replay = snap ? !!snap.sourceRunId : state.replay;

  return (
    <aside aria-label="Debug overlay"
      className="fixed right-3 top-3 z-50 max-h-[90vh] w-[min(560px,calc(100vw-1.5rem))] overflow-auto rounded-2xl bg-ink p-4 font-mono text-xs text-white/90 shadow-lift [&_.text-muted]:text-white/55 [&_.text-warn]:text-amber-300">
      <header className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold">Debug · press d to close</span>
        <span className="flex gap-2">
          {runId && !state.mock && <button type="button" className="underline" onClick={onRefresh}>refresh</button>}
          <button type="button" className="underline" onClick={onClose}>close</button>
        </span>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-muted">run</dt><dd>{runId ?? "–"}{state.mock ? " (mock stream, not stored)" : ""}</dd>
        <dt className="text-muted">replay</dt>
        <dd>{`replay: ${replay}`}{snap?.sourceRunId ? ` (source ${snap.sourceRunId})` : ""}{snap && state.replay !== replay ? ` · stream said ${state.replay}` : ""}</dd>
        <dt className="text-muted">status</dt><dd>{snap?.status ?? state.screen}</dd>
        {snap && <><dt className="text-muted">stats</dt>
          <dd>{`${snap.stats.pagesRead} pages · ${snap.stats.edgesVerified} verified · ${snap.stats.edgesRejected} rejected · ${snap.stats.people} people · ${fmtMs(snap.stats.ms)}`}</dd></>}
        <dt className="text-muted">cache</dt>
        <dd>{cache.rate === undefined ? "no debug events" : `${Math.round(cache.rate * 100)}% hits (${cache.hits}/${cache.total})`}
          {state.debug.length >= DEBUG_CAP ? ` · last ${DEBUG_CAP} calls only` : ""}</dd>
      </dl>
      {server.loading && <p className="mt-1 text-muted">loading GET /api/run/{runId}…</p>}
      {server.error && <p className="mt-1 text-warn">GET /api/run/{runId}: {server.error}</p>}
      {replay && <p className="mt-1 text-muted">Replays don&apos;t re-emit debug events: tokens and cache are empty.</p>}

      <h3 className="mt-3 font-semibold">Steps</h3>
      <table className="w-full [&_td]:pr-3 [&_th]:pr-3">
        <thead className="text-left text-muted"><tr><th>step</th><th>stream</th><th>server</th></tr></thead>
        <tbody>
          {steps.map(r => (
            <tr key={r.step}><td>{r.step}{r.status === "partial" ? " (partial)" : ""}</td><td>{r.status === "running" ? "running" : fmtMs(r.streamMs)}</td><td>{fmtMs(r.serverMs)}</td></tr>
          ))}
          {!steps.length && <tr><td colSpan={3} className="text-muted">no steps yet</td></tr>}
        </tbody>
      </table>

      <h3 className="mt-3 font-semibold">Tokens by model (tier)</h3>
      <table className="w-full [&_td]:pr-3 [&_th]:pr-3">
        <thead className="text-left text-muted"><tr><th>model</th><th>calls</th><th>cached</th><th>in</th><th>out</th></tr></thead>
        <tbody>
          {tokens.map(t => (
            <tr key={t.model}><td className="break-all">{t.model}</td><td>{t.calls}</td><td>{t.cached}</td><td>{t.inTok}</td><td>{t.outTok}</td></tr>
          ))}
          {!tokens.length && <tr><td colSpan={5} className="text-muted">no llm calls seen</td></tr>}
        </tbody>
      </table>

      <h3 className="mt-3 font-semibold">Rejected edges{snap ? ` (${snap.rejected.length})` : ""}</h3>
      {!snap ? <p className="text-muted">{state.mock ? "not recorded in mock mode" : runId ? "–" : "no run yet"}</p> : (
        <table className="w-full [&_td]:pr-3 [&_th]:pr-3">
          <thead className="text-left text-muted"><tr><th>reason</th><th>from → to</th><th>quote</th></tr></thead>
          <tbody>
            {snap.rejected.map((r, i) => (
              <tr key={i} className="align-top">
                <td>{r.reason}</td>
                <td>{`${snap.people[r.from]?.name ?? r.from} → ${snap.people[r.to]?.name ?? r.to}`}</td>
                <td><a href={r.url} target="_blank" rel="noreferrer" className="underline" title={r.url}>“{r.quote.slice(0, 80)}{r.quote.length > 80 ? "…" : ""}”</a></td>
              </tr>
            ))}
            {!snap.rejected.length && <tr><td colSpan={3} className="text-muted">none</td></tr>}
          </tbody>
        </table>
      )}
    </aside>
  );
}
