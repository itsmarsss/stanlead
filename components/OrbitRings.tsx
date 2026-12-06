"use client";
// The circles around each target (06 § Orbit view, compact): the target in the middle, people
// with a verified link on the inner ring, people at the same company on the dashed outer ring
// (less certain). Faces only; hover or focus shows who they are and why they're there, and a
// click opens the same "do you know them?" card as the list. Only `near` people are drawn
// (verified orbit); D60's unverified "seen" names never are.
import type { Know, Near, Person, Target } from "@/lib/types";
import { firstName } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { PersonTip, roleLine } from "./PathsGraph";

const SIZE = 232, C = SIZE / 2;
const R = { linked: 62, org: 98 };
const DOT = 28;

type Props = {
  targets: Target[]; people: Record<string, Person>; near: Record<string, Near[]>; knows: Record<string, Know>;
  onPerson(id: string): void;
};

// Evenly round a ring, starting at the top; the outer ring is turned half a step so dots don't line up.
export function ringSpots(n: number, r: number, turn = 0): { x: number; y: number }[] {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + ((i + turn) / Math.max(n, 1)) * Math.PI * 2;
    return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
  });
}
// How many dots fit on a ring of radius r (a little gap between them); the rest become "+N".
export const ringCap = (r: number) => Math.floor((2 * Math.PI * r) / (DOT + 6));

export function OrbitRings({ targets, people, near, knows, onPerson }: Props) {
  if (!targets.length) return null;
  return (
    <div className="orb-row" aria-label="Who's around each target">
      {targets.map(t => <Orbit key={t.person.id} t={t} people={people} near={near[t.person.id] ?? []} knows={knows} onPerson={onPerson} />)}
    </div>
  );
}

function Orbit({ t, people, near, knows, onPerson }: { t: Target; people: Record<string, Person>; near: Near[]; knows: Record<string, Know>; onPerson(id: string): void }) {
  const d = t.person;
  const ring = (kind: "linked" | "org") => {
    // People you tapped first, so they're never the ones folded into "+N".
    const ids = [...new Set(near.filter(n => n.ring === kind && n.personId !== d.id && people[n.personId]).map(n => n.personId))]
      .sort((a, b) => Number(!!knows[b]) - Number(!!knows[a]));
    const cap = ringCap(R[kind]);
    return ids.length > cap ? { shown: ids.slice(0, cap - 1), more: ids.length - (cap - 1) } : { shown: ids, more: 0 };
  };
  const inner = ring("linked"), outer = ring("org");
  const dFirst = firstName(d.name);

  const dot = (id: string, kind: "linked" | "org", at: { x: number; y: number }) => {
    const p = people[id];
    const tapped = !!knows[id];
    const why = kind === "linked" ? `Linked to ${dFirst} on a public page` : `Same company as ${dFirst}, not a confirmed link`;
    return (
      <button key={id} type="button" data-person={id} onClick={() => onPerson(id)}
        className={`orb-dot ${kind} ${tapped ? "on" : ""}`} style={{ left: at.x, top: at.y }}
        aria-label={`${p.name}${roleLine(p) ? `, ${roleLine(p)}` : ""}. ${why}.${tapped ? " You know them." : ""}`}>
        <Avatar name={p.name} photoUrl={p.photoUrl} className="h-full w-full rounded-full text-[10px] font-semibold" />
        <PersonTip name={p.name} role={roleLine(p)} lines={[why, ...(tapped ? ["You know them"] : [])]} right={at.x > C} />
      </button>
    );
  };
  const more = (n: number, kind: string, at: { x: number; y: number }) =>
    <span key={`more-${kind}`} className="orb-dot orb-more" style={{ left: at.x, top: at.y }} title={`${n} more in the list below`}>+{n}</span>;

  const place = (r: { shown: string[]; more: number }, kind: "linked" | "org") => {
    const n = r.shown.length + (r.more ? 1 : 0);
    const spots = ringSpots(n, R[kind], kind === "org" ? 0.5 : 0);
    return [...r.shown.map((id, i) => dot(id, kind, spots[i])), ...(r.more ? [more(r.more, kind, spots[n - 1])] : [])];
  };

  return (
    <figure className="orb">
      <div className="orb-stage" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} className="orb-guides" aria-hidden>
          <circle cx={C} cy={C} r={R.linked} className="linked" />
          <circle cx={C} cy={C} r={R.org} className="org" />
        </svg>
        <button type="button" data-person={d.id} onClick={() => onPerson(d.id)} className="orb-centre" style={{ left: C, top: C }}
          aria-label={`${d.name}${d.org ? ` at ${d.org}` : ""}, the person who can say yes`}>
          <Avatar name={d.name} photoUrl={d.photoUrl} className="h-full w-full rounded-full text-[13px] font-semibold" />
          <PersonTip name={d.name} role={roleLine(d)} lines={["Can say yes to your goal"]} />
        </button>
        {place(inner, "linked")}
        {place(outer, "org")}
      </div>
      <figcaption className="orb-name">{d.name}</figcaption>
    </figure>
  );
}
