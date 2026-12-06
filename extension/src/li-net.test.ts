// D56: her LinkedIn graph's page side, on constructed fixtures only (never the live site): the
// 2nd/3rd-degree search urls, each card's own name (title only), and the insight line's names as
// her connections, never as results.
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { allowedLinkedInUrl } from "./li-read";
import { networkRead, networkSearchUrl, orgOf, parseInsight, readNetworkCards, readOwnTopCard, searchDegree } from "./li-net";

/** A constructed LinkedIn photo url, as the fixtures carry (D62). */
const PHOTO = (who: string) => `https://media.licdn.com/dms/image/v2/C4E03AQ${who}/profile-displayphoto-shrink_100_100/0/1600000000000?e=1767225600&v=beta&t=fixture`;

const fixture = (name: string) => new JSDOM(readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), "utf8")).window.document;
const S2 = networkSearchUrl("Shopify", 2);
const S3 = networkSearchUrl("Maya Lee Glow Recipe", 3);

describe("network search urls", () => {
  it("builds LinkedIn's people search with the 2nd or 3rd+ network facet, and Scout may open them", () => {
    expect(S2).toBe("https://www.linkedin.com/search/results/people/?keywords=Shopify&network=%5B%22S%22%5D&origin=FACETED_SEARCH");
    expect(S3).toBe("https://www.linkedin.com/search/results/people/?keywords=Maya+Lee+Glow+Recipe&network=%5B%22O%22%5D&origin=FACETED_SEARCH");
    expect(searchDegree(S2)).toBe(2);
    expect(searchDegree(S3)).toBe(3);
    expect(searchDegree("https://www.linkedin.com/search/results/people/?keywords=x")).toBeUndefined();
    expect(allowedLinkedInUrl(S2)).toEqual({ ok: true, kind: "search" });
    expect(allowedLinkedInUrl(S3)).toEqual({ ok: true, kind: "search" });
    expect(networkSearchUrl("  University   of Waterloo ", 2)).toContain("keywords=University+of+Waterloo&");
    expect(() => networkSearchUrl("x", 2)).toThrow();
    expect(() => networkSearchUrl("Shopify", 1 as never)).toThrow();
  });
});

describe("the insight line", () => {
  it("reads her connections' names and the count", () => {
    expect(parseInsight("Ana de la Cruz, Cole Atkinson & 12 other mutual connections")).toEqual({ names: ["Ana de la Cruz", "Cole Atkinson"], count: 14 });
    expect(parseInsight("Ana de la Cruz, Cole Atkinson, and 3 other mutual connections")).toEqual({ names: ["Ana de la Cruz", "Cole Atkinson"], count: 5 });
    expect(parseInsight("Cole Atkinson is a mutual connection")).toEqual({ names: ["Cole Atkinson"], count: 1 });
    expect(parseInsight("Priya Shah and Dev Rao are mutual connections")).toEqual({ names: ["Priya Shah", "Dev Rao"], count: 2 });
    expect(parseInsight("Priya Shah & Dev Rao are mutual connections")).toEqual({ names: ["Priya Shah", "Dev Rao"], count: 2 });
    expect(parseInsight("12 mutual connections")).toEqual({ names: [], count: 12 });
    expect(parseInsight("Partner Manager at Shopify")).toEqual({ names: [] });
  });
  it("finds the org in a headline or summary", () => {
    expect(orgOf("Partnerships at Shopify | Ecommerce automation")).toBe("Shopify");
    expect(orgOf("Partner Manager at Shopify")).toBe("Shopify");
    expect(orgOf("Host, Small Rooms Podcast")).toBeUndefined();
  });
});

