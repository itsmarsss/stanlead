"use client";
// The app: one page, three screens (input → orbit → results) plus Error, chosen by the reducer
// in app/state.ts. Every side effect from dev/docs/06-frontend.md § Side effects lives here.
import { MOCK_INPUTS, type MockInputs } from "@/lib/client/mock-inputs";
import { ScreenFade } from "@/components/ScreenFade";
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { cardToLookUp, initial, msgKey, reducer } from "./state";
import type { MessageField } from "./state";
import { makeApi, knowBody } from "@/lib/client/api";
import type { Api, OnEvent } from "@/lib/client/api";
import type { RunEventType } from "@/lib/events";
import type { Connection, Know, Profile } from "@/lib/types";
import { InputScreen } from "@/components/screens/InputScreen";
import { OrbitScreen } from "@/components/screens/OrbitScreen";
import { ResultsScreen } from "@/components/screens/ResultsScreen";
import { ErrorScreen } from "@/components/screens/ErrorScreen";
import { DebugOverlay } from "@/components/DebugOverlay";
import type { RegenStatus } from "@/components/MessagePanel";
import { Mark } from "@/components/Brand";

type UrlOpts = { mock: boolean; live: boolean; run?: string; demo?: string; speed?: number };

// The label "Use cached demo" opens until /api/demo can list pinned runs (#23).
const DEMO_LABEL = "demo";
// Mock streams default to the replay pace (07 § Replay, REPLAY_SPEED), so a 61 s fixture plays in ~20 s.
const MOCK_SPEED = 0.35;
const RECONNECT_TRIES = 3;
const TERMINAL: RunEventType[] = ["research.done", "run.completed"];

function readUrl(): UrlOpts {
  const q = new URLSearchParams(window.location.search);
  const speed = q.get("speed");
  return {
    mock: q.get("mock") === "1", live: q.get("live") === "1",
    run: q.get("run") ?? undefined, demo: q.get("demo") ?? undefined,
    speed: speed !== null && Number.isFinite(Number(speed)) ? Number(speed) : undefined,
  };
}

