"use client";
// Who's around them: everyone the research found, once each, likeliest first (peopleRows):
// people near a target, then anyone else it turned up (they can still be tapped).
// Each row says how they're linked and which targets they're near; tapping one opens "How well
// do you know them?". The chips above filter to one target's circle.
import { useState } from "react";
import type { Edge, Know, Near, Person, Target } from "@/lib/types";
import { peopleRows } from "@/lib/client/people-list";
import { chipLabel, firstName, LEVEL_LABEL, levelOf } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { Meta } from "./Meta";

const FIRST = 12;

type Props = {
  targets: Target[]; people: Record<string, Person>; near: Record<string, Near[]>; edges: Record<string, Edge>;
  knows: Record<string, Know>; suggested: Record<string, { dId: string; edgeId: string }[]>; dismissed: Record<string, true>;
  loading: boolean;
  only?: string; onOnly(dId?: string): void;
  onPerson(id: string): void;
};

export function PeopleList({ targets, people, near, edges, knows, suggested, dismissed, loading, only, onOnly, onPerson }: Props) {
  const [all, setAll] = useState(false);
  const rows = peopleRows(targets, near, suggested, dismissed, knows, only, people);
  const shown = all ? rows : rows.slice(0, FIRST);
  const nameOf = (d: string) => firstName(people[d]?.name);

  return (
    <div className="flex flex-col gap-3">
      {targets.length > 1 && (
        <div className="pl-filter" role="group" aria-label="Show people near">
          <button type="button" aria-pressed={!only} onClick={() => onOnly(undefined)}>Everyone</button>
          {targets.map(t => (
            <button key={t.person.id} type="button" aria-pressed={only === t.person.id} onClick={() => onOnly(t.person.id)}>
              Near {firstName(t.person.name)}
            </button>
          ))}
        </div>
      )}

      {!rows.length ? (
        loading
          ? <ul className="flex flex-col gap-3" aria-hidden>{[0, 1, 2].map(i => <li key={i} className="skeleton h-14 !rounded-ctl" />)}</ul>
          : <p className="py-6 text-center text-[15px] text-muted">No one found around {only ? nameOf(only) : "them"} yet. Try Help us find more below.</p>
      ) : (
        <ul className="pl-list">
          {shown.map(r => {
            const p = people[r.id];
            if (!p) return null;
            const k = knows[r.id];
            return (
              <li key={r.id}>
                <button type="button" data-person={r.id} onClick={() => onPerson(r.id)}
                  className={`pl-row ${r.known ? "known" : r.suggested ? "suggested" : ""}`}>
                  <Avatar name={p.name} photoUrl={p.photoUrl} className="h-10 w-10 shrink-0 text-[13px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.name}</span>
                    <Meta className="block truncate text-[13px] text-muted" parts={chipLabel(p, r.dIds[0] ?? "a", edges)} />
                  </span>
                  <span className="pl-side">
                    {k ? <span className="pl-badge known">✓ {LEVEL_LABEL[levelOf(k)]}</span>
                      : r.suggested ? <span className="pl-badge">We think you know them</span> : null}
                    {!only && r.dIds.length > 0 && <span className="pl-near">Near {r.dIds.map(nameOf).join(", ")}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > FIRST && (
        <button type="button" className="pl-more" onClick={() => setAll(v => !v)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}
