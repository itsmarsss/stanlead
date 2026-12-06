export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { findPinned } from "@/lib/db";
import { DemoLabel } from "@/lib/schemas";

// GET the pinned run's profile and goal, for /?demo=<label> (07 § Pinning demo runs). Submitting
// them (mode auto) replays that run, because a pinned run wins for its run key. The run id is
// not returned: on the public host it would hand anyone the run (its snapshot, taps, card tokens).
export async function GET(_req: Request, { params }: { params: Promise<{ label: string }> }) {
  const label = DemoLabel.safeParse(decodeURIComponent((await params).label));
  const snap = label.success ? findPinned(label.data) : undefined;
  if (!snap) return Response.json({ error: "No pinned demo with that label" }, { status: 404 });
  return Response.json({ profile: snap.profile, goal: snap.goal });
}
