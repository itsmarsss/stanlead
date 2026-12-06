// Dev-only backend lab: start a run, watch every event, tap people, find paths and make a card,
// with plain HTML and the same API calls as the real client. Served only when ALLOW_MOCK=1.
import { notFound } from "next/navigation";
import { getEnv } from "@/lib/env";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Lab, type LabProfile } from "./Lab";

export const dynamic = "force-dynamic";

export default function LabPage() {
  if (!getEnv().ALLOW_MOCK) notFound();
  return <Lab profiles={localProfiles()} />;
}

// dev/lab-profiles.local.json: { "id": { label, goal, links, name, about, knows } }. Gitignored.
function localProfiles(): Record<string, LabProfile> | undefined {
  try { return JSON.parse(readFileSync(join(process.cwd(), "dev/lab-profiles.local.json"), "utf8")); } catch { return undefined; }
}
