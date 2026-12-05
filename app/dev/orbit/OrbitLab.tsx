"use client";
// Plays the recorded phase-1 events through the real reducer, one at a time, so the orbit can
// be tuned on its own. "All targets" pools everyone found around the three targets onto the
// first one, to fill the rings.
import { useEffect, useMemo, useReducer, useState } from "react";
import { initial, reducer } from "@/app/state";
import type { RunEvent } from "@/lib/events";
import type { Near } from "@/lib/types";
import { OrbitView } from "@/components/OrbitView";

export function OrbitLab({ events }: { events: RunEvent[] }) {
  const [s, dispatch] = useReducer(reducer, { ...initial, screen: "orbit" as const });
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [pooled, setPooled] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (i >= events.length) { setPlaying(false); return; }
    const t = setTimeout(() => { dispatch({ type: "event", event: events[i] }); setI(i + 1); }, 180);
    return () => clearTimeout(t);
  }, [playing, i, events]);

  const target = s.targets.find(t => t.person.id === s.focusD) ?? s.targets[0];
  const near = useMemo<Near[]>(() => {
    if (!target) return [];
    if (!pooled) return s.near[target.person.id] ?? [];
    const seen = new Map<string, Near>();
    for (const list of Object.values(s.near)) for (const n of list) {
      const prev = seen.get(n.personId);
      if (!prev || n.ring === "linked") seen.set(n.personId, n);
    }
    return [...seen.values()];
  }, [s.near, target, pooled]);

  const tapRandom = () => {
    const ids = near.map(n => n.personId).filter(id => !s.knows[id]);
    const id = ids[Math.floor(Math.random() * ids.length)];
    if (id) dispatch({ type: "know", know: { personId: id, closeness: Math.random() < 0.5 ? 3 : 2, at: Date.now() } });
  };
  const toggle = (id: string) => dispatch(s.knows[id]
    ? { type: "unknow", personId: id }
    : { type: "know", know: { personId: id, closeness: 3, at: Date.now() } });

  const btn = "rounded-card border border-line bg-surface px-3 py-1.5 text-sm hover:border-accent disabled:opacity-50";
  return (
    <main className="flex h-screen flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 font-semibold">Orbit lab</h1>
        <button type="button" className={btn} onClick={() => setPlaying(p => !p)} disabled={i >= events.length}>{playing ? "Pause" : "Stream"}</button>
        <button type="button" className={btn} onClick={() => { for (let k = i; k < events.length; k++) dispatch({ type: "event", event: events[k] }); setI(events.length); }}>All at once</button>
        <button type="button" className={btn} onClick={tapRandom} disabled={!near.length}>Tap random</button>
        <button type="button" className={btn} onClick={() => setPooled(p => !p)} aria-pressed={pooled}>{pooled ? "One target" : "All targets"}</button>
        <button type="button" className={btn} onClick={() => { dispatch({ type: "reset" }); setI(0); setPlaying(false); }}>Reset</button>
        {s.targets.map(t => (
          <button key={t.person.id} type="button" className={btn} aria-pressed={t.person.id === target?.person.id}
            onClick={() => dispatch({ type: "focusTarget", dId: t.person.id })}>{t.person.name}</button>
        ))}
        <span className="font-mono text-sm text-muted">event {i}/{events.length} · {near.length} people</span>
      </div>
      <div className="min-h-0 flex-1 rounded-card border border-line bg-bg">
        {target
          ? <OrbitView target={target} people={s.people} near={near} edges={s.edges} knows={s.knows}
              suggested={s.suggested} dismissed={s.dismissed} onChip={toggle} onCentre={() => toggle(target.person.id)} />
          : <p className="p-6 text-muted">Press Stream.</p>}
      </div>
    </main>
  );
}
