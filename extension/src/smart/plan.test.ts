import { describe, expect, it } from "vitest";
import { buildTasks, keptLine, nextGap, parseAction, toObservation, wallOf, type Observation } from "./plan";

const obs: Observation = {
  url: "https://duckduckgo.com/html/?q=x", title: "x at DuckDuckGo", text: "results",
  links: [
    { i: 0, text: "Rachel Mills - Head of Casting", href: "https://rachelmills.com/" },
    { i: 1, text: "Follow", href: "https://example.com/rachel" },
    { i: 2, text: "Rachel Mills | LinkedIn", href: "https://www.linkedin.com/in/rachel-mills" },
    { i: 3, text: "Her page", href: "https://example.com/login?next=/r" },
  ],
};

describe("parseAction (D53)", () => {
  it("opens only a link on the page that reads, never one that acts or a blocked site", () => {
    expect(parseAction({ action: "open_link", index: 0 }, obs, {})).toEqual({ kind: "navigate", url: "https://rachelmills.com/", line: "Opening rachelmills.com" });
    expect(parseAction({ action: "open_link", index: 1 }, obs, {})).toMatchObject({ kind: "refused", line: expect.stringContaining("is an action") });
    expect(parseAction({ action: "open_link", index: 2 }, obs, {})).toMatchObject({ kind: "refused", line: expect.stringContaining("LinkedIn is blocked") });
    expect(parseAction({ action: "open_link", index: 2 }, obs, { linkedin: true })).toMatchObject({ kind: "navigate" });
    expect(parseAction({ action: "open_link", index: 3 }, obs, {})).toMatchObject({ kind: "refused", line: expect.stringContaining("login") });
    expect(parseAction({ action: "open_link", index: 9 }, obs, {})).toMatchObject({ kind: "refused", line: "Refused: link [9] isn't on this page" });
  });

  it("searches only through the read-only search page; refuses anything that isn't one of its actions", () => {
    expect(parseAction({ action: "search", query: ' "Rachel Mills"  MrBeast casting ' }, obs, {}))
      .toEqual({ kind: "navigate", url: "https://duckduckgo.com/html/?q=%22Rachel%20Mills%22%20MrBeast%20casting", line: "Searching '\"Rachel Mills\" MrBeast casting'", search: '"Rachel Mills" MrBeast casting' });
    expect(parseAction({ action: "scroll" }, obs, {}).kind).toBe("scroll");
    expect(parseAction({ action: "back" }, obs, {}).kind).toBe("back");
    expect(parseAction({ action: "record", findings: [] }, obs, {}).kind).toBe("record");
    expect(parseAction({ action: "done", reason: "found two leads" }, obs, {})).toEqual({ kind: "done", line: "Done: found two leads" });
    for (const bad of [{ action: "type", text: "hello" }, { action: "click", selector: "#buy" }, { action: "submit" }, null, { action: "search", query: "" }])
      expect(parseAction(bad, obs, {}).kind, JSON.stringify(bad)).toBe("refused");
  });
});

describe("toObservation", () => {
  it("unwraps search redirects, drops refused and duplicate links, numbers the rest, caps text and links", () => {
    const o = toObservation({
      url: "https://duckduckgo.com/html/?q=x", title: "t", text: "y".repeat(9_000),
      links: [
        { text: "Rachel Mills", href: "https://duckduckgo.com/l/?uddg=https%3A%2F%2Frachelmills.com%2F" },
        { text: "Rachel again", href: "https://rachelmills.com/" },
        { text: "Sign in", href: "https://duckduckgo.com/login" },
        { text: "  ", href: "https://a.example/" },
        ...Array.from({ length: 80 }, (_, i) => ({ text: `Result ${i}`, href: `https://r${i}.example/` })),
      ],
    });
    expect(o.text).toHaveLength(8_000);
    expect(o.links[0]).toEqual({ i: 0, text: "Rachel Mills", href: "https://rachelmills.com/" });
    expect(o.links[1]).toEqual({ i: 1, text: "Result 0", href: "https://r0.example/" });
    expect(o.links).toHaveLength(60);
  });
});

describe("buildTasks", () => {
  const people = [
    { personKey: "paul", name: "Paul Neuhart", org: "Shopify", urls: ["https://www.linkedin.com/in/paul", "https://getsubmarine.com/blog/hallway-chat"], lastSeen: 5 },
    { personKey: "cole", name: "Cole Ashworth", org: "Lightspeed", urls: [], lastSeen: 1 },
    { personKey: "ann", name: "Ann Lee", urls: [], lastSeen: 0, suggested: true },
  ];
  it("works on her saved people, stalest first, never the agent's own suggestions; at most 3 tasks", () => {
    const t = buildTasks("enrich", people, { count: 5 });
    expect(t.map(x => x.personKey)).toEqual(["cole", "paul"]);
    expect(t[0].firstUrl).toBe("https://duckduckgo.com/html/?q=%22Cole%20Ashworth%22%20%22Lightspeed%22");
  });
  it("connections start on the person's own public page (never a blocked site), or a search", () => {
    const [paul] = buildTasks("connections", people, { personKey: "paul" });
    expect(paul.firstUrl).toBe("https://getsubmarine.com/blog/hallway-chat");
    expect(buildTasks("connections", people, { personKey: "cole" })[0].firstUrl).toMatch(/^https:\/\/duckduckgo\.com\/html\/\?q=%22Cole%20Ashworth%22/);
  });
  it("leads: one task per round on the goal; none without a goal", () => {
    expect(buildTasks("leads", people, { goal: "casting producers at MrBeast", count: 2 })).toEqual([
      { mission: "leads", goal: "casting producers at MrBeast", firstUrl: "https://duckduckgo.com/html/?q=casting%20producers%20at%20MrBeast" },
      { mission: "leads", goal: "casting producers at MrBeast", firstUrl: "https://duckduckgo.com/html/?q=casting%20producers%20at%20MrBeast" },
    ]);
    expect(buildTasks("leads", people, { goal: " " })).toEqual([]);
  });
});

describe("walls and pace", () => {
  it("stops on browser Scout's walls and on the search engine's bot check", () => {
    expect(wallOf({ url: "https://duckduckgo.com/html/?q=x", title: "DuckDuckGo", text: "Unfortunately, bots use DuckDuckGo too. Please complete the following challenge" })?.kind).toBe("captcha");
    expect(wallOf({ url: "https://example.com/login", title: "Example", text: "x".repeat(4000) })?.kind).toBe("login");
    expect(wallOf({ url: "https://rachelmills.com/", title: "Rachel Mills", text: "x".repeat(4000) })).toBeNull();
  });
  it("waits 3–6 s", () => {
    expect([nextGap(0), nextGap(0.5), nextGap(1)]).toEqual([3000, 4500, 6000]);
  });
  it("says what it recorded in one line", () => {
    expect(keptLine({ kind: "lead", name: "Rachel Mills", title: "Head of Casting & Talent", org: "MrBeast", quote: "q", url: "u", personKey: "k", status: "saved" }))
      .toBe("Recorded: Rachel Mills, Head of Casting & Talent at MrBeast (verified)");
    expect(keptLine({ kind: "connection", name: "Jane Roe", otherName: "Paul Neuhart", quote: "q", url: "u", personKey: "k", status: "already_known" }))
      .toBe("Recorded: Jane Roe, publicly connected to Paul Neuhart (verified; already in your network)");
  });
});
