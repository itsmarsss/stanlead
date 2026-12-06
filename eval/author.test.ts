// D42 on the eval side: the first-person fixture page through the real orbit checks, and the
// output check that re-derives every edge's author match from the cached page.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNet, resetNet, stubKeys } from "../lib/testing/fakeNet";
import type { Edge, RunSnapshot } from "../lib/types";
import { checkAuthorMatches, checkEdges } from "./checks";
import { FIXTURE_DIR, runFixture, type EdgeFixture } from "./orbitFixtures";

beforeEach(() => stubKeys());
afterEach(() => resetNet());

const FILE = "own-post-first-person.txt";
const TEXT = readFileSync(join(FIXTURE_DIR, "pages", FILE), "utf8");
const QUOTE = "It is an honour and pleasure to welcome my good friend Ruwan Fernando on the podcast this week";
const OWN = "https://www.linkedin.com/in/marnone";
const BLOG = "https://indiegamesweekly.example/ruwan-fernando";
const focal = { name: "Mike Arnone", headline: "Host, Freaking Cool Indies", org: "Freaking Cool Indies", handles: ["@marnone"] };
const fixture = (url: string): EdgeFixture => ({ file: FILE, url, synthetic: true, focal, truth: [{ name: "Ruwan Fernando", ring: "linked" }] });

describe("first-person fixture (D42)", () => {
  beforeEach(() => {
    fakeNet({ llm: () => ({ people: [{ name: "Ruwan Fernando", handle: null, role: null, org: null, ring: "linked", relation: "hosted", quote: QUOTE }] }) });
  });

  it("is accepted on the author's own page (handle match)", async () => {
    const r = await runFixture(fixture(OWN), TEXT);
    expect(r.accepted).toEqual([{ name: "Ruwan Fernando", ring: "linked" }]);
    expect(r.falseAccepts).toEqual([]);
  });

  it("is rejected on a third-party page with the same text", async () => {
    const r = await runFixture(fixture(BLOG), TEXT);
    expect(r.accepted).toEqual([]);
    expect(r.rejected).toBe(1);
  });
});

describe("checkAuthorMatches", () => {
  const snapWith = (edge: Partial<Edge>): RunSnapshot => ({
    people: {
      mike: { id: "mike", name: "Mike Arnone", aliases: [], handles: [], urls: [], org: "Freaking Cool Indies" },
      ruwan: { id: "ruwan", name: "Ruwan Fernando", aliases: [], handles: [], urls: [] },
    },
    edges: [{ id: "e1", from: "mike", to: "ruwan", relation: "hosted", evidenceUrl: BLOG, evidenceQuote: QUOTE, evidenceVia: "page",
      pageDate: "unknown", confidence: 0.8, foundVia: ["fixture"], authorMatch: "byline", ...edge }],
  }) as unknown as RunSnapshot;
  const text = () => TEXT;
  const byMike = () => "Welcome Ruwan Fernando | by Mike Arnone";

  it("passes an edge whose page still has its byline, and checkEdges accepts it through the match", () => {
    expect(checkAuthorMatches(snapWith({}), text, byMike)).toMatchObject({ checked: 1, failures: [] });
    expect(checkEdges(snapWith({}), text, byMike).failures).toEqual([]);
  });

  it("fails when the page isn't the author's (no byline, a namesake, a team page)", () => {
    for (const title of ["Welcome Ruwan Fernando", "Welcome Ruwan Fernando | by Sarah Arnone"]) {
      expect(checkAuthorMatches(snapWith({}), text, () => title).failures).toHaveLength(1);
      expect(checkEdges(snapWith({}), text, () => title).failures[0]).toContain("name_missing");
    }
    expect(checkAuthorMatches(snapWith({ evidenceUrl: "https://freakingcoolindies.example/team" }), text, byMike).failures).toHaveLength(1);
  });

  it("fails when the claimed kind of match differs", () => {
    expect(checkAuthorMatches(snapWith({ authorMatch: "handle" }), text, byMike).failures[0]).toContain("(handle → byline)");
  });
});
