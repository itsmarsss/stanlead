// The Path Card (06 § Path Card pages): server-rendered from the card store; `?k=` with the
// valid bridge token opens the bridge view, anything else the target view. The token is only
// handed to the client when it's valid, and the page sends no Referer, so the bridge's link
// never leaks to a source it opens.
import { PressFeedback } from "@/components/ScreenFade";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PathCardView } from "@/components/PathCardView";
import { DEMO_CARD_ID, demoCard, getPublicCard } from "@/lib/cards";
import { getEnv } from "@/lib/env";
import { ogSummary } from "@/lib/og";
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

// Titles and the preview (opengraph-image.tsx) come from the target view's facts, and URLs are
// built from the request's origin, never its query, so the bridge token can't reach a meta tag.
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { card } = await load(props);
  const base: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer", metadataBase: await origin() };
  // `absolute`: these titles already end in "· StanLead", so the layout's template must not add it again.
  if (!card) return { ...base, title: { absolute: "Path Card · StanLead" } };
  const og = ogSummary(card);
  return {
    ...base,
    title: { absolute: card.bridge ? `${og.chain[0]} is asking for an intro · StanLead` : og.title },
    description: og.description,
    openGraph: { title: og.title, description: og.description, siteName: "StanLead", type: "website" },
    twitter: { card: "summary_large_image", title: og.title, description: og.description },
  };
}

// The preview image needs an absolute URL a chat app can fetch: PUBLIC_BASE_URL when set, else
// the host the link was opened on (as card links do, lib/cards.ts publicBase).
async function origin(): Promise<URL | undefined> {
  if (process.env.PUBLIC_BASE_URL?.trim()) return new URL(getEnv().PUBLIC_BASE_URL);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return undefined;
  const local = /^(localhost|127\.|\[::1\])/.test(host);
  const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() ?? (local ? "http" : "https");
  try { return new URL(`${proto}://${host}`); } catch { return undefined; }
}

export default async function PathCardPage(props: Props) {
  const { card, k } = await load(props);
  if (!card) notFound();
  return <><PressFeedback /><PathCardView initial={card} token={k} /></>;
}
