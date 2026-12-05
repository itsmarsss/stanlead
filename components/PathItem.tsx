"use client";
// One ranked path (06 § Components → PathItem): the chain You → Jordan → Maya with a receipt
// on every link, Fit %, the weakest link, the why sentence, and badges.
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
      className={`rise cursor-pointer rounded-2xl border bg-surface p-4 transition-shadow ${selected
        ? "border-accent shadow-[0_0_0_1px_var(--accent),0_8px_24px_rgb(79_70_229/.12)]" : "border-line shadow-card hover:border-ink/30"}`}>
      <div className="flex items-start gap-3">
        <span aria-hidden className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold ${selected ? "bg-accent text-white" : "bg-[#F1F1EE] text-ink/70"}`}>{rank}</span>
        <h3 className="min-w-0 flex-1">
          <button type="button" aria-pressed={selected} onClick={e => { e.stopPropagation(); onSelect(); }}
            className="flex flex-wrap items-center gap-x-1.5 text-left text-[20px] font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-accent">
            {path.nodes.map((id, i) => (
              <span key={id} className="flex items-center gap-1.5">
                {i > 0 && <span aria-label="to" className={selected ? "text-accent" : "text-muted"}>→</span>}
                <span className={id === "a" ? "text-muted" : ""}>{nameOf(people, id)}</span>
              </span>
            ))}
          </button>
          {d?.org && <span className="block text-sm text-muted">{[d.headline, d.org].filter(Boolean).join(" · ")}</span>}
        </h3>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold ${selected ? "bg-accent-soft text-accent" : "bg-[#F1F1EE]"}`}>Fit {pct(path.fit)}</span>
      </div>

      <ul className="mt-3 flex flex-col gap-1.5 pl-10">
        {hops(path, people, knows).map(h => (
          <li key={h.to} className="flex flex-wrap items-center gap-1.5 text-[15px]">
            <span className="font-medium">{h.label}:</span>
            {h.from === "a" && <span className="text-muted">{h.tapped ? `you know them ${h.tapped.closeness === 3 ? "well" : "a bit"}` : "you tapped them"}</span>}
            {h.edges.map(e => <SourceChip key={e.id} edge={e} size="sm" />)}
            {h.org && <SourceChip orgEvidence={h.org} org={people[h.to]?.org} size="sm" />}
          </li>
        ))}
      </ul>

      <p className="mt-2.5 pl-10 text-[15px]"><span className="font-semibold text-warn">Weakest link</span> · {path.weakest.label}</p>
      {path.why && <p className="mt-1 pl-10 text-[15px] text-muted">{path.why}</p>}
      {badges.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5 pl-10">
          {badges.map(b => <span key={b} className="rounded-full border border-line px-2 py-0.5 text-[13px] font-medium text-muted">{BADGE[b]}</span>)}
        </p>
      )}
    </article>
  );
}
