import { describe, expect, it } from "vitest";
import { buildTasks, keptLine, nextGap, parseAction, startOrigins, toObservation, wallOf, type Observation } from "./plan";

const obs: Observation = {
  url: "https://stanlead.local/search?q=x", title: "Search: x", text: "results",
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

  it("a search never opens a search engine: StanLead runs it; refuses anything that isn't one of its actions", () => {
    expect(parseAction({ action: "search", query: ' "Rachel Mills"  MrBeast casting ' }, obs, {}))
      .toEqual({ kind: "search", query: '"Rachel Mills" MrBeast casting', line: "Searching '\"Rachel Mills\" MrBeast casting'" });
    expect(parseAction({ action: "scroll" }, obs, {}).kind).toBe("scroll");
    expect(parseAction({ action: "back" }, obs, {}).kind).toBe("back");
    expect(parseAction({ action: "record", findings: [] }, obs, {}).kind).toBe("record");
    expect(parseAction({ action: "done", reason: "found two leads" }, obs, {})).toEqual({ kind: "done", line: "Done: found two leads" });
    for (const bad of [{ action: "type", text: "hello" }, { action: "click", selector: "#buy" }, { action: "submit" }, null, { action: "search", query: "" }])
      expect(parseAction(bad, obs, {}).kind, JSON.stringify(bad)).toBe("refused");
  });
});

describe("toObservation", () => {
  it("drops refused and duplicate links, numbers the rest, caps text and links", () => {
    const o = toObservation({
      url: "https://example.com/team", title: "t", text: "y".repeat(9_000),
      links: [
        { text: "Rachel Mills", href: "https://rachelmills.com/" },
        { text: "Rachel again", href: "https://rachelmills.com/" },
        { text: "Sign in", href: "https://example.com/login" },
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
    expect(t[0]).toMatchObject({ firstSearch: '"Cole Ashworth" "Lightspeed"' });
    expect(t[0].firstUrl).toBeUndefined();
  });
  it("connections start on the person's own public page (never a blocked site), or a search", () => {
    const [paul] = buildTasks("connections", people, { personKey: "paul" });
    expect(paul.firstUrl).toBe("https://getsubmarine.com/blog/hallway-chat");
    expect(buildTasks("connections", people, { personKey: "cole" })[0].firstSearch).toMatch(/^"Cole Ashworth" "Lightspeed" podcast/);
  });
  it("leads: one task per round on the goal; none without a goal", () => {
    expect(buildTasks("leads", people, { goal: "casting producers at MrBeast", count: 2 })).toEqual([
      { mission: "leads", goal: "casting producers at MrBeast", firstSearch: "casting producers at MrBeast" },
      { mission: "leads", goal: "casting producers at MrBeast", firstSearch: "casting producers at MrBeast" },
    ]);
    expect(buildTasks("leads", people, { goal: " " })).toEqual([]);
  });
  it("Start asks Chrome for the first pages and StanLead only: never a search engine", () => {
    const leads = buildTasks("leads", people, { goal: "casting producers at MrBeast" });
    expect(startOrigins(leads, "http://localhost:3000")).toEqual(["http://localhost:3000/*"]);
    const conn = buildTasks("connections", people, { personKey: "paul" });
    expect(startOrigins(conn, "http://localhost:3000")).toEqual(["https://*.getsubmarine.com/*", "http://*.getsubmarine.com/*", "http://localhost:3000/*"]);
    expect(startOrigins(leads, "http://localhost:3000", true)).toEqual(["http://localhost:3000/*", "https://*/*", "http://*/*"]);
    expect(JSON.stringify([...startOrigins(leads, "x"), ...startOrigins(conn, "x")])).not.toMatch(/duckduckgo|google|bing/);
  });
});

describe("walls and pace", () => {
  it("stops on browser Scout's walls", () => {
    expect(wallOf({ url: "https://example.com/x", title: "Just a moment...", text: "x".repeat(4000) })?.kind).toBe("captcha");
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
