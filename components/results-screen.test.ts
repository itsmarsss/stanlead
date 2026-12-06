// Component tests for the Results screen pieces (#20): rendered to static HTML, no DOM.
import { describe, expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initial } from "@/app/state";
import type { UIState } from "@/app/state";
import type { Messages, Path, Person } from "@/lib/types";
import { loadPhase } from "@/lib/mock/fixtures";
import { MessagePanel, flagParts } from "./MessagePanel";
import { PathItem, hops } from "./PathItem";
import { FallbackPlan } from "./FallbackPlan";
import { Ladder } from "./Ladder";
import { CardPanel } from "./CardPanel";
import { ResultsScreen } from "./screens/ResultsScreen";

const noop = () => {};
const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });

async function phase2() {
  const ev = await loadPhase(2);
  const ranked = ev.find(e => e.type === "path.ranked") as Extract<typeof ev[number], { type: "path.ranked" }>;
  const msgs = ev.filter(e => e.type === "messages.ready") as Extract<typeof ev[number], { type: "messages.ready" }>[];
  return { paths: ranked.paths, people: ranked.people, messages: Object.fromEntries(msgs.map(m => [m.pathId, m.messages])) as Record<string, Messages> };
}

describe("PathItem", () => {
  it("shows the chain, receipts per hop, fit, weakest link and why", async () => {
    const { paths, people } = await phase2();
    const p = paths[0];
    const knows = { "jordan-park@x": { personId: "jordan-park@x", closeness: 3 as const, at: 1 } };
    const html = renderToStaticMarkup(h(PathItem, { path: p, people, knows, rank: 1, selected: true, onSelect: noop }));
    for (const t of ["You", "Jordan Park", "Maya Lee", "94% match", "creatorweek.example · collab", p.why]) expect(html).toContain(t);
    const hp = hops(p, people, knows);
    expect(hp).toHaveLength(2);
    expect(hp[1].edges.map(e => e.id).sort()).toEqual(["e1", "e2"]);
  });

  it("company paths use the org evidence and get a badge", () => {
    const people = { a: person("a", "Kay"), b: person("b", "Priya Shah", { org: "Glow Recipe" }), d: person("d", "Maya Lee", { org: "Glow Recipe" }) };
    const p: Path = { id: "p", kind: "company", nodes: ["a", "b", "d"], edges: [], orgEvidence: { url: "https://glow.example/about", quote: "Priya Shah, Brand" },
      fit: 0.9, linkStrengths: [1, 0.4], score: 0.3, weakest: { index: 1, label: "Priya → Maya: works at Glow Recipe" }, flags: ["unsure"], why: "" };
    const html = renderToStaticMarkup(h(PathItem, { path: p, people, knows: {}, rank: 3, selected: false, onSelect: noop }));
    expect(html).toContain("glow.example · works at Glow Recipe");
    expect(html).toContain("same company");
    expect(html).toContain("you sounded unsure");
  });
});

describe("MessagePanel", () => {
  it("Things to talk about is the first tab, then Ask, Forward, Opener", async () => {
    const { messages } = await phase2();
    const html = renderToStaticMarkup(h(MessagePanel, { messages: messages.p_jordan_maya, bName: "Jordan", dName: "Maya", style: "mine", ranking: false,
      onStyle: noop, onRegenerate: noop, onEdit: noop }));
    const order = ["Things to talk about", "Ask Jordan", "Jordan forwards", "Your note on the card"].map(t => html.indexOf(t));
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("With Jordan");
    expect(html).toContain("Her Creator Week 2025 panel");
    expect(html).toContain("Your voice");
    expect(html).toContain("Generic");
  });
  it("shows a loading state while the generic version is fetched", () => {
    const html = renderToStaticMarkup(h(MessagePanel, { bName: "Jordan", dName: "Maya", style: "generic", regen: "loading", ranking: false,
      onStyle: noop, onRegenerate: noop, onEdit: noop }));
    expect(html).toContain("Rewriting in a generic style");
  });
  it("flagParts marks flagged words, case-insensitively", () => {
    expect(flagParts("Loved your Dew Drops launch", ["dew drops"])).toEqual([
      { text: "Loved your ", flag: false }, { text: "Dew Drops", flag: true }, { text: " launch", flag: false }]);
    expect(flagParts("no flags", [])).toEqual([{ text: "no flags", flag: false }]);
    expect(flagParts("a (b) c", ["(b)"])[1]).toEqual({ text: "(b)", flag: true });
  });
});

