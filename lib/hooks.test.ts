// Hooks (#16): quote-checked, at most 3, pages capped, one gather per target.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkHooks, hookQueries, hooksFor, hooksWithPlaces } from "./hooks";
import { fakeNet, htmlPage, resetNet, stubKeys } from "./testing/fakeNet";
import { makeTestCtx } from "./testing/ctx";
import type { Page } from "./types";

const page = (url: string, text: string): Page => ({ url, title: "t", text, date: "2026-01-01", domain: "x.example", via: "direct", links: [] });

beforeEach(() => stubKeys());
afterEach(() => resetNet());

describe("hooks", () => {
  it("queries name the person, and the org when known", () => {
    expect(hookQueries({ name: "Maya Lee", org: "Glow Recipe" }, 2026)).toEqual(['"Maya Lee" "Glow Recipe" interview OR talk OR post OR announcement 2026', '"Glow Recipe" news OR launch OR announcement']);
    expect(hookQueries({ name: "Maya Lee" }, 2026)).toHaveLength(1);
  });

  it("keeps only hooks whose quote is on the page they cite", () => {
    const pages = [page("https://a.example/1", "Maya Lee launched a creator fund for skincare creators this January.")];
    const out = checkHooks([
      { hook: "Launched a creator fund", quote: "Maya Lee launched a creator fund for skincare creators", url: "https://a.example/1", date: null },
      { hook: "Spoke in Milan", quote: "Maya Lee gave the keynote in Milan last week.", url: "https://a.example/1" },
      { hook: "Elsewhere", quote: "Maya Lee launched a creator fund for skincare creators", url: "https://b.example/2" },
    ], pages);
    expect(out).toEqual([{ hook: "Launched a creator fund", url: "https://a.example/1", date: "2026-01-01" }]);
  });

  it("gathers once per target, within the page budget, and stores the result", async () => {
    const urls = ["https://n.example/1", "https://n.example/2", "https://n.example/3", "https://n.example/4"];
    const net = fakeNet({
      search: () => urls.map(url => ({ url, title: "news" })),
      pages: Object.fromEntries(urls.map((u, i) => [u, htmlPage("News", [`Maya Lee shipped release number ${i + 1} of the creator toolkit this spring.`, "She leads creator partnerships at Glow Recipe."])])),
      llm: () => ({ hooks: [{ hook: "Shipped a release", quote: "Maya Lee shipped release number 1 of the creator toolkit", url: urls[0], date: "2026-04-01" }] }),
    });
    const { ctx } = makeTestCtx({});
    ctx.snap.people["m"] = { id: "m", name: "Maya Lee", aliases: [], handles: [], urls: [], org: "Glow Recipe" };
    let budget = 2;
    const take = () => budget-- > 0;
    const [x, y] = await Promise.all([hooksFor(ctx.run, "m", undefined, { take }), hooksFor(ctx.run, "m", undefined, { take })]);
    expect(x).toEqual(y);
    expect(x).toEqual([{ hook: "Shipped a release", url: urls[0], date: "2026-04-01" }]);
    expect(net.pages).toEqual(urls.slice(0, 2));
    expect(net.llm).toHaveLength(1);
    expect(ctx.snap.hooks.m).toEqual(x);
    await hooksFor(ctx.run, "m");
    expect(net.llm).toHaveLength(1);
  });

  it("a failed model call isn't stored, so phase 2 tries again", async () => {
    fakeNet({ search: () => [{ url: "https://n.example/1", title: "n" }], pages: { "https://n.example/1": htmlPage("N", ["Maya Lee did a thing worth mentioning in this sentence."]) }, llm: () => undefined });
    const { ctx } = makeTestCtx({});
    ctx.snap.people["m"] = { id: "m", name: "Maya Lee", aliases: [], handles: [], urls: [] };
    expect(await hooksFor(ctx.run, "m")).toEqual([]);
    expect(ctx.snap.hooks.m).toBeUndefined();
  });

  it("adds the places A shares with the target after the gathered hooks, without changing snap.hooks (D39)", () => {
    const snap = {
      hooks: { m: [{ hook: "Launched a creator fund", url: "https://g.example/fund", date: "2026-01-20" }] },
      people: { m: { id: "m", name: "Maya Lee", aliases: [], handles: [], urls: [] } },
      places: { found: {}, shared: [
        { personId: "m", place: { name: "Creator Week 2025", type: "event" as const }, aQuote: "a", theirQuote: "t", urls: ["https://k.example/a", "https://cw.example/p"] },
        { personId: "j", place: { name: "Creator Week 2025", type: "event" as const }, aQuote: "a", theirQuote: "t", urls: ["https://k.example/a", "https://cw.example/p"] },
      ] },
    };
    expect(hooksWithPlaces(snap, "m")).toEqual([
      { hook: "Launched a creator fund", url: "https://g.example/fund", date: "2026-01-20" },
      { hook: "You and Maya Lee both took part in Creator Week 2025 (event)", url: "https://cw.example/p", date: "unknown" },
    ]);
    expect(snap.hooks.m).toHaveLength(1);
    expect(hooksWithPlaces({ hooks: {}, people: {} }, "m")).toEqual([]);
  });
});

