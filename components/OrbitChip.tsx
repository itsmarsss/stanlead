"use client";
// One person on the orbit (06 § Orbit view → Chip): a ~168 × 44 pill with a photo or initials, the name
// in bold and a sub-line. Suggested = accent glow; known = filled accent, check, closeness dots.
import { forwardRef } from "react";
import type { Person, Ring } from "@/lib/types";
import { Avatar } from "./Avatar";
import { Meta } from "./Meta";

export type ChipState = "default" | "suggested" | "known";

export function ClosenessDots({ closeness, light }: { closeness: 1 | 2 | 3; light?: boolean }) {
  return (
    <span className="flex gap-0.5" aria-hidden>
      {[1, 2, 3].map(i => (
        <span key={i} className={`h-1.5 w-1.5 rounded-full ${i <= closeness
          ? light ? "bg-white" : "bg-accent"
          : light ? "bg-white/35" : "bg-line"}`} />
      ))}
    </span>
  );
}

type Props = {
  person: Person; state: ChipState; ring: Ring; label: string;
  closeness?: 1 | 2 | 3;
  onClick: () => void;
  wide?: boolean;            // full-width row, for the narrow-screen list
};

export const OrbitChip = forwardRef<HTMLButtonElement, Props>(function OrbitChip(
  { person, state, ring, label, closeness, onClick, wide }, ref,
) {
  const known = state === "known";
  const suggested = state === "suggested";
  const tone = known
    ? "border-ink bg-accent text-white shadow-[3px_4px_0_var(--ink)]"
    : suggested
      ? "border-accent bg-cream text-ink shadow-[0_0_0_4px_var(--butter),3px_4px_0_4px_var(--accent)]"
      : ring === "org"
        ? "border-ink/45 bg-cream text-ink/85 hover:text-ink"
        : "border-ink bg-cream text-ink shadow-[2px_3px_0_var(--ink)]";
  const sub = suggested ? "We think you know them" : label;
  const status = known ? `, you know them ${closeness === 3 ? "well" : "a bit"}` : suggested ? ", we think you know them" : "";
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      data-person={person.id}
      aria-label={`${person.name}${label ? `, ${label.split(" · ").join(", ")}` : ""}${status}`}
      className={`group flex h-11 ${wide ? "w-full" : "w-[168px]"} items-center gap-2 rounded-full border-[2.5px] pl-1 pr-3 text-left transition duration-200 hover:-translate-y-0.5 hover:-rotate-1 hover:border-ink active:scale-[.98] ${tone}`}
    >
      {/* A known chip keeps its check: the tap is the information there, not the face. */}
      <Avatar name={person.name} photoUrl={person.photoUrl} showPhoto={!known}
        className={`h-8 w-8 rounded-full border-2 border-ink text-[13px] font-bold ${known
          ? "bg-white text-accent" : suggested ? "bg-accent-soft text-accent-strong" : "bg-paper text-ink"}`}>
        {known ? (
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" /></svg>
        ) : undefined}
      </Avatar>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-[15px] font-bold">{person.name}</span>
        <span className="flex min-w-0 items-center gap-1.5">
          {known && closeness && <ClosenessDots closeness={closeness} light />}
          <span className={`truncate text-[12px] ${known ? "text-white/90" : suggested ? "font-medium text-accent-strong" : "text-muted"}`}><Meta parts={sub} /></span>
        </span>
      </span>
    </button>
  );
});
