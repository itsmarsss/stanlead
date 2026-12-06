import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { placeIsTheirs, placeKey, placeOnPage, samePlace, sharedPlaces, specificPlace } from "./places";
import type { Place } from "./types";

const ev = (name: string) => ({ name, type: "event" as const });
const at = (name: string, quote: string, url = "https://x.example/p"): Place => ({ name, type: "event", quote, url });

describe("samePlace (code decides, never the model)", () => {
  it("matches spelling variants of the same event and keeps the year", () => {
    expect(samePlace(ev("Creator Week 2025"), ev("CreatorWeek 2025"))).toBe(true);
    expect(samePlace(ev("Creator Week 2025"), ev("creatorweek 2025"))).toBe(true);
    expect(samePlace(ev("Creator Week 2025"), ev("Creator Week 2023"))).toBe(false);
    expect(samePlace(ev("Creator Week 2025"), ev("Creator Week"))).toBe(false);          // Jaccard 2/3 < 0.8
    expect(samePlace(ev("Creator Week 2025"), ev("Creator Week 2025 Toronto"))).toBe(false);   // 3/4 < 0.8
  });

  it("normalises orgs with normOrg and never matches an org with an event", () => {
    expect(placeKey("Glow Recipe Inc.", "org")).toBe("glow recipe");
    expect(samePlace({ name: "Glow Recipe Inc.", type: "org" }, { name: "Glow Recipe", type: "org" })).toBe(true);
    expect(samePlace({ name: "Glow Recipe", type: "school" }, { name: "Glow Recipe", type: "org" })).toBe(true);
    expect(samePlace({ name: "Glow Recipe", type: "org" }, ev("Glow Recipe"))).toBe(false);
  });

  it("refuses one generic word as a place", () => {
    expect(specificPlace("Podcast", "show")).toBe(false);
    expect(specificPlace("the panel", "event")).toBe(true);    // two words; still needs its quote to name it
    expect(specificPlace("Glow Talk", "show")).toBe(true);
  });
});

