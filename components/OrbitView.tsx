"use client";
// The orbit (06 § Orbit view, #18): the target in the centre, linked people on ring 1, people
// at their org on ring 2, and a "You" node on the left. HTML chips are positioned over one SVG
// line layer. Purely presentational: props in, onChip / onCentre out.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Edge, Know, Near, Person, Ring, Target } from "@/lib/types";
import { CHIP, initials, orbitGeometry, place, tabOrder } from "@/lib/client/orbit";
import type { Geometry, Placement } from "@/lib/client/orbit";
import { chipLabel, firstName, pct } from "@/lib/client/labels";
import { OrbitChip } from "./OrbitChip";
import type { ChipState } from "./OrbitChip";

export type OrbitViewProps = {
  target: Target; people: Record<string, Person>; near: Near[]; edges: Record<string, Edge>;
  knows: Record<string, Know>; suggested: Record<string, { dId: string; edgeId: string }[]>;
  dismissed: Record<string, true>;
  onChip(personId: string): void; onCentre(): void;
};

const NARROW = "(max-width: 899px)";

export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    setMatch(m.matches);
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width), h = Math.round(e.contentRect.height);
      setSize(s => s && s.w === w && s.h === h ? s : { w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export function chipState(id: string, p: Pick<OrbitViewProps, "knows" | "suggested" | "dismissed">): ChipState {
  if (p.knows[id]) return "known";
  if (p.suggested[id]?.length && !p.dismissed[id]) return "suggested";
  return "default";
}

export function OrbitView(props: OrbitViewProps) {
  const narrow = useMedia(NARROW);
  return narrow ? <OrbitList {...props} /> : <OrbitRings {...props} />;
}

type Leaving = { id: string; ring: Ring; slot: number };

function OrbitRings(props: OrbitViewProps) {
  const { target, people, near, edges, knows, onChip, onCentre } = props;
  const dId = target.person.id;
  const [box, size] = useSize<HTMLDivElement>();
  const g = useMemo(() => size && size.w > 200 && size.h > 200 ? orbitGeometry(size.w, size.h) : null, [size]);

  // Placement is remembered per target, so switching tabs and back keeps every chip in place.
  const memory = useRef<Record<string, Placement>>({});
  const placement = useMemo(() => g ? place(memory.current[dId] ?? {}, near, g.order) : {}, [g, near, dId]);
  const [leaving, setLeaving] = useState<Leaving[]>([]);
  const lastD = useRef(dId);
  useEffect(() => {
    const prev = memory.current[dId] ?? {};
    memory.current[dId] = placement;
    // A merge removes a duplicate: fade it out where it stood. (Switching targets doesn't.)
    if (lastD.current !== dId) { lastD.current = dId; setLeaving([]); return; }
    const gone = Object.entries(prev).filter(([id, p]) => !placement[id] && p.slot >= 0).map(([id, p]) => ({ id, ...p }));
    if (!gone.length) return;
    setLeaving(l => [...l, ...gone]);
    const t = setTimeout(() => setLeaving(l => l.filter(x => !gone.some(y => y.id === x.id))), 320);
    return () => clearTimeout(t);
  }, [placement, dId]);

  const [drawer, setDrawer] = useState(false);
  const ordered = g ? tabOrder(placement, g) : [];
  const overflow = ordered.filter(id => placement[id].slot < 0);
  useEffect(() => { if (!overflow.length) setDrawer(false); }, [overflow.length]);

  const pos = (ring: Ring, slot: number) => g!.slots[ring][slot];
  const known = (id: string) => !!knows[id];

  return (
    <div ref={box} className="orbit relative h-full w-full select-none overflow-hidden" data-orbit={dId}>
      {g && (
        <>
          <Lines g={g} placement={placement} known={known} dKnown={known(dId)} />
          <YouNode g={g} active={Object.keys(knows).length > 0} />
          <CentreNode g={g} target={target} known={knows[dId]} onCentre={onCentre} />

          {ordered.filter(id => placement[id].slot >= 0).map(id => {
            const p = people[id];
            const pl = placement[id];
            if (!p) return null;
            const s = pos(pl.ring, pl.slot);
            return (
              <div key={id} className="slot absolute left-0 top-0" data-ring={pl.ring}
                style={{ transform: `translate(${s.x - CHIP.w / 2}px, ${s.y - CHIP.h / 2}px)` }}>
                <div className={`chip-in ${pl.ring === "org" && !known(id) ? "opacity-85" : ""}`}>
                  <OrbitChip person={p} ring={pl.ring} state={chipState(id, props)} closeness={knows[id]?.closeness}
                    label={chipLabel(p, dId, edges)} onClick={() => onChip(id)} />
                </div>
              </div>
            );
          })}

          {leaving.filter(l => people[l.id] && l.slot < g.slots[l.ring].length).map(l => {
            const s = pos(l.ring, l.slot);
            return (
              <div key={`gone-${l.id}`} aria-hidden className="slot chip-out absolute left-0 top-0"
                style={{ transform: `translate(${s.x - CHIP.w / 2}px, ${s.y - CHIP.h / 2}px)` }}>
                <OrbitChip person={people[l.id]} ring={l.ring} state="default" label="" onClick={() => {}} />
              </div>
            );
          })}

          {overflow.length > 0 && (
            <button type="button" onClick={() => setDrawer(d => !d)} aria-expanded={drawer}
              className="absolute bottom-3 right-3 h-11 rounded-full border border-line bg-surface px-4 text-[15px] font-semibold shadow-card hover:border-accent">
              +{overflow.length} more
            </button>
          )}
          {drawer && (
            <div role="dialog" aria-label="More people" className="rise absolute bottom-16 right-3 flex max-h-[70%] w-72 flex-col gap-2 overflow-y-auto rounded-card border border-line bg-surface p-3 shadow-lg">
              <p className="text-sm font-semibold text-muted">More people around {firstName(target.person.name)}</p>
              {overflow.map(id => people[id] && (
                <OrbitChip key={id} wide person={people[id]} ring={placement[id].ring} state={chipState(id, props)}
                  closeness={knows[id]?.closeness} label={chipLabel(people[id], dId, edges)}
                  onClick={() => { setDrawer(false); onChip(id); }} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Lines({ g, placement, known, dKnown }: { g: Geometry; placement: Placement; known: (id: string) => boolean; dKnown: boolean }) {
  const centre = { x: g.cx, y: g.cy - 40 };      // the circle, above the name block
  const you = { x: g.you.x, y: g.you.y - 10 };
  const placed = Object.entries(placement).filter(([, p]) => p.slot >= 0);
  const paths = placed.filter(([id]) => known(id)).map(([id, p]) => {
    const s = g.slots[p.ring][p.slot];
    const len = Math.hypot(s.x - you.x, s.y - you.y) + Math.hypot(centre.x - s.x, centre.y - s.y);
    return { id, d: `M${you.x},${you.y} L${s.x},${s.y} L${centre.x},${centre.y}`, len };
  });
  if (dKnown) paths.push({ id: "__d", d: `M${you.x},${you.y} L${centre.x},${centre.y}`, len: Math.hypot(centre.x - you.x, centre.y - you.y) });
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
      {(["linked", "org"] as const).map(r => (
        <ellipse key={r} cx={g.cx} cy={g.cy} rx={g.rx[r]} ry={g.ry[r]} fill="none" stroke="var(--line)"
          strokeWidth={1} strokeDasharray={r === "org" ? "2 6" : "4 6"} opacity={r === "org" ? 0.7 : 1} />
      ))}
      {placed.filter(([, p]) => p.ring === "linked").map(([id, p]) => {
        const s = g.slots.linked[p.slot];
        return <line key={`l-${id}`} x1={centre.x} y1={centre.y} x2={s.x} y2={s.y} stroke="#D4D6DB" strokeWidth={1.25} />;
      })}
      {paths.map(p => (
        <path key={`p-${p.id}`} d={p.d} fill="none" stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"
          className="draw" style={{ ["--len" as string]: `${Math.ceil(p.len)}` }} data-known-path={p.id} />
      ))}
    </svg>
  );
}

function YouNode({ g, active }: { g: Geometry; active: boolean }) {
  return (
    <div className="absolute flex w-16 flex-col items-center gap-1" aria-hidden
      style={{ left: g.you.x - 32, top: g.you.y - 36 }}>
      <span className={`flex h-13 w-13 items-center justify-center rounded-full border-2 text-sm font-bold transition-colors ${active
        ? "border-accent bg-accent text-white" : "border-line bg-surface text-ink"}`}>You</span>
    </div>
  );
}

function CentreNode({ g, target, known, onCentre }: { g: Geometry; target: Target; known?: Know; onCentre: () => void }) {
  const p = target.person;
  const role = [p.headline, p.org].filter(Boolean).join(" · ");
  return (
    <div className="absolute flex flex-col items-center text-center" style={{ left: g.cx - g.centre.w / 2, top: g.cy - 100, width: g.centre.w }}>
      <div className={`flex h-[120px] w-[120px] items-center justify-center rounded-full border-4 bg-surface text-4xl font-semibold shadow-[0_8px_30px_rgb(0_0_0/.08)] ${known
        ? "border-accent text-accent" : "border-ink/85 text-ink"}`} aria-hidden>
        {initials(p.name)}
      </div>
      {/* A backing so the ring-1 spokes pass behind the name, not through it. */}
      <div className="mt-2 flex w-full flex-col items-center rounded-xl bg-bg/95 px-2 pb-1">
      <h2 className="w-full truncate text-[22px] font-semibold leading-tight">{p.name}</h2>
      {role && <p className="w-full truncate text-[15px] text-muted">{role}</p>}
      <div className="mt-1 flex items-center gap-2 text-sm">
        <span className="rounded-full bg-ink px-2 py-0.5 font-semibold text-white" title={target.fitReason}>Fit {pct(target.fit)}</span>
        <button type="button" onClick={onCentre} className="rounded-full px-1 text-muted underline decoration-dotted underline-offset-4 hover:text-accent">
          {known ? "You know them" : "I know them"}
        </button>
      </div>
      </div>
    </div>
  );
}

// Under 900 px: a grouped list instead of rings.
function OrbitList(props: OrbitViewProps) {
  const { target, people, near, edges, knows, onChip, onCentre } = props;
  const p = target.person;
  const groups: { ring: Ring; title: string }[] = [
    { ring: "linked", title: `Linked to ${firstName(p.name)}` },
    { ring: "org", title: `At ${p.org ?? "their organisation"}` },
  ];
  return (
    <div className="flex flex-col gap-4" data-orbit-list={p.id}>
      <div className="flex items-center gap-3 rounded-card border border-line bg-surface p-3 shadow-card">
        <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[3px] text-lg font-semibold ${knows[p.id] ? "border-accent text-accent" : "border-ink/85"}`} aria-hidden>
          {initials(p.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-semibold">{p.name}</p>
          <p className="truncate text-sm text-muted">{[p.headline, p.org].filter(Boolean).join(" · ")}</p>
          <div className="mt-1 flex items-center gap-2 text-sm">
            <span className="rounded-full bg-ink px-2 py-0.5 font-semibold text-white">Fit {pct(target.fit)}</span>
            <button type="button" onClick={onCentre} className="text-muted underline decoration-dotted underline-offset-4">
              {knows[p.id] ? "You know them" : "I know them"}
            </button>
          </div>
        </div>
      </div>
      {groups.map(gr => {
        const list = near.filter(n => n.ring === gr.ring && people[n.personId]);
        if (!list.length) return null;
        return (
          <section key={gr.ring} aria-label={gr.title}>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{gr.title} · {list.length}</h3>
            <ul className="flex flex-col gap-2">
              {list.map(n => (
                <li key={n.personId} className="chip-in">
                  <OrbitChip wide person={people[n.personId]} ring={n.ring} state={chipState(n.personId, props)}
                    closeness={knows[n.personId]?.closeness} label={chipLabel(people[n.personId], p.id, edges)}
                    onClick={() => onChip(n.personId)} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
