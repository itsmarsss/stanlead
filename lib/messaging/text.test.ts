import { describe, expect, it } from "vitest";
import type { RunEvent } from "../events";
import { emptySnapshot } from "../testing/ctx";
import type { Person } from "../types";
import { KIT_LINE, MAX_KNOWS, NEXT_GOAL, isAck, isSkip, parseKnows, isProfileWord, isReset, orbitList, parseProfile, parseReply, relationLabel, resolveId, resultTexts, splitText } from "./text";

describe("parseReply", () => {
  it("reads 1,4 and 1 and 4 as two taps at closeness 2", () => {
    expect(parseReply("1,4", 8)).toEqual({ none: false, taps: [{ n: 1, closeness: 2 }, { n: 4, closeness: 2 }] });
    expect(parseReply("1 and 4", 8)).toEqual({ none: false, taps: [{ n: 1, closeness: 2 }, { n: 4, closeness: 2 }] });
    expect(parseReply("1, 4", 8).taps.map(t => t.n)).toEqual([1, 4]);
  });

  it("keeps numbers inside a note as note text", () => {
    expect(parseReply("1 we did 2 collabs", 8)).toEqual({ none: false, taps: [{ n: 1, closeness: 2, voiceNote: "we did 2 collabs" }] });
  });

  it("reads know well or close as closeness 3", () => {
    expect(parseReply("2 know well", 8).taps).toEqual([{ n: 2, closeness: 3 }]);
    expect(parseReply("1 close friend from college", 8).taps).toEqual([{ n: 1, closeness: 3, voiceNote: "close friend from college" }]);
    expect(parseReply("1 know well we filmed a collab, 2, 3 close", 8).taps).toEqual([
      { n: 1, closeness: 3, voiceNote: "know well we filmed a collab" },
      { n: 2, closeness: 2 },
      { n: 3, closeness: 3 },
    ]);
  });

  it("glues a note split by and back together", () => {
    expect(parseReply("1 we met at VidCon and did a collab", 8).taps).toEqual([{ n: 1, closeness: 2, voiceNote: "we met at VidCon and did a collab" }]);
  });

  it("ignores numbers out of range and text without numbers; reads none", () => {
    expect(parseReply("9", 8).taps).toEqual([]);
    expect(parseReply("hmm not sure", 8).taps).toEqual([]);
    expect(parseReply("none", 8)).toEqual({ taps: [], none: true });
    expect(parseReply("I know 3", 8).taps).toEqual([{ n: 3, closeness: 2 }]);
  });
});

describe("parseKnows and isSkip (D49)", () => {
  it("reads comma, semicolon, newline or 'and' separated full names, with 'know well' meaning closeness 3", () => {
    expect(parseKnows("Arina Hemati, Sam Okafor")).toEqual([{ name: "Arina Hemati" }, { name: "Sam Okafor" }]);
    expect(parseKnows("Arina Hemati (know well)\nSam Okafor; Priya Shah")).toEqual([{ name: "Arina Hemati", closeness: 3 }, { name: "Sam Okafor" }, { name: "Priya Shah" }]);
    expect(parseKnows("Jordan Park and Lena O'Neil close")).toEqual([{ name: "Jordan Park" }, { name: "Lena O'Neil", closeness: 3 }]);
    expect(parseKnows("Sam Okafor, Sam OKAFOR")).toEqual([{ name: "Sam Okafor" }]);
  });

  it("is null unless every part is a full name", () => {
    expect(parseKnows("Arina")).toBeNull();
    expect(parseKnows("maybe a couple people")).toBeNull();
    expect(parseKnows("Ana de Souza")).toEqual([{ name: "Ana de Souza" }]);
    expect(parseKnows("Arina Hemati, Sam")).toBeNull();
    expect(parseKnows("I think I know a few people at Glossier maybe")).toBeNull();
    expect(parseKnows("https://linktr.ee/kay")).toBeNull();
    expect(parseKnows("")).toBeNull();
  });

  it(`keeps at most ${MAX_KNOWS} names`, () => {
    const names = Array.from({ length: 12 }, (_, i) => `Person ${"ABCDEFGHIJKL"[i]}name`);
    expect(parseKnows(names.join(", "))).toHaveLength(MAX_KNOWS);
  });

  it("skip words move on", () => {
    for (const w of ["skip", "Skip.", "no", "None", "nobody", "no one", "nope", "pass"]) expect(isSkip(w), w).toBe(true);
    for (const w of ["Arina Hemati", "yes", "skipper"]) expect(isSkip(w), w).toBe(false);
  });
});

