import { describe, expect, it } from "vitest";
import { build, schema, type ScoutAgentInput } from "./scoutAgent";

const page = { url: "https://getsubmarine.com/blog/hallway-chat", title: "Hallway chat", text: "Paul Neuhart and Jane Roe talk Shopify Flow.", links: [{ i: 0, text: "Our team", href: "https://getsubmarine.com/team" }] };
const input = (over: Partial<ScoutAgentInput> = {}): ScoutAgentInput => ({ mission: "connections", person: { name: "Paul Neuhart", org: "Shopify" }, page, history: [], stepsLeft: 7, ...over });

describe("scoutAgent prompt (D53)", () => {
  it("states the mission, the rules, the page and its numbered links", () => {
    const p = build(input({ history: ["Searched '\"Paul Neuhart\" Shopify'"] }));
    expect(p).toContain("PUBLICLY connected to Paul Neuhart (Shopify)");
    expect(p).toContain('otherName = "Paul Neuhart"');
    expect(p).toContain("[0] Our team → https://getsubmarine.com/team");
    expect(p).toContain("PAGE TEXT:\nPaul Neuhart and Jane Roe talk Shopify Flow.");
    expect(p).toContain("- Searched '\"Paul Neuhart\" Shopify'");
    expect(p).toContain("7 actions left");
    expect(p).toMatch(/never submit, buy, follow, connect, message, like/);
    expect(p).toMatch(/copied character for character from PAGE TEXT/);
    expect(build(input({ mission: "leads", person: undefined, goal: "casting producers at MrBeast" }))).toContain('"casting producers at MrBeast"');
    expect(build(input({ mission: "enrich" }))).toContain("CURRENT role and organisation");
  });

  it("accepts exactly one of the six actions", () => {
    expect(schema.parse({ action: "open_link", index: 3, say: "Opening the team page" })).toMatchObject({ action: "open_link", index: 3 });
    expect(schema.parse({ action: "search", query: '"Rachel Mills" MrBeast' }).action).toBe("search");
    expect(schema.parse({ action: "scroll" }).action).toBe("scroll");
    expect(schema.parse({ action: "back", say: null }).action).toBe("back");
    expect(schema.parse({ action: "done", reason: "nothing left" }).action).toBe("done");
    const rec = schema.parse({ action: "record", findings: [{ kind: "lead", name: "Rachel Mills", org: "MrBeast", title: null, quote: "Rachel Mills runs casting at MrBeast." }] });
    expect(rec.action === "record" && rec.findings[0].name).toBe("Rachel Mills");
    for (const bad of [{ action: "click", index: 1 }, { action: "type", text: "hi" }, { action: "open_link" }, { action: "record", findings: [] }, { action: "search", query: "" }])
      expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
