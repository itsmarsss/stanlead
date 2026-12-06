import { describe, expect, it } from "vitest";
import { buildMutualsBody, buildSaveBody, matchSaved, mutualsBlocker, mutualsLine, parseTags, saveBlocker, type SaveForm } from "./payload";
import { sseParser, type ScoutEvent } from "./api";
import { scoutLine as line } from "./scout";

const form = (x: Partial<SaveForm> = {}): SaveForm => ({
  name: " Maya Lin ", headline: "", org: "", url: "https://www.instagram.com/mayamakes/",
  handles: ["@mayamakes"], mutuals: [], choice: "bit", note: "", tags: "", ...x,
});

describe("buildSaveBody", () => {
  it("sends only the fields the user kept", () => {
    expect(buildSaveBody("https://stan.store/me", form())).toEqual({
      owner: "https://stan.store/me",
      person: { name: "Maya Lin", url: "https://www.instagram.com/mayamakes/", handles: ["@mayamakes"] },
      closeness: 2,
    });
  });

  it("maps the three choices", () => {
    expect(buildSaveBody("o", form({ choice: "well" })).closeness).toBe(3);
    const meet = buildSaveBody("o", form({ choice: "meet" }));
    expect(meet.closeness).toBeNull();
    expect(meet.wantToMeet).toBe(true);
  });

  it("carries checked mutuals, note and tags", () => {
    const b = buildSaveBody("o", form({ mutuals: ["Cole Ashworth"], note: " met at CreatorCon ", tags: "brand, #podcast, Brand" }));
    expect(b.person.mutuals).toEqual(["Cole Ashworth"]);
    expect(b.note).toBe("met at CreatorCon");
    expect(b.tags).toEqual(["brand", "podcast"]);
  });

  it("blocks Save without an owner, a name or a choice", () => {
    expect(saveBlocker("", form())).toMatch(/Set up StanLead first/);
    expect(saveBlocker("o", form({ name: " " }))).toMatch(/name/);
    expect(saveBlocker("o", form({ choice: null }))).toMatch(/how you know/);
    expect(saveBlocker("o", form())).toBeNull();
  });

  it("dedupes and caps tags", () => {
    expect(parseTags(Array.from({ length: 15 }, (_, i) => `t${i}`).join(","))).toHaveLength(10);
  });
});

describe("sseParser", () => {
  it("splits events across chunk boundaries and parses JSON data", () => {
    const got: ScoutEvent[] = [];
    const feed = sseParser(e => got.push(e));
    feed('event: scout.page\ndata: {"url":"https://a.example"}\n\nevent: scout.nu');
    feed('dge\ndata: {"text":"Cole moved"}\n\n: ping\n\n');
    feed('data: {"type":"scout.done","pages":2}\n\n');
    expect(got).toEqual([
      { event: "scout.page", data: { url: "https://a.example" } },
      { event: "scout.nudge", data: { text: "Cole moved" } },
      { event: "scout.done", data: { type: "scout.done", pages: 2 } },
    ]);
  });
});

describe("Scout log lines", () => {
  it("labels each event kind", () => {
    expect(line({ event: "scout.page", data: { name: "Cole Ashworth", url: "https://cole.example" } })).toMatchObject({ kind: "Page", text: "Cole Ashworth · https://cole.example" });
    expect(line({ event: "scout.update", data: { name: "Cole", field: "org", from: "Shopify", to: "Lightspeed" } }).text).toBe("Cole · org: Shopify → Lightspeed");
    expect(line({ event: "scout.nudge", data: { text: "Cole moved to Lightspeed" } })).toMatchObject({ kind: "Nudge", text: "Cole moved to Lightspeed" });
    expect(line({ event: "scout.done", data: { pages: 4, nudges: 1 } }).text).toBe("4 pages, 1 nudges");
  });
});

describe("mutuals list save (D52)", () => {
  const lorinda = { personKey: "lorinda chaney", name: "Lorinda Chaney", url: "https://www.linkedin.com/in/lorinda-chaney/" };
  const cards = [{ name: "Paul Neuhart", headline: "Partnerships at Shopify", url: "https://www.linkedin.com/in/paul-neuhart/" }, { name: "Ana de la Cruz" }];

  it("saves the cards as mutuals of the saved person, keeping her closeness (none sent)", () => {
    expect(buildMutualsBody(" o ", lorinda, cards)).toEqual({
      owner: "o",
      person: { name: "Lorinda Chaney", url: "https://www.linkedin.com/in/lorinda-chaney/", mutuals: [
        { name: "Paul Neuhart", headline: "Partnerships at Shopify", url: "https://www.linkedin.com/in/paul-neuhart/" }, { name: "Ana de la Cruz" },
      ] },
    });
  });

  it("says what it will do, and what's missing", () => {
    expect(mutualsLine(10, "Lorinda Chaney")).toBe("Saving 10 mutuals of Lorinda Chaney · page through and save again for the rest");
    expect(mutualsBlocker("o", null, cards)).toBe("Pick whose connections these are.");
    expect(mutualsBlocker("o", lorinda, [])).toBe("Tick at least one person.");
    expect(mutualsBlocker("o", lorinda, cards)).toBeNull();
  });

  it("finds the saved person the page names, by full name only", () => {
    const people = [{ name: "Lorinda Chaney" }, { name: "Cole Ashworth" }];
    expect(matchSaved(people, "Lórinda  Chaney")).toEqual({ name: "Lorinda Chaney" });
    expect(matchSaved(people, "Chaney")).toBeUndefined();
    expect(matchSaved(people, undefined)).toBeUndefined();
  });
});
