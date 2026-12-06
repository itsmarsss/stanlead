// Chains A → B → C → D (D50): found only through a tapped B and checked links, scored with the
// hop penalty, explained and written hop by hop.
import { describe, expect, it } from "vitest";
import { buildGraph, findPaths } from "./graph";
import { lintMessages, repairMessages } from "./messages.lint";
import { messagesInput, toMessages } from "./messages";
import { messagesPrompt } from "./prompts/messages";
import { HOP_PENALTY, ratePath, scorePath } from "./score";
import { rankPaths, templateWhy, whyInput } from "./steps/6-rank";
import { emptySnapshot } from "./testing/ctx";
import type { Edge, Know, Messages, Person, RunSnapshot, Target } from "./types";

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });
const edge = (id: string, from: string, to: string, extra: Partial<Edge> = {}): Edge => ({
  id, from, to, relation: "coauthored", evidenceUrl: `https://papers.example/${id}`,
  evidenceQuote: "a quote long enough to pass the checks", evidenceVia: "page",
  pageDate: "unknown", confidence: .9, foundVia: [], ...extra,
});
const know = (personId: string, closeness: 1 | 2 | 3 = 2): Know => ({ personId, closeness, at: 1 });
const ev = (who: string) => ({ url: "https://shop.example/team", quote: `${who} is a product lead at Shopify` });

const people: Record<string, Person> = {
  a: person("a", "Kenny Ro"),
  lorinda: person("lorinda", "Lorinda Chaney", { org: "Shopify", headline: "Product Manager" }),
  nikolai: person("nikolai", "Nikolai Garnett", { org: "Shopify", orgEvidence: ev("Nikolai Garnett") }),
  priya: person("priya", "Priya Rao", { headline: "Researcher" }),
  sam: person("sam", "Sam Lee"),
};
const bc = edge("bc", "nikolai", "priya", { evidenceQuote: "Nikolai Garnett co-wrote the payments paper with Priya Rao" });
const cd = edge("cd", "priya", "lorinda", { relation: "worked_with", confidence: .8, evidenceUrl: "https://blog.example/cd", evidenceQuote: "Priya Rao worked with Lorinda Chaney on the merchant study" });

describe("findPaths: chains (D50)", () => {
  it("finds A → B → C → D when B is tapped and B–C, C–D are verified edges", () => {
    const g = buildGraph(people, [bc, cd]);
    const paths = findPaths(g, "a", ["lorinda"], { nikolai: know("nikolai") });
    const chain = paths.find(p => p.kind === "chain")!;
    expect(chain.nodes).toEqual(["a", "nikolai", "priya", "lorinda"]);
    expect(chain.edges.map(e => e.id)).toEqual(["bc", "cd"]);
    expect(chain.orgLink).toBeUndefined();
  });

  it("never forms a chain through an untapped first hop (rule 2)", () => {
    const g = buildGraph(people, [bc, cd]);
    expect(findPaths(g, "a", ["lorinda"], {})).toEqual([]);
    // Tapping C instead gives the honest one-hop path, not a chain through anyone.
    expect(findPaths(g, "a", ["lorinda"], { priya: know("priya") }).map(p => p.kind)).toEqual(["direct"]);
  });

  it("never forms a chain over an unverified hop (rule 1)", () => {
    // No B–C edge and no checked shared org: Priya has no org evidence.
    expect(findPaths(buildGraph(people, [cd]), "a", ["lorinda"], { nikolai: know("nikolai") }).filter(p => p.kind === "chain")).toEqual([]);
    // No C–D link.
    expect(findPaths(buildGraph(people, [bc]), "a", ["lorinda"], { nikolai: know("nikolai") }).filter(p => p.kind === "chain")).toEqual([]);
    // A shared org counts only when both sides carry checked org evidence.
    const sam = person("sam", "Sam Lee", { org: "Shopify" });
    const g = buildGraph({ ...people, sam }, [edge("sd", "sam", "lorinda")]);
    expect(findPaths(g, "a", ["lorinda"], { nikolai: know("nikolai") }).filter(p => p.kind === "chain")).toEqual([]);
    const g2 = buildGraph({ ...people, sam: { ...sam, orgEvidence: ev("Sam Lee") } }, [edge("sd", "sam", "lorinda")]);
    const org = findPaths(g2, "a", ["lorinda"], { nikolai: know("nikolai") }).find(p => p.kind === "chain")!;
    expect(org.nodes).toEqual(["a", "nikolai", "sam", "lorinda"]);
    expect(org.orgLink).toBe(1);
    expect(org.orgEvidence).toEqual(ev("Nikolai Garnett"));
  });

  it("skips a C who is a target, A, or someone A tapped, and a B linked to D directly", () => {
    const g = buildGraph(people, [bc, cd]);
    expect(findPaths(g, "a", ["lorinda", "priya"], { nikolai: know("nikolai") }).filter(p => p.kind === "chain")).toEqual([]);
    expect(findPaths(g, "a", ["lorinda"], { nikolai: know("nikolai"), priya: know("priya") }).filter(p => p.kind === "chain")).toEqual([]);
    const direct = buildGraph(people, [bc, cd, edge("bd", "nikolai", "lorinda")]);
    expect(findPaths(direct, "a", ["lorinda"], { nikolai: know("nikolai") }).map(p => p.kind)).toEqual(["direct"]);
  });
});

