import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { extractPage, firstSegment, handleFromUrl, looksLikeName, parseMutuals, siteOf } from "./extract";

const fixture = (name: string) => new JSDOM(readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), "utf8")).window.document;

describe("extractPage on saved fixtures", () => {
  it("reads a LinkedIn profile header and the mutuals line", () => {
    const r = extractPage(fixture("linkedin-profile.html"), "https://www.linkedin.com/in/leonice-cheung/?miniProfile=abc");
    expect(r).toEqual({
      site: "linkedin",
      url: "https://www.linkedin.com/in/leonice-cheung/",
      title: "(3) Leonice Cheung | LinkedIn",
      name: "Leonice Cheung",
      headline: "Senior Product Manager at Shopify | Merchant tools",
      org: "Shopify",
      handles: ["linkedin.com/in/leonice-cheung"],
      mutuals: ["Cole Atkinson", "Paul Nuschke"],
      mutualCount: 14,
    });
  });

  it("falls back to the experience card for the company", () => {
    const doc = fixture("linkedin-profile.html");
    doc.querySelector('[aria-label^="Current company"]')!.remove();
    doc.querySelector(".text-body-medium")!.textContent = "Building merchant tools";
    expect(extractPage(doc, "https://www.linkedin.com/in/leonice-cheung/").org).toBe("Shopify");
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