describe("isReset", () => {
  it("matches new, reset and start over, any case", () => {
    for (const w of ["new", "NEW", "reset", "Start over", "start  over!", " reset. "]) expect(isReset(w)).toBe(true);
    for (const w of ["new goal: a podcast", "renew", "1", "start"]) expect(isReset(w)).toBe(false);
  });
});

describe("splitText", () => {
  it("leaves short texts alone", () => {
    expect(splitText("hello")).toEqual(["hello"]);
  });

  it("splits on lines, then sentences, then words, each under the limit", () => {
    const lines = Array.from({ length: 30 }, (_, i) => `Line ${i} says something reasonably long here.`).join("\n");
    const parts = splitText(lines, 600);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(600);
    expect(parts.join("\n")).toBe(lines);
    const para = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} ends here.`).join(" ");
    const sp = splitText(para, 200);
    for (const p of sp) { expect(p.length).toBeLessThanOrEqual(200); expect(p.endsWith(".")).toBe(true); }
    expect(sp.join(" ")).toBe(para);
    for (const p of splitText("word ".repeat(300), 100)) expect(p.length).toBeLessThanOrEqual(100);
  });
});

describe("parseProfile", () => {
  it("takes a name, an about line and links", () => {
    expect(parseProfile("Kay Brooks, beauty creator, 40k on YouTube https://linktr.ee/kaybeauty")).toEqual({
      name: "Kay Brooks", about: "beauty creator, 40k on YouTube", links: ["https://linktr.ee/kaybeauty"],
    });
    expect(parseProfile("I'm Sam Lee - indie game dev")).toEqual({ name: "Sam Lee", about: "indie game dev", links: [] });
  });

  it("falls back to You when the line isn't a name, and accepts a bare link", () => {
    expect(parseProfile("beauty creator in Toronto")).toEqual({ name: "You", about: "beauty creator in Toronto", links: [] });
    expect(parseProfile("https://stan.store/kay.")).toEqual({ name: "You", links: ["https://stan.store/kay"] });
  });

  it("a link alone, or with a few words, is the profile with no name; a name alone is a name (D48)", () => {
    expect(parseProfile("stan.store/erintreloar")).toEqual({ name: "You", links: ["https://stan.store/erintreloar"] });
    expect(parseProfile("linktr.ee/kaybeauty.")).toEqual({ name: "You", links: ["https://linktr.ee/kaybeauty"] });
    expect(parseProfile("kaybrooks.com")).toEqual({ name: "You", links: ["https://kaybrooks.com"] });
    expect(parseProfile("here's mine: https://linktr.ee/kay beauty creator")).toEqual({ name: "You", about: "here's mine: beauty creator", links: ["https://linktr.ee/kay"] });
    expect(parseProfile("Erin Treloar")).toEqual({ name: "Erin Treloar", links: [] });
    expect(parseProfile("Erin Treloar stan.store/erintreloar")).toEqual({ name: "Erin Treloar", links: ["https://stan.store/erintreloar"] });
    // An email address or "e.g." is not a link.
    expect(parseProfile("beauty creator, kay@gmail.com").links).toEqual([]);
  });
});

const person = (id: string, name: string, extra: Partial<Person> = {}): Person => ({ id, name, aliases: [], handles: [], urls: [], ...extra });
let seq = 0;
const ev = (e: Record<string, unknown>) => ({ seq: seq++, t: 0, ...e }) as RunEvent;
const target = (p: Person) => ev({ type: "target.found", target: { person: p, fit: 0.9, fitReason: "", sourceUrl: "", sourceQuote: "", named: false } });
const edge = (from: string, to: string) => ({ id: `${from}-${to}`, from, to, relation: "collaborated", evidenceUrl: "https://creatorweek.example/panels", evidenceQuote: "q", evidenceVia: "page", pageDate: "unknown", confidence: 0.8, foundVia: [] });

describe("orbitList", () => {
  it("puts the first target's people first: suggested, linked, then org", () => {
    const evs = [
      target(person("maya", "Maya Lee", { headline: "Head of Partnerships at Glow" })),
      target(person("leo", "Leo Kim")),
      ev({ type: "person.near", dId: "leo", ring: "linked", person: person("other", "Other Person"), edge: edge("other", "leo") }),
      ev({ type: "person.near", dId: "maya", ring: "org", person: person("org1", "Org One", { org: "Glow" }) }),
      ev({ type: "person.near", dId: "maya", ring: "linked", person: person("jordan", "Jordan Park"), edge: edge("jordan", "maya") }),
      ev({ type: "person.near", dId: "maya", ring: "linked", person: person("sam", "Sam O") , edge: edge("sam", "maya") }),
      ev({ type: "person.suggested", personId: "sam", dId: "maya", edgeId: "x" }),
      ev({ type: "person.near", dId: "maya", ring: "linked", person: person("leo", "Leo Kim"), edge: edge("leo", "maya") }),
    ];
    const l = orbitList(evs);
    expect(l.target?.person.id).toBe("maya");
    expect(l.picks.map(p => p.personId)).toEqual(["sam", "jordan", "org1", "other"]);
    expect(l.picks[1].label).toBe("collab (creatorweek.example)");
    expect(l.picks[2].label).toBe("at Glow");
    expect(l.picks[3].label).toContain("near Leo");
    expect(l.count).toBe(4);
    expect(orbitList(evs, 2).picks).toHaveLength(2);
  });

  it("one-way relations read from the listed person's side of the stored edge (live round 4)", () => {
    const hosted = (from: string, to: string) => ({ ...edge(from, to), relation: "hosted", evidenceUrl: "https://thestoryofabrand.com/ep" });
    const evs = [
      target(person("oyeta", "Oyéta Kokoroko")),
      ev({ type: "person.near", dId: "oyeta", ring: "linked", person: person("rose", "Rose Hamilton"), edge: hosted("rose", "oyeta") }),
      ev({ type: "person.near", dId: "oyeta", ring: "linked", person: person("eitan", "Eitan Koter"), edge: hosted("oyeta", "eitan") }),
      ev({ type: "person.near", dId: "oyeta", ring: "linked", person: person("arina", "Arina Hemati"), edge: { ...edge("oyeta", "arina"), relation: "worked_with" } }),
    ];
    expect(orbitList(evs).picks.map(p => `${p.name}: ${p.label}`)).toEqual([
      "Rose Hamilton: hosted Oyéta (thestoryofabrand.com)",
      "Eitan Koter: was hosted by Oyéta (thestoryofabrand.com)",
      "Arina Hemati: worked together (creatorweek.example)",
    ]);
    expect(relationLabel({ from: "d", to: "p", relation: "guest_of" }, "p", "Maya Lee")).toBe("hosted Maya");
    expect(relationLabel({ from: "p", to: "d", relation: "guest_of" }, "p", "Maya Lee")).toBe("was a guest of Maya");
    expect(relationLabel({ from: "p", to: "d", relation: "mentored" }, "x", "Maya Lee")).toBe("mentored");
  });

  it("knows reset, profile and thanks words", () => {
    expect(["new", "Reset!", "start  over"].every(isReset)).toBe(true);
    expect(["profile", "Change profile."].every(isProfileWord)).toBe(true);
    expect(["Thanks!", "thank you so much", "ok", "Got it."].every(isAck)).toBe(true);
    expect(isAck("Get on a podcast about skincare")).toBe(false);
    expect(NEXT_GOAL).toBe("Text me your next goal anytime.");
  });

  it("follows merges", () => {
    const evs = [
      target(person("maya", "Maya Lee")),
      ev({ type: "person.near", dId: "maya", ring: "linked", person: person("j1", "Jordan"), edge: edge("j1", "maya") }),
      ev({ type: "person.near", dId: "maya", ring: "linked", person: person("j2", "Jordan Park"), edge: edge("j2", "maya") }),
      ev({ type: "people.merged", into: "j2", from: ["j1"] }),
    ];
    expect(orbitList(evs).picks.map(p => p.personId)).toEqual(["j2"]);
    expect(resolveId(evs, "j1")).toBe("j2");
  });
});

describe("resultTexts", () => {
  const base = () => {
    const s = emptySnapshot({ name: "Kay", links: [] }, "a brand deal");
    s.people.jordan = person("jordan", "Jordan Park");
    s.people.maya = person("maya", "Maya Lee");
    return s;
  };

  it("sends the path, why, 3 points, the ask to B and the card", () => {
    const s = base();
    s.paths = [{ id: "p1", kind: "direct", nodes: ["a", "jordan", "maya"], edges: [], fit: 1, linkStrengths: [], score: 1, weakest: { index: 0, label: "" }, flags: [], why: "Jordan did a panel with Maya." }];
    s.messages.p1 = { toB: "Hey Jordan, could you intro me to Maya?", toD: "Hi Maya", style: "generic",
      talkingPoints: { withB: [], withD: ["one", "two", "three", "four"].map(point => ({ point, url: null })) } };
    const t = resultTexts(s, "http://x/c/abc?k=t");
    expect(t[0]).toBe("You → Jordan Park → Maya Lee\n\nJordan did a panel with Maya.");
    expect(t[1]).toBe("Things to talk about with Maya:\n1. one\n2. two\n3. three");
    expect(t[2]).toContain("Your ask to Jordan (ready to forward):\n\nHey Jordan");
    expect(t[3]).toBe("Path Card (send it to Jordan to vouch for you): http://x/c/abc?k=t");
    expect(t.join("\n")).not.toContain(KIT_LINE);
  });

  it("says the card is a media kit when the run read offers (D45)", () => {
    const s = base();
    s.paths = [{ id: "p1", kind: "direct", nodes: ["a", "jordan", "maya"], edges: [], fit: 1, linkStrengths: [], score: 1, weakest: { index: 0, label: "" }, flags: [], why: "Jordan did a panel with Maya." }];
    s.messages.p1 = { toB: "Hey Jordan", toD: "Hi Maya", style: "generic", talkingPoints: { withB: [], withD: [] } };
    s.normalized = { aboutA: "", goal: { intent: "", domain: "", constraints: [] }, aliases: [], handles: [], orgs: [], isCreator: true, styleSamples: [],
      offers: [{ title: "Oily Skin Routine Course", kind: "course", price: "$49" }] };
    const t = resultTexts(s, "http://x/c/abc?k=t");
    expect(t).toContain(`Path Card (send it to Jordan to vouch for you): http://x/c/abc?k=t\n${KIT_LINE}`);
    expect(KIT_LINE).toBe("Your Path Card shows what you sell and who it's for.");
    expect(resultTexts({ ...s, normalized: { ...s.normalized, offers: [] } }, "http://x/c/abc?k=t").join("\n")).not.toContain(KIT_LINE);
  });

  it("adds one line about thrown-out links when there are rejections, with a detail", () => {
    const s = base();
    s.paths = [{ id: "p1", kind: "direct", nodes: ["a", "maya"], edges: [], fit: 1, linkStrengths: [], score: 1, weakest: { index: 0, label: "" }, flags: [], why: "w" }];
    expect(resultTexts(s).join("\n")).not.toContain("I threw out");
    const r = { url: "https://e.x/1", from: "maya", to: "Jo Lin", quote: "q", reason: "name_missing" as const };
    s.rejected = [r, { ...r, detail: "the page spells the name 'Paul Nushka', not Nuschke; we don't guess" }];
    expect(resultTexts(s)).toContain("I threw out 2 links I couldn't prove, e.g. the page spells the name 'Paul Nushka', not Nuschke; we don't guess.");
    s.rejected = [{ ...r, detail: "that sentence isn't on the page" }];
    expect(resultTexts(s)).toContain("I threw out 1 link I couldn't prove, e.g. that sentence isn't on the page.");
  });

  it("sends the earn-a-link steps with no path", () => {
    const s = base();
    s.paths = [];
    s.fallback = { dId: "maya", steps: [{ action: "Comment on her post", where: "LinkedIn", url: "https://e.x/1", why: "" }] };
    expect(resultTexts(s)[0]).toContain("No warm path to Maya Lee yet. Ways to earn a link:\n1. Comment on her post (LinkedIn) https://e.x/1");
  });
});
