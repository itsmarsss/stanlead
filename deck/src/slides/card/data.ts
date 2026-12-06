// Everything the slide shows about the card, read off the mock Path Card (eval/fixtures/demo-card.json).
import { pathCard } from "../../content/mock";

const people = pathCard.people as Record<string, { name: string; headline?: string; org?: string }>;
const [aId, bId, dId] = pathCard.path.nodes;
const domain = (u: string) => new URL(u).hostname.replace(/^www\./, "");
const first = (n: string) => n.split(/\s+/)[0];

export const A = { ...people[aId], about: pathCard.a.about, first: first(people[aId].name) };
export const B = { ...people[bId], first: first(people[bId].name) };
export const D = { ...people[dId], first: first(people[dId].name) };
export const initials = (n: string) => n.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();

// Receipts on the B → D hop (the A → B hop is the creator's own pick: "she knows Jordan").
export const receipts = pathCard.path.edges.map(e => domain(e.evidenceUrl));
export const goal = pathCard.goal.charAt(0).toLowerCase() + pathCard.goal.slice(1);
// Her own voice drops the greeting (the fixture has no greeting-free variant), so trim only the salutation.
const bare = pathCard.toD.replace(/^(hi|hey|hello|dear)\b[^,]*,\s*/i, "");
export const toD = bare.charAt(0).toUpperCase() + bare.slice(1);
export const vouchDate = new Date(pathCard.vouch.at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
// The brief shows the creator's Stan page as stan.store/<handle> (the fixture uses a placeholder domain).
export const storeChip = `stan.store/${pathCard.creator.handle.replace(/^@/, "")}`;
