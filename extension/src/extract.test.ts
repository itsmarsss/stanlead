import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { extractPage, firstSegment, handleFromUrl, isMutualsList, looksLikeName, parseMutuals, readVisible, siteOf, VISIBLE_TEXT_MAX } from "./extract";

/** A constructed LinkedIn photo url, as the fixtures carry (D62). */
const PHOTO = (who: string) => `https://media.licdn.com/dms/image/v2/C4E03AQ${who}/profile-displayphoto-shrink_100_100/0/1600000000000?e=1767225600&v=beta&t=fixture`;

const fixture = (name: string) => new JSDOM(readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), "utf8")).window.document;

describe("extractPage on saved fixtures", () => {
  it("reads a LinkedIn profile header and the mutuals line", () => {
    const r = extractPage(fixture("linkedin-profile.html"), "https://www.linkedin.com/in/lorinda-chaney/?miniProfile=abc");
    expect(r).toEqual({
      site: "linkedin",
      url: "https://www.linkedin.com/in/lorinda-chaney/",
      title: "(3) Lorinda Chaney | LinkedIn",
      name: "Lorinda Chaney",
      headline: "Senior Product Manager at Shopify | Merchant tools",
      org: "Shopify",
      handles: ["linkedin.com/in/lorinda-chaney"],
      mutuals: ["Cole Ashworth", "Paul Neuhart"],
      mutualCount: 14,
      photo: PHOTO("Lorinda"),   // D62: the top card's own photo
    });
  });

  it("falls back to the experience card for the company", () => {
    const doc = fixture("linkedin-profile.html");
    doc.querySelector('[aria-label^="Current company"]')!.remove();
    doc.querySelector(".text-body-medium")!.textContent = "Building merchant tools";
    expect(extractPage(doc, "https://www.linkedin.com/in/lorinda-chaney/").org).toBe("Shopify");
  });

  it("reads an Instagram profile: name, handle from the URL, bio", () => {
    const r = extractPage(fixture("instagram-profile.html"), "https://www.instagram.com/mayamakes/");
    expect(r.site).toBe("instagram");
    expect(r.name).toBe("Maya Lin");
    expect(r.handles).toEqual(["@mayamakes"]);
    expect(r.bio).toBe("Ceramics + slow living. Classes in Toronto. Brand deals: maya@studio.example");
    expect(r.mutuals).toEqual([]);
    expect(r.org).toBeUndefined();
  });

  it("reads a personal site: the h1 name, og:site_name as org, description as headline", () => {
    const r = extractPage(fixture("personal-site.html"), "https://anadelacruz.example/about#top");
    expect(r).toMatchObject({
      site: "web", url: "https://anadelacruz.example/about", name: "Ana de la Cruz",
      org: "Small Rooms Podcast", headline: "I host Small Rooms, a weekly podcast about independent creators.", handles: [],
    });
  });

  it("uses og:title when the h1 isn't a name", () => {
    const doc = new JSDOM(`<title>x</title><meta property="og:title" content="Jordan Park | Speaker | CreatorCon 2026"><h1>Speakers</h1>`).window.document;
    expect(extractPage(doc, "https://creatorcon.example/speakers/jordan").name).toBe("Jordan Park");
  });
});

describe("helpers", () => {
  it("parses every shape of the mutuals line", () => {
    expect(parseMutuals("Alice Chen is a mutual connection")).toEqual({ names: ["Alice Chen"], count: 1 });
    expect(parseMutuals("Alice Chen and Bob Li are mutual connections")).toEqual({ names: ["Alice Chen", "Bob Li"], count: 2 });
    expect(parseMutuals("Alice Chen, Bob Li, and 1,203 other mutual connections")).toEqual({ names: ["Alice Chen", "Bob Li"], count: 1205 });
    expect(parseMutuals("14 mutual connections")).toEqual({ names: [], count: 14 });
    expect(parseMutuals("Follow to see posts")).toEqual({ names: [] });
  });

  it("finds handles in profile URLs only", () => {
    const h = (u: string) => handleFromUrl(new URL(u), siteOf(new URL(u)));
    expect(h("https://www.tiktok.com/@maya.makes")).toBe("@maya.makes");
    expect(h("https://www.youtube.com/@MayaMakes/about")).toBe("@MayaMakes");
    expect(h("https://x.com/mayamakes")).toBe("@mayamakes");
    expect(h("https://x.com/home")).toBeNull();
    expect(h("https://www.instagram.com/p/Cxyz/")).toBeNull();
    expect(h("https://mayamakes.substack.com/")).toBe("@mayamakes");
    expect(h("https://medium.com/@maya")).toBe("@maya");
    expect(h("https://example.com/@maya")).toBeNull();
  });

  it("splits titles and recognises name shapes", () => {
    expect(firstSegment("Ana de la Cruz — Writer")).toBe("Ana de la Cruz");
    expect(firstSegment("Jordan Park | Speaker")).toBe("Jordan Park");
    expect(looksLikeName("Ana de la Cruz")).toBe(true);
    expect(looksLikeName("Speakers")).toBe(false);
    expect(looksLikeName("Top 10 creators of 2026")).toBe(false);
  });
});