describe("reading a 2nd-degree search (fixture)", () => {
  it("takes each card's own title name; the insight names are her connections, never results", () => {
    const cards = readNetworkCards(fixture("linkedin-search-2nd.html"), S2);
    expect(cards.map(c => c.name)).toEqual(["Paul Nuschke", "Leonice Cheung", "Keith Dell"]);
    expect(cards[0]).toEqual({
      name: "Paul Nuschke", url: "https://www.linkedin.com/in/paul-nuschke/", degree: 2, headline: "Partnerships at Shopify | Ecommerce automation",
      location: "Ottawa, Ontario, Canada", org: "Shopify", mutuals: [{ name: "Ana de la Cruz" }, { name: "Cole Atkinson" }], mutualCount: 14,
    });
    // A linked name in the insight line keeps its url, and is still only a mutual.
    expect(cards[1]).toMatchObject({ name: "Leonice Cheung", url: "https://www.linkedin.com/in/leonice-cheung/", degree: 2, org: "Shopify",
      mutuals: [{ name: "Cole Atkinson", url: "https://www.linkedin.com/in/cole-atkinson-1a2b3c/" }], mutualCount: 1 });
    // 2025-style markup with no entity-result classes: the card's own lines.
    expect(cards[2]).toEqual({
      name: "Keith Dell", url: "https://www.linkedin.com/in/keith-dell-55/", degree: 2, headline: "Engineering Manager at Shopify", location: "Waterloo, Ontario, Canada",
      org: "Shopify", mutuals: [{ name: "Priya Shah", url: "https://www.linkedin.com/in/priya-shah-9/" }, { name: "Dev Rao", url: "https://www.linkedin.com/in/dev-rao-42/" }], mutualCount: 2,
    });
    const all = cards.map(c => c.url);
    for (const u of ["cole-atkinson-1a2b3c", "priya-shah-9", "dev-rao-42"]) expect(all).not.toContain(`https://www.linkedin.com/in/${u}/`);
  });
  it("networkRead: search kind, cards and the page's own Next", () => {
    const r = networkRead(fixture("linkedin-search-2nd.html"), S2);
    expect(r).toMatchObject({ ok: true, kind: "search", next: true });
    expect((r as { cards: unknown[] }).cards).toHaveLength(3);
    expect(networkRead(fixture("linkedin-search-2nd.html"), "https://www.linkedin.com/messaging/")).toMatchObject({ ok: true, kind: "other", cards: [], next: false });
  });
});

describe("the same one-person-per-card rule as the mutuals reader (its fixtures)", () => {
  it("newer role=listitem markup: the title is the person; the insight names (with a followers tail) are mutuals with their urls", () => {
    const u = networkSearchUrl("Wealthsimple", 2);
    expect(readNetworkCards(fixture("linkedin-mutuals-insight.html"), u)).toEqual([{
      name: "Diederik van Liere", url: "https://www.linkedin.com/in/diederikvanliere/", degree: 1, headline: "CTO at Wealthsimple", location: "Toronto, Ontario, Canada",
      org: "Wealthsimple", mutualCount: 62, photo: PHOTO("Diederik"),
      mutuals: [{ name: "Osher Ahn-Clifford", url: "https://www.linkedin.com/in/osherac/" }, { name: "Byron Wolfman", url: "https://www.linkedin.com/in/byronwolfman/" }],
    }]);
  });
  it("classic markup with a facepile list inside the card: two people, never the facepile", () => {
    const cards = readNetworkCards(fixture("linkedin-mutuals-insight-2.html"), S2);
    expect(cards.map(c => [c.name, c.mutuals.map(m => m.name)])).toEqual([
      ["Diederik van Liere", ["Osher Ahn-Clifford", "Byron Wolfman"]], ["Priya Raman", ["Leonice Cheung"]],
    ]);
    expect(cards[1].mutuals[0]).toEqual({ name: "Leonice Cheung", url: "https://www.linkedin.com/in/leonicecheung/" });
  });
});

describe("reading a 3rd-degree search and her own top card (fixtures)", () => {
  it("reads 3rd+ cards with no mutuals and a disabled Next", () => {
    const r = networkRead(fixture("linkedin-search-3rd.html"), S3);
    expect(r).toMatchObject({ ok: true, kind: "search", next: false });
    expect((r as { cards: unknown[] }).cards).toEqual([
      { name: "Maya Lee", url: "https://www.linkedin.com/in/maya-lee-glow/", degree: 3, headline: "Creator Partnerships Lead at Glow Recipe", location: "New York, New York, United States", org: "Glow Recipe", mutuals: [] },
      { name: "Maya Lee, CPA", url: "https://www.linkedin.com/in/maya-lee-99/", degree: 3, headline: "Accountant", mutuals: [] },
    ]);
  });
  it("reads her current company and school from her profile's top card", () => {
    expect(readOwnTopCard(fixture("linkedin-profile.html"))).toEqual({ name: "Leonice Cheung", orgs: ["Shopify"], schools: ["University of Waterloo"] });
    const r = networkRead(fixture("linkedin-profile.html"), "https://www.linkedin.com/in/leonice-cheung/");
    expect(r).toMatchObject({ ok: true, kind: "profile", cards: [], own: { orgs: ["Shopify"] } });
  });
});
