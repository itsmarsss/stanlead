// D54: what LinkedIn Scout may open, read and press, on saved LinkedIn pages (never the live site).
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { allowedLinkedInUrl, detectLinkedInWall, findControl, pageCommand, peopleSearchUrl, profileUrl, readProfile, readResultCards } from "./li-read";

const fixture = (name: string) => new JSDOM(readFileSync(new URL(`../test/fixtures/${name}`, import.meta.url), "utf8")).window.document;
const SEARCH = "https://www.linkedin.com/search/results/people/?facetConnectionOf=%5B%22ACoAAB1%22%5D&origin=MEMBER_PROFILE_CANNED_SEARCH";
const PROFILE = "https://www.linkedin.com/in/leonice-cheung/";
const win = () => ({ scrollBy: vi.fn(), innerHeight: 800 });

describe("allowedLinkedInUrl", () => {
  it("allows her connections list, a profile's top page and people searches", () => {
    expect(allowedLinkedInUrl("https://www.linkedin.com/mynetwork/invite-connect/connections/")).toEqual({ ok: true, kind: "connections" });
    expect(allowedLinkedInUrl(PROFILE)).toEqual({ ok: true, kind: "profile" });
    expect(allowedLinkedInUrl(SEARCH)).toEqual({ ok: true, kind: "search" });
    expect(allowedLinkedInUrl(peopleSearchUrl("Leonice Cheung", "Shopify"))).toEqual({ ok: true, kind: "search" });
  });
  it("refuses messaging, settings, jobs, other hosts, http, sub-pages and bare searches", () => {
    for (const u of [
      "https://www.linkedin.com/messaging/thread/1/", "https://www.linkedin.com/settings/", "https://www.linkedin.com/jobs/view/1",
      "https://www.linkedin.com/feed/", "https://evil.com/in/x/", "http://www.linkedin.com/in/x/", "https://www.linkedin.com/in/x/overlay/contact-info/",
      "https://www.linkedin.com/search/results/people/", "https://user:pw@www.linkedin.com/in/x/", "not a url",
    ]) expect(allowedLinkedInUrl(u).ok, u).toBe(false);
  });
  it("cleans profile urls", () => {
    expect(profileUrl("/in/ana-de-la-cruz-77/?miniProfileUrn=x")).toBe("https://www.linkedin.com/in/ana-de-la-cruz-77/");
    expect(profileUrl("https://example.com/in/x")).toBeUndefined();
  });
});

describe("reading LinkedIn pages (fixtures)", () => {
  it("reads the mutual-connections results, skipping hidden members", () => {
    expect(readResultCards(fixture("linkedin-mutuals.html"), SEARCH)).toEqual([
      { name: "Paul Nuschke", headline: "Partnerships at Shopify | Ecommerce automation", location: "Ottawa, Ontario, Canada", url: "https://www.linkedin.com/in/paul-nuschke/" },
      { name: "Cole Atkinson", headline: "Product Manager III at Lightspeed Commerce", location: "Toronto, Ontario, Canada", url: "https://www.linkedin.com/in/cole-atkinson-1a2b3c/" },
      { name: "Ana de la Cruz", headline: "Host, Small Rooms Podcast", url: "https://www.linkedin.com/in/ana-de-la-cruz-77/" },
    ]);
  });
  // Live, Dec 6: one card for Diederik van Liere whose insight line reads "Osher Ahn-Clifford, Byron
  // Wolfman & 60 other mutual connections · 15,045 followers" gave three mutuals, and a false path.
  it("takes only each card's own title, never its insight line, follower line or avatars", () => {
    const one = readResultCards(fixture("linkedin-mutuals-insight.html"), SEARCH);
    expect(one).toEqual([{ name: "Diederik van Liere", headline: "CTO at Wealthsimple", location: "Toronto, Ontario, Canada", url: "https://www.linkedin.com/in/diederikvanliere/" }]);
    const two = readResultCards(fixture("linkedin-mutuals-insight-2.html"), SEARCH);
    expect(two.map(p => p.name)).toEqual(["Diederik van Liere", "Priya Raman"]);
    expect(two[1]).toEqual({ name: "Priya Raman", headline: "Engineering Manager at Shopify", location: "Waterloo, Ontario, Canada", url: "https://www.linkedin.com/in/priya-raman-42/" });
  });
  it("still skips insight names when the page has no card markup at all", () => {
    for (const f of ["linkedin-mutuals-insight.html", "linkedin-mutuals-insight-2.html"]) {
      const doc = fixture(f);
      for (const el of Array.from(doc.querySelectorAll("[role=listitem], li"))) {
        const div = doc.createElement("div"); div.append(...Array.from(el.childNodes)); el.replaceWith(div);
      }
      const names = readResultCards(doc, SEARCH).map(p => p.name);
      expect(names, f).not.toContain("Osher Ahn-Clifford");
      expect(names, f).not.toContain("Byron Wolfman");
      expect(names, f).toContain("Diederik van Liere");
    }
  });
  it("a profile's mutuals line is a hint, never the list", () => {
    const doc = new JSDOM(`<main><h1>Leonice Cheung</h1><a href="/search/results/people/?facetConnectionOf=%5B%22x%22%5D"><span>Diederik van Liere and 2 other mutual connections</span></a></main>`).window.document;
    const p = readProfile(doc, PROFILE);
    expect(p).toMatchObject({ name: "Leonice Cheung", mutualCount: 3, mutualHint: ["Diederik van Liere"] });
    const r = pageCommand(doc, PROFILE, win(), { op: "read" });
    expect(r).toMatchObject({ ok: true, kind: "profile", results: [] });   // the hint never becomes results
  });
  it("reads a profile's name and its mutual connections link", () => {
    const p = readProfile(fixture("linkedin-profile.html"), PROFILE);
    expect(p.name).toBe("Leonice Cheung");
    expect(p.mutualsUrl).toMatch(/^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?facetConnectionOf=/);
  });
  it("pageCommand read: kind, results, controls", () => {
    const r = pageCommand(fixture("linkedin-mutuals.html"), SEARCH, win(), { op: "read" });
    expect(r).toMatchObject({ ok: true, kind: "search", connections: [], controls: { showMore: false, next: false } });
    expect((r as { results: unknown[] }).results).toHaveLength(3);
  });
});

