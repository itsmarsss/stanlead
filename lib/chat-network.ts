// The chat's LinkedIn-graph tools (D56): look her network up before searching the web, say how big
// it is and what's being indexed, and queue an index job for her extension. Server tools: they read
// what her browser already sent (li_people / li_links), and index_network only queues a job her
// extension claims while it's open. Cards are built from the stored rows, never from the model.
import { z } from "zod";
import { type ChatCtx, type PersonCard, ToolError, type ToolDef } from "./chat";
import { queueJob, status } from "./li-graph";
import { lookup, type GraphPerson } from "./li-store";

const NETWORK_CARDS = 6;
const DEGREE = { 1: "1st", 2: "2nd", 3: "3rd" } as const;
const t = <A extends z.ZodTypeAny>(d: Omit<ToolDef, "args" | "run"> & { args: A; run(ctx: ChatCtx, a: z.infer<A>): Promise<unknown> }): ToolDef => d as unknown as ToolDef;
const names = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** "Your LinkedIn connection" / "2nd degree: Alice Chen and Bob Li know them (your LinkedIn)" / "3rd degree on your LinkedIn". */
export function graphWhy(p: GraphPerson): string {
  if (p.degree === 1) return "Your LinkedIn connection";
  if (p.degree === 2 && p.bridges.length) return `2nd degree: ${names(p.bridges.slice(0, 3).map(b => b.name))}${p.bridges.length > 3 ? ` and ${p.bridges.length - 3} more` : ""} ${p.bridges.length === 1 ? "knows" : "know"} them (your LinkedIn)`;
  return `${DEGREE[p.degree]} degree on your LinkedIn`;
}

export function graphCard(p: GraphPerson): PersonCard {
  return {
    kind: "person", id: `li:${p.url}`, name: p.name, ...(p.headline ? { role: p.headline } : {}), ...(p.org ? { org: p.org } : {}),
    why: graphWhy(p), sourceUrl: p.url, sourceLabel: "your LinkedIn", ...(p.degree === 1 ? { status: "known" as const } : p.degree === 2 ? { status: "near" as const } : {}), actions: [],
    ...(p.photoUrl ? { photoUrl: p.photoUrl } : {}),
  };
}

async function networkLookup(ctx: ChatCtx, a: { name?: string; org?: string }) {
  const q = [a.name, a.org].filter(Boolean).join(" ").trim();
  if (!q) throw new ToolError("network_lookup needs a name or an org");
  let people = lookup(ctx.ownerKey, { q });
  // "Ana at Shopify": a name and an org that no one row holds both of → the org alone still answers "who do I know at X".
  if (!people.length && a.name && a.org) people = lookup(ctx.ownerKey, { q: a.org });
  for (const p of people.slice(0, NETWORK_CARDS)) ctx.emit({ type: "card", card: graphCard(p) });
  const s = status(ctx.ownerKey);
  return {
    matches: people.length,
    people: people.slice(0, 15).map(p => ({ name: p.name, degree: p.degree, role: p.headline, org: p.org, location: p.location,
      ...(p.bridges.length ? { bridges: p.bridges.slice(0, 5).map(b => b.name) } : {}) })),
    graph: { first: s.people[1], second: s.people[2], third: s.people[3] },
    ...(people.length ? {} : { note: s.people[1] + s.people[2] ? "Nobody in their LinkedIn graph matches yet; index_network can read around this org or name." : "Their LinkedIn graph is empty: LinkedIn may be off or not synced yet." }),
  };
}

async function networkStatus(ctx: ChatCtx) {
  const s = status(ctx.ownerKey);
  return {
    people: { first: s.people[1], second: s.people[2], third: s.people[3] }, links: s.links,
    lastSync: s.lastSync ? new Date(s.lastSync).toISOString().slice(0, 10) : null,
    jobs: s.jobs.map(j => j.label), recent: s.recent.map(j => j.label),
  };
}

async function indexNetwork(ctx: ChatCtx, a: { keyword: string; degree?: 2 | 3 }) {
  if (!ctx.linkedin) throw new ToolError("LinkedIn is off. The user can turn on \"Use my LinkedIn too\" in the menu.");
  const r = queueJob(ctx.ownerKey, { kind: "index", keyword: a.keyword, degree: a.degree ?? 2, source: "chat" });
  if (r.queued) ctx.emit({ type: "progress", text: `Queued: indexing your network around ${a.keyword}` });
  return r.queued
    ? { queued: true, label: r.job ? `Indexing around ${a.keyword} (${a.degree ?? 2}${a.degree === 3 ? "rd" : "nd"} degree), up to ${r.job.maxPages} pages; it runs in their browser over the next minutes` : undefined }
    : { queued: false, why: r.why };
}

export const NETWORK_TOOLS: ToolDef[] = [
  t({ name: "network_lookup", sig: "name?, org?", does: "Looks the user's own LinkedIn graph up (1st-degree connections, 2nd-degree people with which of their connections know them, 3rd): who they know at an org, or how they're connected to a person. Instant.",
    args: z.object({ name: z.string().trim().min(2).max(100).optional(), org: z.string().trim().min(2).max(100).optional() }), run: networkLookup }),
  t({ name: "network_status", sig: "", does: "How big the user's LinkedIn graph is (people by degree, last sync) and what's being indexed right now.",
    args: z.object({}).passthrough(), run: networkStatus }),
  t({ name: "index_network", sig: "keyword, degree?: 2 | 3", does: "Queues a read of the user's LinkedIn around an org, school or name (2nd degree by default; 3 for 3rd+), run by their browser in the background; network_lookup sees the result when it's done.",
    args: z.object({ keyword: z.string().trim().min(2).max(100), degree: z.union([z.literal(2), z.literal(3)]).optional() }), linkedin: true, run: indexNetwork }),
];
