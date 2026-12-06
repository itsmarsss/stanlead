"use client";
// The orbit (06 § Orbit view, #18): the target in the centre, linked people on ring 1, people
// at their org on ring 2, and a "You" node on the left. HTML chips are positioned over one SVG
// line layer. Purely presentational: props in, onChip / onCentre out.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Edge, Know, Near, Person, Ring, Target } from "@/lib/types";
import { CHIP, orbitGeometry, place, tabOrder } from "@/lib/client/orbit";
import type { Geometry, Placement } from "@/lib/client/orbit";
import { chipLabel, firstName, pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { OrbitChip } from "./OrbitChip";
import { useStaggerIn } from "./motion";
import type { ChipState } from "./OrbitChip";
import { Meta, Tally } from "./Meta";

export type OrbitViewProps = {
  target: Target; people: Record<string, Person>; near: Near[]; edges: Record<string, Edge>;
  knows: Record<string, Know>; suggested: Record<string, { dId: string; edgeId: string }[]>;
  dismissed: Record<string, true>;
  loading?: boolean;                    // research still running: show placeholder chips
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

// The height the orbit is laid out at; a shorter box shows it scaled down (never below
// about 0.65, as the box itself has a minimum height).
const DESIGN_H = 560;

function OrbitRings(props: OrbitViewProps) {
  const { target, people, near, edges, knows, onChip, onCentre } = props;
  const dId = target.person.id;
  const [box, size] = useSize<HTMLDivElement>();
  // Laid out at a design height of at least DESIGN_H and scaled down to fit a shorter box, so
  // a short window shrinks the whole orbit evenly (rings, chips, text) instead of squeezing
  // the rings into each other or cutting them off.
  const scale = size ? Math.min(1, size.h / DESIGN_H) : 1;
  const stage = size ? { w: Math.round(size.w / scale), h: Math.round(size.h / scale) } : null;
  const g = useMemo(() => stage && stage.w > 200 && stage.h > 200 ? orbitGeometry(stage.w, stage.h) : null, [stage?.w, stage?.h]); // eslint-disable-line react-hooks/exhaustive-deps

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
  // People stagger in as they arrive (and again when switching targets).
  useStaggerIn(box, "[data-enter]", [near.length, dId, !!g], { opacity: 0, scale: 0.85, y: 6 });
  const placeholders = props.loading && g && !ordered.length
    ? ([["linked", 0], ["linked", 1], ["linked", 2], ["org", 0], ["org", 1], ["org", 2]] as const).filter(([r, i]) => g.order[r][i] !== undefined).map(([r, i]) => g.slots[r][g.order[r][i]])
    : [];
  const known = (id: string) => !!knows[id];

  return (
    <div ref={box} className="orbit relative h-full w-full select-none overflow-hidden" data-orbit={dId}>
      {g && (
        <>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: g.width, height: g.height, transform: scale < 1 ? `scale(${scale})` : undefined }}>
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
                <div data-enter className={pl.ring === "org" && !known(id) ? "opacity-85" : ""}>
                  <OrbitChip person={p} ring={pl.ring} state={chipState(id, props)} closeness={knows[id]?.closeness}
                    label={chipLabel(p, dId, edges)} onClick={() => onChip(id)} />
                </div>
              </div>
            );
          })}

          {placeholders.map((s, i) => (
            <span key={`ph-${i}`} aria-hidden className="skeleton absolute left-0 top-0 !rounded-full"
              style={{ width: CHIP.w, height: CHIP.h, transform: `translate(${s.x - CHIP.w / 2}px, ${s.y - CHIP.h / 2}px)` }} />
          ))}

          {leaving.filter(l => people[l.id] && l.slot < g.slots[l.ring].length).map(l => {
            const s = pos(l.ring, l.slot);
            return (
              <div key={`gone-${l.id}`} aria-hidden className="slot chip-out absolute left-0 top-0"
                style={{ transform: `translate(${s.x - CHIP.w / 2}px, ${s.y - CHIP.h / 2}px)` }}>
                <OrbitChip person={people[l.id]} ring={l.ring} state="default" label="" onClick={() => {}} />
              </div>
            );
          })}

          </div>

          {overflow.length > 0 && (
            <button type="button" onClick={() => setDrawer(d => !d)} aria-expanded={drawer}
              className="btn btn-outline btn-sm absolute bottom-5 right-5 bg-surface">
              +{overflow.length} more
            </button>
          )}
          {drawer && (
            <div role="dialog" aria-label="More people" className="card-raised rise absolute bottom-[68px] right-5 z-20 flex max-h-[70%] w-80 flex-col gap-2 overflow-y-auto p-3 shadow-lift">
              <p className="eyebrow px-1">More around {firstName(target.person.name)}</p>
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
  const centre = { x: g.cx, y: g.cy - g.centre.h / 2 + 60 };   // the photo circle, at the top of the card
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
        <ellipse key={r} cx={g.cx} cy={g.cy} rx={g.rx[r]} ry={g.ry[r]} fill="none" stroke="#E2E2E2"
          strokeWidth={1.25} strokeDasharray={r === "org" ? "2 7" : "5 7"} opacity={r === "org" ? 0.8 : 1} />
      ))}
      {placed.filter(([, p]) => p.ring === "linked").map(([id, p]) => {
        const s = g.slots.linked[p.slot];
        return <line key={`l-${id}`} x1={centre.x} y1={centre.y} x2={s.x} y2={s.y} stroke="#EFEFEF" strokeWidth={1} />;
      })}
      {paths.map(p => (
        <path key={`p-${p.id}`} d={p.d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"
          className="draw" style={{ ["--len" as string]: `${Math.ceil(p.len)}` }} data-known-path={p.id} />
      ))}
    </svg>
  );
}