describe("the only things Scout may press", () => {
  it("never presses Connect, whatever is asked", () => {
    const doc = fixture("linkedin-mutuals.html");
    const connect = Array.from(doc.querySelectorAll("button")).find(b => /connect/i.test(b.textContent ?? ""))!;
    const clicked = vi.fn(); connect.addEventListener("click", clicked);
    expect(pageCommand(doc, SEARCH, win(), { op: "click", control: "connect" as never })).toMatchObject({ ok: false });
    expect(pageCommand(doc, SEARCH, win(), { op: "type" } as never)).toMatchObject({ ok: false });
    expect(pageCommand(doc, SEARCH, win(), { op: "click", control: "next" })).toMatchObject({ ok: false });   // no Next on this page
    expect(clicked).not.toHaveBeenCalled();
  });
  it("presses Next only on a search, and a Next that names an action is not Next", () => {
    const doc = new JSDOM(`<main><button aria-label="Next">Next</button><button>Connect</button></main>`).window.document;
    const next = doc.querySelector("button")!; const clicked = vi.fn(); next.addEventListener("click", clicked);
    expect(pageCommand(doc, PROFILE, win(), { op: "click", control: "next" })).toMatchObject({ ok: false });
    expect(pageCommand(doc, SEARCH, win(), { op: "click", control: "next" })).toEqual({ ok: true, clicked: "next" });
    expect(clicked).toHaveBeenCalledOnce();
    const bad = new JSDOM(`<main><button aria-label="Next: connect with Paul">Next</button></main>`).window.document;
    expect("why" in findControl(bad, "next")).toBe(true);
  });
  it("scrolls only on its own pages", () => {
    const w = win();
    expect(pageCommand(fixture("linkedin-mutuals.html"), "https://www.linkedin.com/messaging/", w, { op: "scroll" })).toMatchObject({ ok: false });
    expect(pageCommand(fixture("linkedin-mutuals.html"), SEARCH, w, { op: "scroll" })).toEqual({ ok: true, scrolled: true });
    expect(w.scrollBy).toHaveBeenCalledOnce();
  });
  it("knows LinkedIn's walls", () => {
    expect(detectLinkedInWall({ url: "https://www.linkedin.com/checkpoint/challenge/", title: "Security Verification | LinkedIn", text: "Let's do a quick security check" })).not.toBeNull();
    expect(detectLinkedInWall({ url: SEARCH, title: "Search | LinkedIn", text: "Paul Nuschke\n".repeat(400) })).toBeNull();
  });
});
