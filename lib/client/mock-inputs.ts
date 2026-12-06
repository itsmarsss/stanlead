// What the recorded mock run was started with, so the Mock data switch can fill every field and
// the results match what you see typed. Read from the fixture (never hard-coded demo data).
import card from "@/eval/fixtures/demo-card.json";
import type { Profile } from "@/lib/types";

export type MockInputs = { profile: Profile; goal: string; knows: string[] };

const a = card.people.a;
// The people between A and D on the recorded path: the ones A tapped.
const tapped = card.path.nodes.slice(1, -1).map(id => (card.people as Record<string, { name: string }>)[id]?.name).filter(Boolean) as string[];

export const MOCK_INPUTS: MockInputs = {
  profile: { name: a.name, about: card.a.about, links: [...a.urls] },
  goal: card.goal,
  knows: tapped,
};
