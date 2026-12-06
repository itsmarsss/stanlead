"use client";
// One ranked path (06 § Components → PathItem): the chain You → Jordan → Maya with a receipt
// on every link, the match % (fit), the weakest link, the why sentence, and badges.
import type { Know, Path, Person } from "@/lib/types";
import { edgesBetween, firstName, pct } from "@/lib/client/labels";
import { SourceChip } from "./SourceChip";
import { Meta } from "./Meta";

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
      className={`lift group w-full cursor-pointer rounded-card border-[2.5px] border-ink bg-cream p-5 ${selected
        ? "shadow-[5px_6px_0_var(--accent)]" : "shadow-[3px_4px_0_var(--ink)] hover:shadow-[4px_6px_0_var(--ink)]"}`}>
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 flex-1">
          <span className="mb-1 block text-[13px] font-medium text-muted">Path {rank}</span>
          <button type="button" aria-pressed={selected} onClick={e => { e.stopPropagation(); onSelect(); }}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded text-left font-display text-[22px] font-extrabold leading-snug">
            {path.nodes.map((id, i) => (
              <span key={id} className="flex items-center gap-2">
                {i > 0 && <span aria-label="to" className={`nudge ${selected ? "text-accent" : "text-muted"}`}>→</span>}
                <span className={id === "a" ? "text-muted" : ""}>{nameOf(people, id)}</span>
              </span>
            ))}
          </button>
          {d?.org && <span className="mt-1 block text-[14px] font-normal text-muted"><Meta parts={[d.headline, d.org]} /></span>}
        </h3>
        <span className={`shrink-0 text-[15px] font-semibold ${selected ? "text-accent" : ""}`}>{pct(path.fit)} match</span>
      </div>

      <ul className="mt-4 flex flex-col gap-2 border-t-[2.5px] border-dashed border-ink/25 pt-4">
        {hops(path, people, knows).map(h => (
          <li key={h.to} className="flex flex-wrap items-center gap-2 text-[15px]">
            <span className="font-medium">{h.label}</span>
            {h.from === "a" && <span className="text-muted">{h.tapped ? `you know them ${h.tapped.closeness === 3 ? "well" : "a bit"}` : "you tapped them"}</span>}
            {h.edges.map(e => <SourceChip key={e.id} edge={e} size="sm" />)}
            {h.org && <SourceChip orgEvidence={h.org} org={people[h.to]?.org} size="sm" />}
          </li>
        ))}
      </ul>

      <p className="mt-4 text-[15px]"><Meta parts={[<span key="w" className="font-semibold text-warn">Weakest link</span>, <span key="l" className="text-muted">{path.weakest.label}</span>]} /></p>
      {path.why && <p className="mt-1 text-[15px] text-muted">{path.why}</p>}
      {badges.length > 0 && (
        <p className="mt-3 text-[14px] text-muted"><Meta parts={badges.map(b => BADGE[b])} /></p>
      )}
      {selected && (
        <a href="#messages" onClick={e => e.stopPropagation()} className="btn btn-outline btn-sm mt-4 w-full lg:hidden">
          Messages and Path Card
        </a>
      )}
    </article>
  );
}