const target = (p: Person, fit: number): Target => ({ person: p, fit, fitReason: "", sourceUrl: "https://shop.example/careers", sourceQuote: "", named: false });

function snap(extra: Partial<RunSnapshot>): RunSnapshot {
  return { ...emptySnapshot({ name: "Kenny Ro", links: [] }, "PM chat at Shopify"), people: structuredClone(people), ...extra };
}

describe("scoring chains", () => {
  it("costs HOP_PENALTY per hop past the second", () => {
    expect(HOP_PENALTY).toBe(0.6);
    expect(scorePath(1, [0.7, 0.8], false)).toBeCloseTo(0.7);
    expect(scorePath(1, [0.7, 0.9, 0.8], false)).toBeCloseTo(0.7 * 0.6);
  });

  it("a strong one-hop path outranks a chain", () => {
    const s = snap({
      targets: [target(people.lorinda, 0.8)],
      edges: [bc, cd, edge("sd", "sam", "lorinda", { confidence: .8 })],
      knows: { nikolai: know("nikolai"), sam: know("sam") },
    });
    const top = rankPaths(s);
    expect(top.map(p => p.kind)).toEqual(["direct", "chain"]);
    expect(top[0].score).toBeCloseTo(0.8 * 0.7);
    expect(top[1].score).toBeCloseTo(0.8 * 0.7 * 0.6);
  });

  it("a strong chain outranks a weak same-company path (0.12 at a very large org)", () => {
    // 13 more people at Shopify make it very large (D46): Nikolai → Lorinda is a 0.12 company link.
    const crowd = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`s${i}`, person(`s${i}`, `Staff ${i}`, { org: "Shopify" })]));
    const s = snap({ targets: [target(people.lorinda, 0.75)], edges: [bc, cd], knows: { nikolai: know("nikolai") } });
    Object.assign(s.people, crowd);
    const top = rankPaths(s);
    expect(top.map(p => p.kind)).toEqual(["chain", "company"]);
    expect(top[1].score).toBeCloseTo(0.75 * 0.12);
    expect(top[0].score).toBeCloseTo(0.75 * 0.7 * 0.6);
    expect(top[0].linkStrengths).toEqual([0.7, 0.9, 0.8]);
  });

  it("labels the weakest hop and explains each hop with its verb", () => {
    const s = snap({ targets: [target(people.lorinda, 0.75)], edges: [bc, cd], knows: { nikolai: know("nikolai", 3) } });
    const [chain] = rankPaths(s);
    expect(chain.weakest).toEqual({ index: 2, label: "Priya → Lorinda: worked together (blog.example)" });
    expect(templateWhy(chain, s)).toBe("You know Nikolai well; Nikolai and Priya: co-authored (papers.example); Priya and Lorinda: worked together (blog.example).");
    const w = whyInput(chain, s);
    expect(w.kind).toBe("chain");
    expect(w.nodes.map(n => n.name)).toEqual(["You", "Nikolai Garnett", "Priya Rao", "Lorinda Chaney"]);
    expect(w.edges.map(e => e.between)).toEqual([["Nikolai Garnett", "Priya Rao"], ["Priya Rao", "Lorinda Chaney"]]);
  });

  it("demotes a chain to a stale target below every path to a live one", () => {
    const paul = person("paul", "Paul N", { org: "Acme" });
    const s = snap({
      targets: [{ ...target(people.lorinda, 0.9), stale: { reason: "left", kind: "left_org", hookUrl: "https://x.example" } }, target(paul, 0.4)],
      edges: [bc, cd, edge("sp", "sam", "paul", { confidence: .5 })],
      knows: { nikolai: know("nikolai"), sam: know("sam") },
    });
    s.people.paul = paul;
    const top = rankPaths(s);
    expect(top.map(p => p.nodes.at(-1))).toEqual(["paul", "lorinda", "lorinda"]);
    expect(top.slice(1).map(p => p.kind).sort()).toEqual(["chain", "company"]);
  });

  it("rates a hesitant chain at half", () => {
    const s = snap({ targets: [target(people.lorinda, 1)], edges: [bc, cd], knows: { nikolai: know("nikolai") } });
    const [chain] = rankPaths(s);
    const notes = { nikolai: { closenessAdjust: 0 as const, sharedContext: "", lastContact: "recent" as const, willingToAsk: false, hash: "h" } };
    expect(ratePath(chain, { fit: 1, people: s.people, knows: s.knows, notes }).score).toBeCloseTo(0.7 * 0.6 * 0.5);
  });
});