// Keeps mock / live / speed in the URL; sets or clears ?run=.
function syncUrl(runId?: string) {
  const q = new URLSearchParams(window.location.search);
  q.delete("demo");
  if (runId) q.set("run", runId); else q.delete("run");
  const qs = q.toString();
  window.history.replaceState(null, "", qs ? `/?${qs}` : "/");
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const errMessage = (e: unknown) => e instanceof Error ? e.message : String(e);
const hasStatus = (e: unknown): e is Error & { status: number } => e instanceof Error && typeof (e as { status?: unknown }).status === "number";

export default function Home() {
  const [s, dispatch] = useReducer(reducer, initial);
  const [opts, setOpts] = useState<UrlOpts | null>(null);     // null until mounted: the URL is client-only
  const [prefill, setPrefill] = useState<{ profile?: Profile; goal?: string }>();
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [regen, setRegen] = useState<Record<string, RegenStatus>>({});
  const [cardError, setCardError] = useState<string>();
  const api = useMemo(() => opts && makeApi({ mock: opts.mock, speed: opts.speed ?? (opts.mock ? MOCK_SPEED : undefined) }), [opts]);

  const seq = useRef(-1);                        // latest seq seen, for re-attaching
  const runId = useRef<string | undefined>(undefined);
  const stream = useRef<AbortController | null>(null);
  const cardLookups = useRef(new Set<string>());  // paths whose existing card was already looked up
  const latest = useRef(s);
  latest.current = s;

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const newStream = () => {
    stream.current?.abort();
    const ctl = new AbortController();
    stream.current = ctl;
    return ctl.signal;
  };

  // Runs one stream to its end; if it drops before a terminal event, re-attaches up to 3 times
  // from the last seq (the reducer ignores replayed events).
  async function follow(a: Api, open: (on: OnEvent, signal: AbortSignal) => Promise<void>, signal: AbortSignal, reconnect = true) {
    let ended = false;
    const on: OnEvent = e => {
      if (e.seq > seq.current) seq.current = e.seq;
      if (e.type === "run.started") { runId.current = e.runId; syncUrl(e.runId); }
      if (TERMINAL.includes(e.type) || (e.type === "error" && !e.recoverable)) ended = true;
      dispatch({ type: "event", event: e });
    };
    try {
      await open(on, signal);
    } catch (err) {
      if (signal.aborted) return;
      if (!runId.current) return dispatch({ type: "fail", message: errMessage(err) });
      if (hasStatus(err)) { setToast(errMessage(err)); return dispatch({ type: "connectionLost", lost: true }); }
    }
    if (ended || signal.aborted || !reconnect || a.mock) return;
    dispatch({ type: "connectionLost", lost: false });
    for (let i = 0; i < RECONNECT_TRIES && !ended; i++) {
      await sleep(1000);
      if (signal.aborted) return;
      try { await a.attach(runId.current!, seq.current, on, signal); } catch {}
      if (signal.aborted) return;
    }
    if (!ended) dispatch({ type: "connectionLost", lost: true });
  }

  // Load: ?mock=1, ?run= (hydrate + re-read the stored events), ?demo= (prefill).
  useEffect(() => {
    const o = readUrl();
    setOpts(o);
    dispatch({ type: "setMock", mock: o.mock });
    if (o.run) restore(o, o.run);
    else if (o.demo) prefillDemo(o);
    return () => stream.current?.abort();
    // Runs once on mount; everything it needs comes from the URL.
  }, []);

  async function restore(o: UrlOpts, id: string) {
    setLoading(true);
    const signal = newStream();
    seq.current = -1;
    runId.current = id;
    if (o.mock) {
      // A recorded run has no snapshot: replay the phase-1 fixture instantly instead.
      dispatch({ type: "submit", profile: { name: "", links: [] }, goal: "" });
      setLoading(false);
      const fast = makeApi({ mock: true, speed: o.speed ?? 0 });   // ?speed= replays it paced
      return follow(fast, (on, sg) => fast.startRun({ name: "", links: [] }, "", "auto", on, sg), signal, false);
    }
    const a = makeApi({ mock: false });
    try {
      const snap = await a.getRun(id);
      dispatch({ type: "hydrate", snapshot: snap });
      setLoading(false);
      const active = snap.status === "researching" || snap.status === "ranking" || snap.status === "created";
      await follow(a, (on, sg) => a.attach(id, -1, on, sg), signal, active);
    } catch (err) {
      setLoading(false);
      runId.current = undefined;
      syncUrl();
      setToast(`Couldn't open that run (${errMessage(err)}).`);
    }
  }

  async function prefillDemo(o: UrlOpts) {
    try {
      const d = await makeApi({ mock: o.mock }).demo(o.demo!);
      setPrefill({ profile: d.profile, goal: d.goal });
    } catch {
      setToast(`No demo called "${o.demo}".`);
    }
  }

  // Names the user said they already know (D49), kept so an edited goal searches with them too.
  const saidKnown = useRef<string[]>([]);
  const submit = (profile: Profile, goal: string, knows?: string[]) => {
    if (!api || !opts) return;
    if (knows) saidKnown.current = knows;
    const signal = newStream();
    seq.current = -1;
    runId.current = undefined;
    dispatch({ type: "submit", profile, goal });
    const names = saidKnown.current.map(name => ({ name }));
    void follow(api, (on, sg) => api.startRun(profile, goal, opts.live ? "live" : "auto", on, sg, names), signal);
  };

  // An edited goal from the top bar: a new search for it, with the same profile.
  const changeGoal = (goal: string) => { if (latest.current.profile.name) submit(latest.current.profile, goal); };

  const findPaths = () => {
    if (!api || !runId.current) return;
    const id = runId.current;
    // Phase 2 stops research on the server, and its stream carries research.done, so the
    // phase-1 stream can be dropped here.
    // The mock has one recorded phase 2; once it has played, its seqs are already seen.
    if (api.mock && latest.current.lastSeq >= 0 && (latest.current.paths.length || latest.current.fallback)) return dispatch({ type: "showResults" });
    const signal = newStream();
    dispatch({ type: "findPaths" });
    void follow(api, (on, sg) => api.findPaths(id, latest.current.focusD, on, sg), signal);
  };

  const retry = () => {
    if (!api || !runId.current) return;
    const id = runId.current;
    const signal = newStream();
    dispatch({ type: "connectionLost", lost: false });
    void follow(api, (on, sg) => api.attach(id, seq.current, on, sg), signal);
  };

  const newGoal = () => {
    stream.current?.abort();
    runId.current = undefined;
    seq.current = -1;
    syncUrl();
    setRegen({});
    setCardError(undefined);
    cardLookups.current.clear();
    dispatch({ type: "reset" });
  };

  const sendKnow = (body: Parameters<Api["know"]>[1], rollback: () => void) => {
    if (!api || !runId.current) return;
    api.know(runId.current, body).catch(err => { rollback(); setToast(`Couldn't save that (${errMessage(err)}).`); });
  };

  // voiceNote: undefined keeps the saved note; "" clears it.
  const onKnow = (personId: string, closeness: 1 | 2 | 3, voiceNote?: string, level?: 1 | 2 | 3 | 4 | 5) => {
    const prev = latest.current.knows[personId];
    const note = voiceNote === undefined ? prev?.voiceNote : voiceNote || undefined;
    const lv = level ?? (prev && prev.closeness === closeness ? prev.level : undefined);
    const know: Know = { personId, closeness, ...(lv ? { level: lv } : {}), voiceNote: note, at: Date.now() };
    dispatch({ type: "know", know });
    sendKnow(knowBody(know), () => dispatch(prev ? { type: "know", know: prev } : { type: "unknow", personId }));
  };
  const onUnknow = (personId: string) => {
    const prev = latest.current.knows[personId];
    dispatch({ type: "unknow", personId });
    sendKnow({ personId, remove: true }, () => { if (prev) dispatch({ type: "know", know: prev }); });
  };
  const onDismiss = (personId: string) => {
    dispatch({ type: "dismiss", personId });
    sendKnow({ personId, dismiss: true }, () => {});
  };

  // #29: the server proves the name works at D's org, adds them to the org ring and taps them.
  const onKnowName = async (dId: string, name: string): Promise<string | null> => {
    if (!api || !runId.current) return "No run yet";
    const r = await api.knowName(runId.current, dId, name);
    if (!r.ok) return r.reason;
    dispatch({ type: "boost", events: r.events, know: r.know });
    return null;
  };

  // #31: the CSV was parsed in the browser; only names, companies and positions go up.
  const onConnections = async (list: Connection[]): Promise<string> => {
    if (!api || !runId.current) throw new Error("No run yet");
    const r = await api.connections(runId.current, list);
    dispatch({ type: "boost", events: r.events });
    return `${list.length} connections read. ${r.matched} already here, ${r.added} added.`;
  };

  // #30: the server reads the names off the screenshot and drops it.
  const onMutuals = async (dId: string, image: string): Promise<string> => {
    if (!api || !runId.current) throw new Error("No run yet");
    const r = await api.mutuals(runId.current, dId, image);
    dispatch({ type: "boost", events: r.events });
    return r.names
      ? `${r.names} names read. ${r.matched} already here, ${r.added} added. Tap who you know.`
      : "No names found. Try a clearer screenshot.";
  };

  const loadRejected = async () => {
    if (!api || !runId.current) throw new Error("no run yet");
    if (api.mock) throw new Error("not recorded in mock mode");
    return (await api.getRun(runId.current)).rejected;
  };

  const regenerate = (pathId: string, style: "mine" | "generic", tone?: "casual" | "formal") => {
    if (!api || !runId.current) return;
    const k = msgKey(pathId, style);
    setRegen(r => ({ ...r, [k]: "loading" }));
    api.regenerate(runId.current, pathId, { style, ...(tone ? { tone } : {}) })
      .then(m => { dispatch({ type: "messages", pathId, messages: m }); setRegen(({ [k]: _done, ...r }) => r); })
      .catch(err => { setRegen(r => ({ ...r, [k]: "error" })); setToast(errMessage(err)); });
  };
  const onStyle = (style: "mine" | "generic") => {
    dispatch({ type: "setStyle", style });
    const id = latest.current.selectedPathId;
    // Mock data has no generic set and can't write one: the panel says so instead of erroring.
    if (style === "generic" && id && !latest.current.mock && !latest.current.messages[msgKey(id, "generic")]) regenerate(id, "generic");
  };
  const onSelect = (id: string) => {
    dispatch({ type: "selectPath", id });
    const st = latest.current;
    const index = st.paths.findIndex(p => p.id === id);
    // Messages are written for the top 3 only; paths 4–5 get theirs on first open.
    if (index >= 3 && !st.ranking && !st.mock && !st.messages[msgKey(id, st.style)]) regenerate(id, st.style);
  };
  const onEdit = (pathId: string, field: MessageField, value: string) =>
    dispatch({ type: "editMessage", pathId, style: latest.current.style, field, value });

  const onRegenerate = (pathId: string, tone: "casual" | "formal") => regenerate(pathId, latest.current.style, tone);

  // Path Cards (#21) may not exist on the server yet: a failure is shown in the panel, not thrown.
  const onCreateCard = async (pathId: string) => {
    if (!api || !runId.current) throw new Error("no run yet");
    // Your edits go on the card: the text you see is the text B and D get.
    const m = latest.current.messages[msgKey(pathId, latest.current.style)];
    const edits = m ? { toB: m.toB || undefined, forwardable: m.forwardable || undefined, toD: m.toD || undefined } : undefined;
    const links = await api.createCard(runId.current, pathId, edits);
    setCardError(undefined);
    dispatch({ type: "cardCreated", pathId, card: links });
  };
  // A reloaded Results screen: show the selected path's existing card and resume polling it.
  const lookUp = runId.current ? cardToLookUp(s, cardLookups.current) : undefined;
  useEffect(() => {
    const run = runId.current;
    if (!api || !lookUp || !run) return;
    cardLookups.current.add(lookUp);
    api.findCard(run, lookUp)
      .then(links => { if (links && runId.current === run) dispatch({ type: "cardCreated", pathId: lookUp, card: links }); })
      .catch(() => {});   // no card shown is the same as before the lookup; Create still works
  }, [api, lookUp]);

  const onTryTarget = (dId: string) => { dispatch({ type: "focusTarget", dId }); dispatch({ type: "backToOrbit" }); };

  // Poll the selected path's card every 2 s while Results shows it, until it's accepted.
  // Three failures in a row stop the polling and say so in the panel.
  const selCard = s.selectedPathId ? s.cards[s.selectedPathId] : undefined;
  const cardDone = selCard?.card?.rung === "accepted";
  useEffect(() => {
    const pathId = latest.current.selectedPathId;
    if (s.screen !== "results" || !api || !selCard || cardDone || !pathId) return;
    let fails = 0, stopped = false;
    const tick = async () => {
      try {
        const card = await api.getCard(selCard.id);
        if (stopped) return;
        fails = 0;
        setCardError(undefined);
        dispatch({ type: "cardStatus", pathId, card });
        if (card.rung === "accepted") stop();
      } catch (err) {
        if (stopped || ++fails < 3) return;
        setCardError(errMessage(err));
        stop();
      }
    };
    const id = setInterval(tick, 2000);
    const stop = () => { stopped = true; clearInterval(id); };
    void tick();
    return stop;
    // Re-run only when the card, the screen or "accepted" changes, not on every status.
  }, [s.screen, api, selCard?.id, cardDone]);

  // The question screen's Mock data switch: on puts ?mock=1 in the URL (kept for later runs
  // until switched off), off takes it out, so real searches never run on recorded data by accident.
  // Mock data with a pinned demo: the fields fill with that run's inputs (Kenny → Ricky → John)
  // and submitting replays it (a pinned run wins for its key), so nothing live runs. Without one,
  // the recorded fixture: ?mock=1 and its own inputs.
  const [demoFill, setDemoFill] = useState<MockInputs>();
  const setMockMode = async (on: boolean) => {
    if (on && !opts?.mock) {
      try {
        const d = await makeApi({ mock: false }).demo(DEMO_LABEL);
        setDemoFill({ profile: d.profile, goal: d.goal, knows: d.knows ?? [] });
        return;
      } catch { /* no pinned demo: the fixture below */ }
    }
    setDemoFill(undefined);
    if (!on && !opts?.mock) return;
    const q = new URLSearchParams(window.location.search);
    if (on) q.set("mock", "1"); else q.delete("mock");
    const qs = q.toString();
    window.history.replaceState(null, "", qs ? `/?${qs}` : "/");
    setOpts(o => o && { ...o, mock: on });
    dispatch({ type: "setMock", mock: on });
  };

  const useDemo = () => { window.location.href = opts?.mock ? "/?mock=1" : `/?demo=${DEMO_LABEL}`; };

  let screen: React.ReactNode = null;
  if (!opts || loading) screen = <Loading text={loading ? "Opening your run…" : undefined} />;
  else if (s.screen === "input") screen = <InputScreen onSubmit={submit} initial={prefill} mock={opts.mock || !!demoFill} onMock={on => void setMockMode(on)}
    fill={demoFill ?? (opts.mock ? MOCK_INPUTS : undefined)} />;
  else if (s.screen === "orbit") screen = (
    <OrbitScreen s={s} h={{ onKnow, onUnknow, onDismiss, onFocus: dId => dispatch({ type: "focusTarget", dId }), onFindPaths: findPaths, onRetry: retry, onLoadRejected: loadRejected, onNewGoal: newGoal, onChangeGoal: changeGoal, onKnowName, onConnections, onMutuals }} />
  );
  else if (s.screen === "results") screen = (
    <ResultsScreen s={s} regen={regen} cardError={cardError}
      h={{ onSelect, onStyle, onEdit, onBack: () => dispatch({ type: "backToOrbit" }), onNewGoal: newGoal, onChangeGoal: changeGoal, onRegenerate, onCreateCard, onTryTarget }} />
  );
  else screen = <ErrorScreen message={s.fatal} onUseDemo={useDemo} onRetry={newGoal} />;

  return (
    <>
      <ScreenFade key={!opts || loading ? "loading" : s.screen}>{screen}</ScreenFade>
      <DebugOverlay state={s} />
      {toast && (
        <div role="status" className="rise fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-ctl bg-ink px-5 py-3 text-center text-[15px] font-medium text-white shadow-lift lg:bottom-6">
          {toast}
        </div>
      )}
    </>
  );
}

// Before the URL is read (one frame) and while a stored run loads: a skeleton of the app's
// layout (top bar, tabs, the main card and the side panel), so nothing jumps when it arrives.
function Loading({ text }: { text?: string }) {
  return (
    <div className={`min-h-dvh ${text ? "" : "opacity-0"}`} aria-busy="true">
      <header className="border-b border-line">
        <div className="page flex h-[73px] items-center gap-4 md:h-20">
          <Mark className="h-8 w-8" />
          <span className="skeleton mx-auto hidden h-12 w-full max-w-[560px] !rounded-full md:block" />
        </div>
      </header>
      <main className="page grid gap-8 pt-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        {text && <p role="status" className="sr-only">{text}</p>}
        <div className="flex flex-col gap-6">
          <div className="flex gap-3">{[0, 1, 2].map(i => <span key={i} className="skeleton h-[70px] w-[240px] shrink-0 !rounded-card" />)}</div>
          <span className="skeleton h-[420px] !rounded-card" />
        </div>
        <span className="skeleton hidden h-[320px] !rounded-card lg:block" />
      </main>
    </div>
  );
}
