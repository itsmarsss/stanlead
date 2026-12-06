"use client";
// One ranked path (06 § Components → PathItem): the chain You → Jordan → Maya with a receipt
// on every link, the match % (fit), the weakest link, the why sentence, and badges.
import type { Know, Path, Person } from "@/lib/types";
import { edgesBetween, firstName, pct } from "@/lib/client/labels";
import { SourceChip } from "./SourceChip";

const BADGE: Record<Path["flags"][number] | "company", string> = {
  unsure: "you sounded unsure", dormant: "dormant tie", company: "same company",
};

export const nameOf = (people: Record<string, Person>, id: string) => id === "a" ? "You" : people[id]?.name ?? id;

// The receipts for each hop: your tap (with any public A–B evidence), then the public B–D link.
export function hops(path: Path, people: Record<string, Person>, knows: Record<string, Know>) {
  const byId = Object.fromEntries(path.edges.map(e => [e.id, e]));
  return path.nodes.slice(1).map((to, i) => {
    const from = path.nodes[i];
    const edges = edgesBetween(byId, from, to);
    const tapped = from === "a" ? knows[to] : undefined;
    const org = !edges.length && path.kind === "company" && i === path.nodes.length - 2 ? path.orgEvidence : undefined;
    return { from, to, label: `${from === "a" ? "You" : firstName(people[from]?.name)} → ${firstName(people[to]?.name)}`, edges, tapped, org };
  });
}

export function PathItem({ path, people, knows, rank, selected, onSelect }: {
  path: Path; people: Record<string, Person>; knows: Record<string, Know>; rank: number; selected: boolean; onSelect: () => void;
}) {
  const badges = [...path.flags, ...(path.kind === "company" ? ["company" as const] : [])];
  const d = people[path.nodes.at(-1)!];
  return (
    <article data-path={path.id} onClick={onSelect}
      className={`rise cursor-pointer rounded-[22px] bg-surface p-4 transition duration-200 sm:p-5 ${selected
        ? "shadow-[0_0_0_2px_var(--accent),0_14px_34px_-14px_rgb(214_31_105/.45)]" : "shadow-card ring-1 ring-line hover:-translate-y-0.5 hover:shadow-lift"}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-[15px] font-bold ${selected ? "bg-accent text-white" : "bg-soft text-ink/70"}`}>{rank}</span>
        <h3 className="min-w-0 flex-1">
          <button type="button" aria-pressed={selected} onClick={e => { e.stopPropagation(); onSelect(); }}
            className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg text-left font-display text-[21px] font-bold leading-snug">
            {path.nodes.map((id, i) => (
              <span key={id} className="flex items-center gap-1.5">
                {i > 0 && <span aria-label="to" className={selected ? "text-accent" : "text-muted"}>→</span>}
                <span className={id === "a" ? "text-muted" : ""}>{nameOf(people, id)}</span>
              </span>
            ))}
          </button>
          {d?.org && <span className="mt-0.5 block text-[14px] text-muted">{[d.headline, d.org].filter(Boolean).join(" · ")}</span>}
        </h3>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[13px] font-bold ${selected ? "bg-accent-soft text-accent-strong" : "bg-soft text-ink/80"}`}>{pct(path.fit)} match</span>
      </div>

      <ul className="mt-3.5 flex flex-col gap-2 sm:pl-11">
        {hops(path, people, knows).map(h => (
          <li key={h.to} className="flex flex-wrap items-center gap-1.5 text-[15px]">
            <span className="font-semibold">{h.label}</span>
            {h.from === "a" && <span className="text-muted">{h.tapped ? `you know them ${h.tapped.closeness === 3 ? "well" : "a bit"}` : "you tapped them"}</span>}
            {h.edges.map(e => <SourceChip key={e.id} edge={e} size="sm" />)}
            {h.org && <SourceChip orgEvidence={h.org} org={people[h.to]?.org} size="sm" />}
          </li>
        ))}
      </ul>

      <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-[14px] sm:ml-11"><span className="font-bold text-warn">Weakest link</span> · {path.weakest.label}</p>
      {path.why && <p className="mt-2 text-[15px] text-muted sm:pl-11">{path.why}</p>}
      {selected && (
        <a href="#messages" onClick={e => e.stopPropagation()} className="btn btn-outline btn-sm mt-3 w-full lg:hidden">
          Messages and Path Card <span aria-hidden>↓</span>
        </a>
      )}
      {badges.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5 sm:pl-11">
          {badges.map(b => <span key={b} className="rounded-full bg-soft px-2.5 py-0.5 text-[13px] font-semibold text-muted">{BADGE[b]}</span>)}
        </p>
      )}
    </article>
  );
}
