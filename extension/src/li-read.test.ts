// D54: what LinkedIn Scout may open, read and press, on saved LinkedIn pages (never the live site).
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { liPhotoUrl } from "./extract";
import { allowedLinkedInUrl, detectLinkedInWall, findControl, firstDegreeSearchUrl, pageCommand, peopleSearchUrl, profileUrl, readConnectionCards, readProfile, readResultCards, shownTotal } from "./li-read";

/** A constructed LinkedIn photo url, as the fixtures carry (D62). */
const PHOTO = (who: string) => `https://media.licdn.com/dms/image/v2/C4E03AQ${who}/profile-displayphoto-shrink_100_100/0/1600000000000?e=1767225600&v=beta&t=fixture`;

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
  it("allows her own 1st-degree search with no keywords (D59), and nothing broader", () => {
    expect(allowedLinkedInUrl(firstDegreeSearchUrl(3))).toEqual({ ok: true, kind: "search" });
    expect(allowedLinkedInUrl('https://www.linkedin.com/search/results/people/?network=["F"]&origin=MEMBER_PROFILE_CANNED_SEARCH&page=2')).toEqual({ ok: true, kind: "search" });
    expect(allowedLinkedInUrl('https://www.linkedin.com/search/results/people/?network=["F"]')).toEqual({ ok: true, kind: "search" });
    for (const u of [
      'https://www.linkedin.com/search/results/people/?network=["S"]', 'https://www.linkedin.com/search/results/people/?network=["O"]&page=2',
      'https://www.linkedin.com/search/results/people/?network=["F","S"]', 'https://www.linkedin.com/search/results/people/?network=["F"]&network=["S"]',
      'https://www.linkedin.com/search/results/people/?network=["F"]&page=101', 'https://www.linkedin.com/search/results/people/?network=["F"]&page=0',
      'https://www.linkedin.com/search/results/people/?network=["F"]&origin=GLOBAL_SEARCH_HEADER', 'https://www.linkedin.com/search/results/people/?network=["F"]&currentCompany=["1"]',
      'https://www.linkedin.com/search/results/people/?origin=MEMBER_PROFILE_CANNED_SEARCH&page=2', 'https://www.linkedin.com/search/results/content/?network=["F"]',
      'http://www.linkedin.com/search/results/people/?network=["F"]', 'https://www.linkedin.com:8443/in/x/',
    ]) expect(allowedLinkedInUrl(u).ok, u).toBe(false);
  });
  it("reads how many people LinkedIn says there are", () => {
    expect(shownTotal(new JSDOM(`<main><header><h1>1,234 connections</h1></header></main>`).window.document, "connections")).toBe(1234);
    expect(shownTotal(new JSDOM(`<main><h2>About 1,200 results</h2></main>`).window.document, "search")).toBe(1200);
    expect(shownTotal(new JSDOM(`<main><h1>Connections</h1><p>12 connections</p></main>`).window.document, "connections")).toBeUndefined();
  });
  it("cleans profile urls", () => {
    expect(profileUrl("/in/ana-de-la-cruz-77/?miniProfileUrn=x")).toBe("https://www.linkedin.com/in/ana-de-la-cruz-77/");
    expect(profileUrl("https://example.com/in/x")).toBeUndefined();
  });
});