describe("FallbackPlan", () => {
  it("lists the steps with their sources and offers other targets", () => {
    const t = (id: string, name: string) => ({ person: person(id, name, { org: "Org" }), fit: 0.8, fitReason: "", sourceUrl: "", sourceQuote: "", named: false });
    const html = renderToStaticMarkup(h(FallbackPlan, { ranking: false, people: { maya: person("maya", "Maya Lee") }, onTryTarget: noop,
      targets: [t("maya", "Maya Lee"), t("dev", "Dev Rao")],
      fallback: { dId: "maya", steps: [{ action: "Comment on her panel recap", where: "LinkedIn", url: "https://creatorweek.example/recap", why: "She replies" }] } }));
    expect(html).toContain("No warm path to Maya yet");
    expect(html).toContain("Comment on her panel recap");
    expect(html).toContain('title="She replies"');            // the reason is on hover, not in the card
    expect(html).toContain('href="https://creatorweek.example/recap"');
    expect(html).toContain("Try another target");
    expect(html).toContain("Dev Rao");
  });
});

describe("Ladder and CardPanel", () => {
  it("highlights the current rung and checks the ones below", () => {
    const html = renderToStaticMarkup(h(Ladder, { rung: "vouched" }));
    expect(html).toContain('aria-current="step"');
    expect(html.match(/✓/g)).toHaveLength(3);
  });
  it("offers to create a card, then shows the bridge link", () => {
    expect(renderToStaticMarkup(h(CardPanel, { sendTo: "Jordan", onCreate: async () => {} }))).toContain("Create Lead");
    const html = renderToStaticMarkup(h(CardPanel, { sendTo: "Jordan", statusError: "Not found", onCreate: async () => {},
      card: { id: "c1", bridgeUrl: "https://bridge.example/c/c1?k=t", targetUrl: "https://bridge.example/c/c1" } }));
    expect(html).toContain("https://bridge.example/c/c1?k=t");
    expect(html).toContain("Send to Jordan");
    expect(html).toContain("Live status unavailable (Not found)");
  });
});

describe("ResultsScreen", () => {
  it("shows 3 paths, none open until one is picked", async () => {
    const { paths, people, messages } = await phase2();
    const s: UIState = { ...initial, screen: "results", goal: "a brand deal", paths, people, messages, selectedPathId: paths[1].id };
    const hs = { onSelect: noop, onStyle: noop, onEdit: noop, onBack: noop, onNewGoal: noop, onRegenerate: noop, onCreateCard: async () => {}, onTryTarget: noop };
    const html = renderToStaticMarkup(h(ResultsScreen, { s, h: hs, regen: {} }));
    expect(html.match(/data-path=/g)).toHaveLength(3);
    expect(html).not.toContain("Ask Sam");                    // messages open inside a picked path
    expect(html).toContain("Pick one to see your messages and create a Lead.");
    expect(html).toContain("Tap more people");
  });
  it("with no paths, the fallback plan", () => {
    const s: UIState = { ...initial, screen: "results", paths: [], fallback: { dId: "x", steps: [] } };
    const hs = { onSelect: noop, onStyle: noop, onEdit: noop, onBack: noop, onNewGoal: noop, onRegenerate: noop, onCreateCard: async () => {}, onTryTarget: noop };
    const html = renderToStaticMarkup(h(ResultsScreen, { s, h: hs, regen: {} }));
    expect(html).toContain("No warm path to them yet");
    expect(html).toContain("Tap more people");               // never a dead end
  });
});

describe("PathFlow", () => {
  it("shows only your message to B and one Create Lead action", async () => {
    const { PathFlow } = await import("./PathFlow");
    const html = renderToStaticMarkup(h(PathFlow, { bName: "Jordan", dName: "Maya", style: "mine", ranking: false,
      onRegenerate: () => {}, onEdit: () => {}, onCreateCard: async () => {} }));
    expect(html).toContain("Ask Jordan");
    expect(html).toContain("Create Lead");
    expect(html).not.toContain("Next:");
    expect(html).not.toContain("Generic");
    const direct = renderToStaticMarkup(h(PathFlow, { dName: "Maya", style: "mine", ranking: false,
      onRegenerate: () => {}, onEdit: () => {}, onCreateCard: async () => {} }));
    expect(direct).toContain("Your opener for Maya");
  });
  it("the Lead modal lays out who gets what, then creates the link", async () => {
    const { LeadModal } = await import("./LeadModal");
    const base = { dName: "Maya", withD: [], busy: false, error: null, onCreate: async () => {}, onEdit: () => {}, onClose: () => {} };
    const intro = renderToStaticMarkup(h(LeadModal, { ...base, bName: "Jordan", first: "Jordan" }));
    expect(intro).toContain("You send Jordan your Lead");
    expect(intro).toContain("Jordan forwards it to Maya");
    expect(intro).toContain("Maya opens your card");
    expect(intro).toContain("Create Lead");
    const made = renderToStaticMarkup(h(LeadModal, { ...base, bName: "Jordan", first: "Jordan",
      card: { id: "c1", bridgeUrl: "/c/c1?t=x", targetUrl: "/c/c1" } }));
    expect(made).toContain("Send to Jordan");
    expect(made).not.toContain("Create Lead");
  });
});