describe("placeOnPage (the quote check, unchanged)", () => {
  const page = "Kay Brooks makes skincare videos. Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage.";
  it("keeps a place whose quote is on the page and names it", () => {
    expect(placeOnPage({ name: "CreatorWeek 2025", type: "event", quote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage." }, page)).toBeGreaterThan(0);
    expect(placeOnPage({ name: "Creator Week 2025", type: "event", quote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage." }, page)).toBeGreaterThan(0);
  });
  it("drops a made-up quote, a quote that doesn't name the place, and a short quote", () => {
    expect(placeOnPage({ name: "Milan Beauty Summit", type: "event", quote: "Kay Brooks gave the keynote at the Milan Beauty Summit." }, page)).toBe(-1);
    expect(placeOnPage({ name: "VidCon 2025", type: "event", quote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage." }, page)).toBe(-1);
    expect(placeOnPage({ name: "CreatorWeek 2025", type: "event", quote: "CreatorWeek 2025" }, page)).toBe(-1);
    expect(placeOnPage({ name: "Podcast", type: "show", quote: "Kay Brooks also spoke at CreatorWeek 2025 on the creator economy stage." }, page)).toBe(-1);
  });
  it("gives a place only to people named near its quote", () => {
    const text = `Jordan Park spoke at Creator Week 2025. ${"Filler sentence about something else. ".repeat(30)}Maya Lee runs partnerships.`;
    const pos = placeOnPage({ name: "Creator Week 2025", type: "event", quote: "Jordan Park spoke at Creator Week 2025." }, text);
    expect(pos).toBeGreaterThanOrEqual(0);
    expect(placeIsTheirs({ name: "Jordan Park", aliases: [] }, text, pos)).toBe(true);
    expect(placeIsTheirs({ name: "Maya Lee", aliases: [] }, text, pos)).toBe(false);
  });
});

describe("sharedPlaces", () => {
  it("intersects A's places with theirs, one pair per A place", () => {
    const a = [at("CreatorWeek 2025", "a1"), at("VidCon 2024", "a2"), at("Creator Week 2025", "a3")];
    const theirs = [at("Creator Week 2025", "t1"), at("VidCon 2023", "t2")];
    expect(sharedPlaces(a, theirs).map(s => [s.a.quote, s.their.quote])).toEqual([["a1", "t1"]]);
  });
});

// D39 follow-up, from live3 (Dec 6): 0 place.shared in 9 runs. On real pages the model either
// returned no places (the prompt demanded a quote naming both the place and the person) or a
// first-person sentence on the person's own post ("I met Jules Moreau at XP Game Summit") that
// never names them within 600 characters.
describe("places on real page shapes (D39 follow-up)", () => {
  const KIT = readFileSync(join(__dirname, "../eval/fixtures/pages/newsletter-byline-first-person.txt"), "utf8");
  const ROSA = { name: "Rosa Delgado", aliases: [] };
  const met = "I met Jules Moreau at XP Game Summit in Toronto a couple weeks ago, and the guy is the real deal.";

  it("a first-person sentence under the person's own byline is theirs", () => {
    const pos = placeOnPage({ name: "XP Game Summit", type: "event", quote: met }, KIT);
    expect(pos).toBeGreaterThan(600);
    expect(placeIsTheirs(ROSA, KIT, pos)).toBe(true);
    expect(placeIsTheirs({ name: "Jules Moreau", aliases: [] }, KIT, pos)).toBe(true);      // named in the quote
    const csm = placeOnPage({ name: "Riverside", type: "org", quote: "So I am happy to announce that I have started a new role as Enterprise CSM for Riverside!" }, KIT);
    expect(placeIsTheirs(ROSA, KIT, csm)).toBe(true);
  });

  it("without the byline, or for a sentence not in the first person, the 600-character rule stands", () => {
    const noByline = KIT.replace("June 2, 2026", "Host of Pixel Pals");
    expect(placeIsTheirs(ROSA, noByline, placeOnPage({ name: "XP Game Summit", type: "event", quote: met }, noByline))).toBe(false);
    const third = KIT.replace(met, "Jules Moreau met the organisers at XP Game Summit in Toronto a couple weeks ago, and loved it.");
    const pos = placeOnPage({ name: "XP Game Summit", type: "event", quote: "Jules Moreau met the organisers at XP Game Summit in Toronto a couple weeks ago, and loved it." }, third);
    expect(pos).toBeGreaterThan(600);
    expect(placeIsTheirs(ROSA, third, pos)).toBe(false);
    const quoted = KIT.replace(met, `"I met the team at XP Game Summit in Toronto," says Jules Moreau.`);
    const qpos = placeOnPage({ name: "XP Game Summit", type: "event", quote: `"I met the team at XP Game Summit in Toronto," says Jules Moreau.` }, quoted);
    expect(placeIsTheirs(ROSA, quoted, qpos)).toBe(false);
  });

  it("a year outside the quote counts only when the page gives it next to the quote", () => {
    const page = "Creator Week 2025, Toronto. Speakers and panels. Maya Lee spoke at Creator Week on the creator economy stage.";
    const q = "Maya Lee spoke at Creator Week on the creator economy stage.";
    expect(placeOnPage({ name: "Creator Week 2025", type: "event", quote: q }, page)).toBeGreaterThan(0);
    expect(placeOnPage({ name: "Creator Week 2023", type: "event", quote: q }, page)).toBe(-1);
    const far = `Creator Week 2025, Toronto. ${"Filler sentence about something else. ".repeat(30)}${q}`;
    expect(placeOnPage({ name: "Creator Week 2025", type: "event", quote: q }, far)).toBe(-1);
    // The words other than the year must still be in the quote.
    expect(placeOnPage({ name: "VidCon 2025", type: "event", quote: q }, page)).toBe(-1);
  });
});
