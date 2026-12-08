"use client";
// Who's around them: everyone the research found, once each, likeliest first (peopleRows):
// people near a target, then anyone else it turned up (they can still be tapped).
// Each row says how they're linked and which targets they're near; tapping one opens "How well
// do you know them?". The chips above filter to one target's circle.
// Last, names seen on a page but not verified (D60): labelled unverified, never drawn; tapping
// one runs the known-name check (#29), and only a proven one joins the list above.
import { useState } from "react";
import type { Edge, Know, Near, Person, Seen, Target } from "@/lib/types";
import { peopleRows, seenRows, type SeenRow } from "@/lib/client/people-list";
import { chipLabel, firstName, LEVEL_LABEL, levelOf } from "@/lib/client/labels";
import { Avatar } from "./Avatar";
import { Meta } from "./Meta";

const FIRST = 12;

type Props = {
  targets: Target[]; people: Record<string, Person>; near: Record<string, Near[]>; edges: Record<string, Edge>;
  knows: Record<string, Know>; suggested: Record<string, { dId: string; edgeId: string }[]>; dismissed: Record<string, true>;
  seen?: Record<string, Seen[]>;
  loading: boolean;
  only?: string; onOnly(dId?: string): void;
  onPerson(id: string): void;
  onSeen?(dId: string, name: string): Promise<string | null>;   // the known-name check; an error or null
};

export function PeopleList({ targets, people, near, edges, knows, suggested, dismissed, seen = {}, loading, only, onOnly, onPerson, onSeen }: Props) {
  const [all, setAll] = useState(false);
  const rows = peopleRows(targets, near, suggested, dismissed, knows, only, people);
  const unverified = onSeen ? seenRows(targets, seen, people, only) : [];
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

      {!rows.length && !unverified.length ? (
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
                  <Avatar name={p.name} photoUrl={p.photoUrl} className="h-10 w-10 shrink-0 bg-soft text-[13px] font-semibold" />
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
      {unverified.length > 0 && onSeen && (
        <section className="pl-seen" aria-label="Seen on a page, not verified">
          <p className="pl-seen-head">
            <span className="font-semibold text-ink">Also seen on their pages</span>
            <span>Not verified. Tap anyone you know and we'll check.</span>
          </p>
          <ul className="pl-list">
            {unverified.map(r => <SeenItem key={`${r.dId}|${r.name}`} r={r} near={only ? undefined : nameOf(r.dId)} onSeen={onSeen} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

// One unverified name: no ring, no link drawn. A tap asks the server to prove they work at the
// target's org; on proof they're added and tapped (and this row goes), else the reason shows.
function SeenItem({ r, near, onSeen }: { r: SeenRow; near?: string; onSeen(dId: string, name: string): Promise<string | null> }) {
  const [state, setState] = useState<"idle" | "checking" | string>("idle");
  const check = async () => {
    setState("checking");
    const err = await onSeen(r.dId, r.name).catch(() => "Couldn't check right now");
    setState(err ?? "idle");
  };
  return (
    <li>
      <button type="button" data-seen={r.name} onClick={check} disabled={state === "checking"} title={`“${r.quote}”`} className="pl-row seen">
        <Avatar name={r.name} className="pl-seen-face h-10 w-10 shrink-0 rounded-full text-[13px]" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{r.name}</span>
          <span className="block truncate text-[13px] text-muted">
            {state === "checking" ? "Checking…" : state !== "idle" ? state : r.role ? `${r.role}, seen on ${r.host}` : `Seen on ${r.host}`}
          </span>
        </span>
        <span className="pl-side">
          <span className="pl-badge">Unverified</span>
          {near && <span className="pl-near">Near {near}</span>}
        </span>
      </button>
    </li>
  );
}
