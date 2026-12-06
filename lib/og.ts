// What a Path Card's link preview says (#28, 06 § Path Card pages). Pure. Built only from the
// target view's facts (names on the path, the rung, the vouch), never `toB` or the token, so the
// preview is the same whichever link was pasted.
import type { PublicCard, Rung } from "./types";

export const RUNG_LABEL: Record<Rung, string> = {
  found: "Found", confirmed: "Confirmed", vouched: "Vouched", accepted: "Accepted",
};

export type OgSummary = {
  chain: string[];          // A → (B → (C →)) D
  rung: Rung; rungLabel: string;
  vouchedBy?: string;       // B's name, when B said Intro or Mention me
  target?: string; org?: string;
  title: string; description: string;
};

export function ogSummary(card: PublicCard): OgSummary {
  const nameOf = (id: string, i: number) => card.people[id]?.name ?? (i === 0 ? card.a.name : "Someone");
  const chain = card.path.nodes.map(nameOf);
  const [a] = chain;
  const target = chain.length > 1 ? chain[chain.length - 1] : undefined;
  const org = card.people[card.path.nodes.at(-1) ?? ""]?.org;
  const b = card.path.nodes.length >= 3 ? chain[1] : undefined;
  const vouched = card.vouch && (card.vouch.level === "intro" || card.vouch.level === "mention");
  const vouchedBy = vouched && b ? b : undefined;
  const title = target ? `${a} would like to talk with ${target} · StanLead` : `${a} would like to talk · StanLead`;
  const via = b ? ` through ${b}` : "";
  const description = target
    ? `A Path Card from ${a} to ${target}${via}, with a source for every link.${vouchedBy ? ` Vouched by ${vouchedBy}.` : ""}`
    : "A Path Card on StanLead, with a source for every link.";
  return { chain, rung: card.rung, rungLabel: RUNG_LABEL[card.rung], vouchedBy, target, org, title, description };
}