describe("reading LinkedIn pages (fixtures)", () => {
  it("reads the mutual-connections results, skipping hidden members", () => {
    expect(readResultCards(fixture("linkedin-mutuals.html"), SEARCH)).toEqual([
      { name: "Paul Nuschke", headline: "Partnerships at Shopify | Ecommerce automation", location: "Ottawa, Ontario, Canada", url: "https://www.linkedin.com/in/paul-nuschke/", photo: PHOTO("Paul") },
      { name: "Cole Atkinson", headline: "Product Manager III at Lightspeed Commerce", location: "Toronto, Ontario, Canada", url: "https://www.linkedin.com/in/cole-atkinson-1a2b3c/" },
      { name: "Ana de la Cruz", headline: "Host, Small Rooms Podcast", url: "https://www.linkedin.com/in/ana-de-la-cruz-77/" },
    ]);
  });
  // Live, Dec 6: one card for Diederik van Liere whose insight line reads "Osher Ahn-Clifford, Byron
  // Wolfman & 60 other mutual connections · 15,045 followers" gave three mutuals, and a false path.
  it("takes only each card's own title, never its insight line, follower line or avatars", () => {
    const one = readResultCards(fixture("linkedin-mutuals-insight.html"), SEARCH);
    expect(one).toEqual([{ name: "Diederik van Liere", headline: "CTO at Wealthsimple", location: "Toronto, Ontario, Canada", url: "https://www.linkedin.com/in/diederikvanliere/", photo: PHOTO("Diederik") }]);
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
  it("locates a control for a real click only where it is pressable, on screen and not covered (D59)", () => {
    const CONN = "https://www.linkedin.com/mynetwork/invite-connect/connections/";
    const dom = new JSDOM(`<main><ul><li><a href="/in/ana/">Ana</a><button aria-label="Send a message to Ana">Message</button></li></ul><button id="m"><span>Show more results</span></button></main>`);
    const doc = dom.window.document;
    const more = doc.getElementById("m")!;
    const span = more.querySelector("span")!;
    more.getBoundingClientRect = () => ({ left: 100, top: 300, width: 200, height: 40, right: 300, bottom: 340, x: 100, y: 300, toJSON() {} });
    more.scrollIntoView = vi.fn();
    const clicked = vi.fn(); more.addEventListener("click", clicked);
    (doc as unknown as { elementFromPoint: (x: number, y: number) => Element | null }).elementFromPoint = () => span;
    expect(pageCommand(doc, CONN, win(), { op: "locate", control: "show-more" })).toEqual({ ok: true, at: { x: 200, y: 320 }, control: "show-more" });
    expect(more.scrollIntoView).toHaveBeenCalled();
    expect(pageCommand(doc, SEARCH, win(), { op: "locate", control: "show-more" })).toMatchObject({ ok: false });   // only on her connections list
    expect(pageCommand(doc, CONN, win(), { op: "locate", control: "next" })).toMatchObject({ ok: false });         // Next only on a search
    expect(pageCommand(doc, "https://www.linkedin.com/messaging/", win(), { op: "locate", control: "show-more" })).toMatchObject({ ok: false });
    (doc as unknown as { elementFromPoint: () => Element | null }).elementFromPoint = () => doc.querySelector('[aria-label^="Send a message"]');
    expect(pageCommand(doc, CONN, win(), { op: "locate", control: "show-more" })).toEqual({ ok: false, why: "something covers the button" });
    expect(clicked).not.toHaveBeenCalled();                     // locating never presses
  });
  it("measures the list's own scroll container, not the window (D59)", () => {
    const dom = new JSDOM(`<body><div id="ws" style="overflow-y: auto"><main><ul><li><a href="/in/ana/">Ana</a></li><li><a href="/in/ben/">Ben</a></li></ul></main></div></body>`);
    const doc = dom.window.document;
    const ws = doc.getElementById("ws")!;
    Object.defineProperties(ws, { scrollHeight: { value: 3000 }, clientHeight: { value: 600 }, scrollTop: { value: 2400, writable: true } });
    ws.getBoundingClientRect = () => ({ left: 0, top: 50, width: 1000, height: 600, right: 1000, bottom: 650, x: 0, y: 50, toJSON() {} });
    const w = { ...win(), innerWidth: 1000, getComputedStyle: (el: Element) => ({ overflowY: (el as HTMLElement).style.overflowY }) };
    const r = pageCommand(doc, "https://www.linkedin.com/mynetwork/invite-connect/connections/", w, { op: "measure" });
    expect(r).toEqual({ ok: true, measure: { x: 500, y: 350, step: 510, top: 2400, atBottom: true, count: 2, last: "/in/ben/" } });
  });
  it("knows LinkedIn's walls", () => {
    expect(detectLinkedInWall({ url: "https://www.linkedin.com/checkpoint/challenge/", title: "Security Verification | LinkedIn", text: "Let's do a quick security check" })).not.toBeNull();
    expect(detectLinkedInWall({ url: SEARCH, title: "Search | LinkedIn", text: "Paul Nuschke\n".repeat(400) })).toBeNull();
  });
});

// D62: each person's own photo, from their own card only; never a neighbour's, an insight avatar or the ghost.
describe("LinkedIn photos (D62)", () => {
  const CONNECTIONS = "https://www.linkedin.com/mynetwork/invite-connect/connections/";
  it("accepts only LinkedIn member photos", () => {
    expect(liPhotoUrl(PHOTO("Ana"))).toBe(PHOTO("Ana"));
    for (const u of [
      "data:image/gif;base64,R0lGODlhAQABAAAAACw=", "https://static.licdn.com/aero-v1/sc/h/9c8pery4andzj6ohjkjp54ma2",
      "http://media.licdn.com/dms/image/x/y", "https://media.licdn.com/media/x.jpg", "https://evil.com/dms/image/x",
      "https://media.licdn.com.evil.com/dms/image/x", "https://media.licdn.com/dms/image/ghost-person/x", `https://media.licdn.com/dms/image/${"x".repeat(1_000)}`, "",
    ]) expect(liPhotoUrl(u), u.slice(0, 60)).toBeUndefined();
  });
  it("a profile's top-card photo", () => {
    expect(readProfile(fixture("linkedin-profile.html"), PROFILE).photo).toBe(PHOTO("Leonice"));
  });
  it("never the insight line's avatars: a card with no photo of its own gets none", () => {
    const two = readResultCards(fixture("linkedin-mutuals-insight-2.html"), SEARCH);
    expect(two.map(p => p.photo)).toEqual([undefined, undefined]);
  });
  it("never the ghost avatar", () => {
    const cole = readResultCards(fixture("linkedin-mutuals.html"), SEARCH).find(p => p.name === "Cole Atkinson");
    expect(cole?.photo).toBeUndefined();
  });
  it("her connections list: each card's own photo (alt or own link), never the next card's", () => {
    const doc = new JSDOM(`<main><ul>
      <li class="mn-connection-card"><a href="/in/ana-77/"><img alt="" src="${PHOTO("Ana")}"><span class="mn-connection-card__name">Ana de la Cruz</span></a><span class="mn-connection-card__occupation">Host</span></li>
      <li class="mn-connection-card"><a href="/in/bo-88/"><span class="mn-connection-card__name">Bo Chen</span></a><img alt="Ana de la Cruz" src="${PHOTO("Ana2")}"></li>
      <li class="mn-connection-card"><a href="/in/cy-99/"><img alt="Cy Park’s profile picture" src="${PHOTO("Cy")}"><span class="mn-connection-card__name">Cy Park</span></a></li>
    </ul></main>`).window.document;
    expect(readConnectionCards(doc, CONNECTIONS).map(p => [p.name, p.photo])).toEqual([
      ["Ana de la Cruz", PHOTO("Ana")], ["Bo Chen", undefined], ["Cy Park", PHOTO("Cy")],
    ]);
  });
});
