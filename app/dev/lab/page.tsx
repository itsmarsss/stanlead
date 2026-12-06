// Dev-only backend lab: start a run, watch every event, tap people, find paths and make a card,
// with plain HTML and the same API calls as the real client. Served only when ALLOW_MOCK=1.
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { Lab } from "./Lab";

export const dynamic = "force-dynamic";

export default function LabPage() {
  if (!getEnv().ALLOW_MOCK) notFound();
  return <Lab />;
}