function YouNode({ g, active }: { g: Geometry; active: boolean }) {
  return (
    <div className="absolute flex w-16 flex-col items-center gap-1" aria-hidden
      style={{ left: g.you.x - 32, top: g.you.y - 36 }}>
      <span className={`flex h-14 w-14 items-center justify-center rounded-full border text-[15px] font-semibold transition-colors duration-300 ${active
        ? "border-accent bg-accent text-white" : "border-line bg-surface text-ink"}`}>You</span>
    </div>
  );
}

function CentreNode({ g, target, known, onCentre }: { g: Geometry; target: Target; known?: Know; onCentre: () => void }) {
  const p = target.person;
  const role = [p.headline, p.org].filter(Boolean).join(", ");
  return (
    <div className="absolute flex flex-col items-center text-center" style={{ left: g.cx - g.centre.w / 2, top: g.cy - g.centre.h / 2, width: g.centre.w }}>
      <Avatar name={p.name} photoUrl={p.photoUrl}
        className={`h-[120px] w-[120px] rounded-full border-4 border-surface bg-soft text-4xl font-semibold shadow-lift ${known
          ? "ring-2 ring-accent text-accent" : "ring-1 ring-line text-ink"}`} />
      {/* A backing so the ring-1 spokes pass behind the name, not through it. */}
      <div className="mt-2 flex w-full flex-col items-center rounded-ctl bg-surface/95 px-2 pb-1">
      <h2 className="w-full truncate text-[21px] font-semibold leading-tight">{p.name}</h2>
      {role.length > 0 && <p className="w-full truncate text-[15px] text-muted"><Meta parts={role} /></p>}
      <div className="mt-2 flex items-center gap-3 text-[14px]">
        <span className="whitespace-nowrap font-medium" title={target.fitReason}>{pct(target.fit)} match</span>
        <button type="button" onClick={onCentre} className={`btn btn-sm !min-h-8 !py-1 whitespace-nowrap ${known ? "btn-primary" : "btn-outline"}`}>
          {known ? "You know them" : "I know them"}
        </button>
      </div>
      </div>
    </div>
  );
}

// Under 900 px: a grouped list instead of rings.
export function OrbitList(props: OrbitViewProps) {
  const { target, people, near, edges, knows, onChip, onCentre } = props;
  const root = useRef<HTMLDivElement>(null);
  useStaggerIn(root, "[data-enter]", [near.length, target.person.id]);
  const p = target.person;
  const linked = new Set(near.filter(n => n.ring === "linked").map(n => n.personId));
  const groups: { ring: Ring; title: string }[] = [
    { ring: "linked", title: `Linked to ${firstName(p.name)}` },
    { ring: "org", title: `At ${p.org ?? "their organisation"}` },
  ];
  return (
    <div ref={root} className="flex flex-col gap-4" data-orbit-list={p.id}>
      <div className="flex items-center gap-4 rounded-card border border-line p-4">
        <Avatar name={p.name} photoUrl={p.photoUrl}
          className={`h-16 w-16 rounded-full bg-soft text-xl font-semibold ${knows[p.id] ? "ring-2 ring-accent text-accent" : "ring-1 ring-line"}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[20px] font-semibold leading-tight">{p.name}</p>
          <p className="truncate text-[14px] text-muted">{[p.headline, p.org].filter(Boolean).join(", ")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[14px]">
            <span className="font-medium">{pct(target.fit)} match</span>
            <button type="button" onClick={onCentre} className={`btn btn-sm ${knows[p.id] ? "btn-primary" : "btn-outline"}`}>
              {knows[p.id] ? "You know them" : "I know them"}
            </button>
          </div>
        </div>
      </div>
      {groups.map(gr => {
        // A person can be listed on both rings mid-upgrade; show them once, on the closer ring.
        const list = near.filter(n => n.ring === gr.ring && people[n.personId] && !(gr.ring === "org" && linked.has(n.personId)))
          .filter((n, i, all) => all.findIndex(m => m.personId === n.personId) === i);
        if (!list.length) return null;
        return (
          <section key={gr.ring} aria-label={gr.title}>
            <h3 className="mb-3 text-[15px] font-semibold">{gr.title} <span className="font-normal text-muted">{list.length}</span></h3>
            <ul className="flex flex-col gap-2">
              {list.map(n => (
                <li key={n.personId} data-enter>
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
