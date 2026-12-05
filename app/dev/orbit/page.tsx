// Dev-only orbit tuning page (#18): the OrbitView fed from the recorded phase-1 fixture, with
// Stream and Tap random. Served only when ALLOW_MOCK=1.
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { loadPhase } from "@/lib/mock/fixtures";
import { OrbitLab } from "./OrbitLab";

export const dynamic = "force-dynamic";

export default async function OrbitDevPage() {
  if (!getEnv().ALLOW_MOCK) notFound();
  return <OrbitLab events={await loadPhase(1)} />;
}
