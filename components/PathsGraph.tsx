"use client";
// Your paths, drawn as they form: You on the left, the people you said you know in the middle,
// the people who can say yes on the right. A line joins each person you know to every target
// they reach, and a line goes straight to a target you know yourself. Solid is confident (your
// own tap, or a verified link); dashed is only potential (same company, not confirmed). Nothing
// else is drawn, because paths only go through people you tapped (rule 2). Built from pathGraph.
import type { Edge, Know, Near, Path, Person, Target } from "@/lib/types";
import { pathGraph } from "@/lib/client/people-list";
import { firstName, LEVEL_LABEL, levelOf, pct } from "@/lib/client/labels";
import { Avatar } from "./Avatar";

const ROW = 64;
const X = { you: 7, known: 37, target: 63 };    // % of the width; targets are drawn from their left edge

type Props = {
  targets: Target[]; people: Record<string, Person>; near: Record<string, Near[]>;
  edges: Record<string, Edge>; knows: Record<string, Know>; paths?: Path[];
  onPerson(id: string): void;
};

export function PathsGraph({ targets, people, near, edges, knows, paths, onPerson }: Props) {
  const g = pathGraph(targets, near, edges, knows, paths, people);
  const maybe = g.known.some(k => k.dIds.length > k.sure.length);
  const rows = Math.max(g.known.length, targets.length, 1);
  const height = Math.max(220, rows * ROW + 48);
  const mid = height / 2;
  const yAt = (i: number, n: number) => mid + (i - (n - 1) / 2) * ROW;
  const yOfD = (d: string) => yAt(targets.findIndex(t => t.person.id === d), targets.length);
  const empty = !g.known.length && !g.direct.length;

  return (
    <div className="pg" style={{ height }}>
      <svg className="pg-lines" width="100%" height={height} aria-hidden>
        {g.known.map((k, i) => {
          const y = yAt(i, g.known.length);
          return (
            <g key={k.id} className={k.dIds.length ? "on" : "off"}>
              <line x1={`${X.you}%`} y1={mid} x2={`${X.known}%`} y2={y} />
              {k.dIds.map(d => <line key={d} className={k.sure.includes(d) ? undefined : "maybe"} x1={`${X.known}%`} y1={y} x2={`${X.target}%`} y2={yOfD(d)} />)}
            </g>
          );
        })}
        {g.direct.map(d => <line key={d} className="direct" x1={`${X.you}%`} y1={mid} x2={`${X.target}%`} y2={yOfD(d)} />)}
      </svg>

      {maybe && (
        <p className="pg-key"><span aria-hidden className="pg-key-solid" />Confirmed<span aria-hidden className="pg-key-dash" />Same company, not confirmed</p>
      )}

      <span className="pg-node pg-you" style={{ left: `${X.you}%`, top: mid }}>You</span>

      {empty && (
        <p className="pg-empty" style={{ left: `${X.known}%`, top: mid }}>
          Tap people you know below. Your paths draw here.
        </p>
      )}
      {g.known.map((k, i) => {
        const p = people[k.id];
        const level = LEVEL_LABEL[levelOf(knows[k.id])];
        return (
          <button key={k.id} type="button" data-person={k.id} onClick={() => onPerson(k.id)}
            className={`pg-node pg-known ${k.dIds.length ? "" : "stray"}`} style={{ left: `${X.known}%`, top: yAt(i, g.known.length) }}
            aria-label={`${p?.name ?? k.id}, ${level}${k.dIds.length ? `, reaches ${k.dIds.map(d => people[d]?.name ?? d).join(" and ")}` : ", not near a target yet"}`}>
            <Avatar name={p?.name ?? k.id} photoUrl={p?.photoUrl} className="h-7 w-7 bg-soft text-[11px] font-semibold" />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{firstName(p?.name)}</span>
              <span className="block truncate text-[12px] text-muted">{k.dIds.length ? level : "Not near a target yet"}</span>
            </span>
            <PersonTip name={p?.name ?? k.id} role={roleLine(p)}
              lines={[`You: ${level}`, k.dIds.length ? `Near ${k.dIds.map(d => firstName(people[d]?.name)).join(", ")}` : "Not near a target yet"]} />
          </button>
        );
      })}
      {targets.map((t, i) => {
        const id = t.person.id;
        const tp = { ...t.person, ...people[id] };   // the full record: the target's copy can lack the org
        const on = g.reached.includes(id);
        return (
          <button key={id} type="button" data-person={id} onClick={() => onPerson(id)}
            className={`pg-node pg-target ${on ? "on" : ""}`} style={{ left: `${X.target}%`, top: yAt(i, targets.length) }}
            aria-label={`${tp.name}${tp.org ? ` at ${tp.org}` : ""}, ${pct(t.fit)} match, ${on ? "you have a way in" : "no way in yet"}${t.stale ? `, may no longer fit: ${t.stale.reason}` : ""}`}>
            <Avatar name={tp.name} photoUrl={tp.photoUrl} className="h-8 w-8 bg-soft text-[12px] font-semibold" />
            <span className="min-w-0">
              <span className="block truncate font-semibold">{tp.name}</span>
              <span className="block truncate text-[12px] text-muted">
                {[tp.org, t.stale ? "may no longer fit" : `${pct(t.fit)} match`].filter(Boolean).join(", ")}
              </span>
            </span>
            <PersonTip name={tp.name} role={roleLine(tp)} right
              lines={[`${pct(t.fit)} match${t.fitReason ? `: ${t.fitReason}` : ""}`, ...(t.stale ? [`May no longer fit: ${t.stale.reason}`] : [])]} />
          </button>
        );
      })}
    </div>
  );
}

// "Creator Partnerships Manager at Glow Recipe", or whichever half is known.
export function roleLine(p?: Person): string | undefined {
  if (!p) return undefined;
  if (p.headline && p.org && !p.headline.toLowerCase().includes(p.org.toLowerCase())) return `${p.headline} at ${p.org}`;
  return p.headline ?? p.org;
}

// A short summary on hover or keyboard focus: who they are and why they're on the graph.
// Shown over this node only (.pg-node:hover / :focus-visible), never over its neighbours.
export function PersonTip({ name, role, lines, right }: { name: string; role?: string; lines: string[]; right?: boolean }) {
  return (
    <span role="tooltip" className={`pg-tip ${right ? "right" : ""}`}>
      <span className="block font-semibold">{name}</span>
      {role && <span className="block text-bg/75">{role}</span>}
      {lines.map((l, i) => <span key={i} className="mt-1 block text-bg/90">{l}</span>)}
    </span>
  );
}