describe("LinkedIn's mutual-connections list (D52)", () => {
  const URL_A = "https://www.linkedin.com/search/results/people/?facetConnectionOf=%5B%22ACoAAB1%22%5D&network=%5B%22F%22%5D&origin=MEMBER_PROFILE_CANNED_SEARCH";

  it("reads every visible result card and whose connections they are", () => {
    const r = extractPage(fixture("linkedin-mutuals.html"), URL_A);
    expect(r).toMatchObject({ site: "linkedin", kind: "mutuals-list", mutualsOf: "Lorinda Chaney", name: "Lorinda Chaney", handles: [] });
    expect(r.mutualCards).toEqual([
      { name: "Paul Neuhart", headline: "Partnerships at Shopify | Ecommerce automation", location: "Ottawa, Ontario, Canada", url: "https://www.linkedin.com/in/paul-neuhart/", photo: PHOTO("Paul") },
      { name: "Cole Ashworth", headline: "Product Manager III at Lightspeed Commerce", location: "Toronto, Ontario, Canada", url: "https://www.linkedin.com/in/cole-ashworth-1a2b3c/" },
      { name: "Ana de la Cruz", headline: "Host, Small Rooms Podcast", url: "https://www.linkedin.com/in/ana-de-la-cruz-77/" },
    ]);   // the hidden "LinkedIn Member" card is skipped; the photo link doesn't double a card
    expect(r.mutuals).toEqual(["Paul Neuhart", "Cole Ashworth", "Ana de la Cruz"]);
  });

  it("one person per card: insight-line names and avatars are not mutuals (live, Dec 6)", () => {
    const r = extractPage(fixture("linkedin-mutuals-insight.html"), URL_A);
    expect(r.mutuals).toEqual(["Dietrich van Loorn"]);
    expect(r.mutualsOf).toBe("Lorinda Chaney");
    expect(extractPage(fixture("linkedin-mutuals-insight-2.html"), URL_A).mutuals).toEqual(["Dietrich van Loorn", "Priya Raman"]);
  });

  it("knows the list by its URL, in both shapes", () => {
    expect(isMutualsList(new URL(URL_A))).toBe(true);
    expect(isMutualsList(new URL("https://www.linkedin.com/search/results/people/?network=%5B%22F%22%2C%22S%22%5D&connectionOf=%5B%22ACoAAB1%22%5D"))).toBe(true);
    expect(isMutualsList(new URL("https://www.linkedin.com/search/results/people/?keywords=shopify"))).toBe(false);
    expect(isMutualsList(new URL("https://www.linkedin.com/in/lorinda-chaney/"))).toBe(false);
  });

  it("leaves the owner blank when the page doesn't say (the popup asks)", () => {
    const doc = fixture("linkedin-mutuals.html");
    doc.querySelector(".search-reusables__filters-bar-grouping")!.remove();
    const r = extractPage(doc, URL_A);
    expect(r.mutualsOf).toBeUndefined();
    expect(r.mutualCards).toHaveLength(3);
  });
});

describe("readVisible (browser Scout)", () => {
  it("reads title, og tags, the main text and absolute links; skips scripts and screen-reader text", () => {
    const doc = new JSDOM(`<title>A new chapter · Cole Ashworth</title><meta property="og:description" content="Cole's blog">
      <nav>Home About</nav><main><h1>A new chapter</h1><p>After six years at Shopify, I'm joining   Lightspeed.</p>
      <script>var x = 1;</script><span class="visually-hidden">Skip</span><p><a href="/about#me">About</a> <a href="mailto:x@y.z">mail</a></p></main>`).window.document;
    const r = readVisible(doc, "https://cole.example/blog/new-chapter");
    expect(r).toMatchObject({ title: "A new chapter · Cole Ashworth", ogDescription: "Cole's blog", links: ["https://cole.example/about"] });
    expect(r.text).toBe("Cole's blog\nA new chapter\nAfter six years at Shopify, I'm joining Lightspeed.\nAbout mail");
    expect(r.text).not.toContain("var x");
  });

  it("caps the text", () => {
    const doc = new JSDOM(`<main><p>${"word ".repeat(5000)}</p></main>`).window.document;
    expect(readVisible(doc, "https://x.example/").text.length).toBe(VISIBLE_TEXT_MAX);
  });
});