describe("chain messages (D50)", () => {
  const s = snap({ targets: [target(people.lorinda, 0.75)], edges: [bc, cd], knows: { nikolai: know("nikolai") } });
  const [chain] = rankPaths(s);
  const input = messagesInput(s, chain, "generic", undefined, "2026-12-06");

  it("asks B for C, with the C–D evidence apart from the B–C evidence", () => {
    expect(input.kind).toBe("chain");
    expect(input.b?.name).toBe("Nikolai Garnett");
    expect(input.c?.name).toBe("Priya Rao");
    expect(input.edges.map(e => e.url)).toEqual([bc.evidenceUrl]);
    expect(input.cEdges?.map(e => e.url)).toEqual([cd.evidenceUrl]);
    const prompt = messagesPrompt.build(input);
    expect(prompt).toContain("PATH: Kenny Ro -> Nikolai Garnett");
    expect(prompt).toContain("HOW C KNOWS D (evidence): Priya Rao worked with Lorinda Chaney");
    expect(prompt).toContain("never ask Nikolai for an intro to Lorinda");
    expect(prompt).toContain(`"forwardableToD"`);
  });

  const good: Messages = {
    toB: "Hi Nikolai, I saw the payments paper you co-wrote with Priya Rao. Would you introduce me to Priya, who worked with Lorinda Chaney on the merchant study, so I can ask Lorinda about breaking into PM? Totally your call.",
    forwardable: "Kenny Ro is a Waterloo student who hopes to reach Lorinda Chaney about product management. You worked with Lorinda on the merchant study, so I thought of you. Would you be open to passing Kenny's note to Lorinda?",
    forwardableToD: "Nikolai asked me to pass this along: Kenny Ro, a Waterloo student, would value 20 minutes on how you moved into product after the merchant study. Open to a short chat?",
    toD: "Hi Lorinda, your merchant study with Priya Rao is why I'm writing. I'm Kenny, a Waterloo student moving into PM. Would you have 20 minutes for a chat about it?",
    talkingPoints: { withB: ["The payments paper with Priya Rao"], withD: [{ point: "The merchant study with Priya Rao", url: null }] },
    style: "generic",
  };

  it("a chain message that names C passes the chain rules; claiming B knows D fails and is repaired", () => {
    const ok = lintMessages(good, input);
    expect(ok.issues.filter(x => x.rule === "b_knows_d" || x.rule === "c_name")).toEqual([]);
    const bad = { ...good, toB: "Hi Nikolai, you know Lorinda Chaney from Shopify. Would you introduce me to Lorinda for a PM chat? Totally your call." };
    const rules = lintMessages(bad, input).issues.map(x => x.rule);
    expect(rules).toContain("b_knows_d");
    expect(rules).toContain("c_name");
    const fixed = repairMessages(bad, input);
    expect(lintMessages(fixed, input).issues.filter(x => x.rule === "b_knows_d")).toEqual([]);
    const fw = lintMessages({ ...good, forwardable: "I know Lorinda Chaney well. Kenny Ro wants to meet her." }, input).issues.map(x => x.rule);
    expect(fw).toContain("b_knows_d");
  });

  it("keeps C's note to D only on a chain", () => {
    const out = { toB: "x", forwardable: "y", forwardableToD: "z", toD: "w", talkingPoints: {} };
    expect(toMessages(out, "chain", "generic", []).forwardableToD).toBe("z");
    expect(toMessages(out, "direct", "generic", []).forwardableToD).toBeUndefined();
  });
});