import { dateLabel, hookAge, oldCutoff, parseDates } from "./hooks";

describe("event dates in hook text", () => {
  it("parses Month D, YYYY · D Month YYYY · YYYY-MM-DD, abbreviated or not", () => {
    expect(parseDates("hosting a free live workshop on November 25, 2026")).toEqual(["2026-11-25"]);
    expect(parseDates("Nov. 3rd 2026 and Sept 9, 2025")).toEqual(["2025-09-09", "2026-11-03"]);
    expect(parseDates("the rising stars seminar, 9 October 2026")).toEqual(["2026-10-09"]);
    expect(parseDates("seminar held on 2026-10-09 (posted 2026-10-01)")).toEqual(["2026-10-01", "2026-10-09"]);
  });
  it("ignores impossible and partial dates", () => {
    expect(parseDates("February 30, 2026, 2026-13-01, in March 2026, on Nov 25")).toEqual([]);
    expect(parseDates("Mayday 5, 2026")).toEqual([]);
  });
  it("labels past, upcoming (today counts) and undated", () => {
    expect(dateLabel("workshop on November 25, 2026", "2026-12-06")).toEqual({ label: "past", date: "2026-11-25" });
    expect(dateLabel("panel on 2027-01-15", "2026-12-06")).toEqual({ label: "upcoming", date: "2027-01-15" });
    expect(dateLabel("talk on December 6, 2026", "2026-12-06T09:00:00Z")).toEqual({ label: "upcoming", date: "2026-12-06" });
    expect(dateLabel("ran it Oct 9, 2026; next one Feb 2, 2027", "2026-12-06")).toEqual({ label: "upcoming", date: "2027-02-02" });
    expect(dateLabel("launched a creator fund", "2026-12-06")).toEqual({ label: "undated" });
  });
});

describe("hook age: old is more than 18 months back", () => {
  const today = "2026-12-06";
  it("the cutoff is 18 months before today", () => {
    expect(oldCutoff(today)).toBe("2025-06-06");
  });
  it("an explicit date in the text wins, then a year in the text, then the hook's own date", () => {
    expect(hookAge("posted on March 24, 2020", "2026-11-01", today)).toEqual({ label: "old", date: "2020-03-24" });
    expect(hookAge("spoke on July 3, 2025", undefined, today)).toEqual({ label: "past", date: "2025-07-03" });
    expect(hookAge("keynote on January 14, 2027", undefined, today)).toEqual({ label: "upcoming", date: "2027-01-14" });
    expect(hookAge("his March 2020 #OpenForBusiness post", "unknown", today)).toEqual({ label: "old", date: "2020" });
    expect(hookAge("joined TULA's team in 2021", "2026-03-01", today)).toEqual({ label: "old", date: "2021" });
    expect(hookAge("co-authored a 2025 study", "unknown", today)).toEqual({ label: "undated" });
    expect(hookAge("launched a fund", "2024-11-01", today)).toEqual({ label: "old", date: "2024-11-01" });
    expect(hookAge("launched a fund", "2026-02-01", today)).toEqual({ label: "past", date: "2026-02-01" });
    expect(hookAge("launched a fund", "2021-09", today)).toEqual({ label: "old", date: "2021-09" });
    expect(hookAge("launched a fund", "2025", today)).toEqual({ label: "undated" });
    expect(hookAge("launched a fund", "unknown", today)).toEqual({ label: "undated" });
  });
});
