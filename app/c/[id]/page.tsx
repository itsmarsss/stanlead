// The Path Card (06 § Path Card pages): server-rendered from the card store; `?k=` with the
// valid bridge token opens the bridge view, anything else the target view. The token is only
// handed to the client when it's valid, and the page sends no Referer, so the bridge's link
// never leaks to a source it opens.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PathCardView } from "@/components/PathCardView";
import { DEMO_CARD_ID, demoCard, getPublicCard } from "@/lib/cards";
import type { PublicCard } from "@/lib/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ k?: string | string[] }> };

async function load({ params, searchParams }: Props): Promise<{ card?: PublicCard; k?: string }> {
  const { id } = await params;
  const raw = (await searchParams).k;
  const k = Array.isArray(raw) ? raw[0] : raw;
  const card = id === DEMO_CARD_ID ? await demoCard(k) : getPublicCard(id, k);
  return { card, k: card?.bridge ? k : undefined };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { card } = await load(props);
  const base: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
  if (!card) return { ...base, title: "Path Card · Bridge" };
  const a = card.people[card.path.nodes[0]]?.name ?? card.a.name;
  const d = card.people[card.path.nodes.at(-1)!]?.name;
  return {
    ...base,
    title: card.bridge ? `${a} is asking for an intro · Bridge` : `${a} would like to talk · Bridge`,
    description: d ? `A Path Card from ${a} to ${d}, with a source for every link.` : undefined,
  };
}

export default async function PathCardPage(props: Props) {
  const { card, k } = await load(props);
  if (!card) notFound();
  return <PathCardView initial={card} token={k} />;
}
