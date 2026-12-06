import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { acceptEdge, findName, isTeamPage, norm, orgEvidenceOk, pageAuthorMatch, pageNamesOrg, urlHandle, verifyQuote } from "./verify";

const MAYA = { name: "Maya Lee", aliases: [] };
const JORDAN = { name: "Jordan Park", aliases: ["@jordanpark"] };
const PANEL = "Creator Week 2025. Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park. Tickets on sale now.";
const pad = (n: number) => " lorem ipsum dolor sit amet".repeat(Math.ceil(n / 27)).slice(0, n);

describe("verifyQuote", () => {
  it("accepts an exact quote", () => {
    expect(verifyQuote("Building brand-creator trust, with Maya Lee", PANEL)).toMatchObject({ ok: true, how: "exact" });
  });

  it("accepts curly quotes, a non-breaking space and en/em dashes against plain text", () => {
    const page = `She said "we only work with creators we trust" - and meant it. Maya Lee - Glow Recipe's lead.`;
    expect(verifyQuote("She said \u201cwe only work with creators we trust\u201d \u2014 and meant it.", page).ok).toBe(true);
    expect(verifyQuote("Maya\u00a0Lee \u2013 Glow Recipe\u2019s lead", page).ok).toBe(true);
    expect(verifyQuote("Maya Lee - Glow Recipe's lead", "Maya Lee \u2014 Glow Recipe\u2019s lead.").ok).toBe(true);
  });

  it("accepts a fuzzy match with one dropped word", () => {
    const page = "At the summit, Maya Lee of Glow Recipe hosted a fireside chat with creator Jordan Park about long-term brand deals.";
    const quote = "Maya Lee of Glow Recipe hosted a chat with creator Jordan Park about long-term brand deals";   // "fireside" dropped
    expect(verifyQuote(quote, page)).toMatchObject({ ok: true, how: "fuzzy" });
  });

  it("rejects a quote with one changed name", () => {
    expect(verifyQuote("with Maya Lee (Glow Recipe) and Jordan Smith", PANEL).ok).toBe(false);
    expect(verifyQuote("Building brand-creator trust, with Maya Lee (Glow Recipe) and Dev Rao", PANEL).ok).toBe(false);
    // In a long quote the 90% fuzzy rule tolerates one changed token; the name check still rejects it.
    const long = "Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Smith";
    expect(acceptEdge(long, MAYA, { name: "Jordan Smith", aliases: [] }, PANEL)).toEqual({ ok: false, reason: "name_missing" });
  });

  it("rejects quotes under 20 characters", () => {
    expect(verifyQuote("Maya Lee hosted", PANEL).ok).toBe(false);
    expect(acceptEdge("with Maya Lee", MAYA, JORDAN, PANEL)).toEqual({ ok: false, reason: "quote_too_short" });
  });
});

describe("acceptEdge", () => {
  it("accepts a real edge", () => {
    expect(acceptEdge("Panel: Building brand-creator trust, with Maya Lee (Glow Recipe) and Jordan Park", MAYA, JORDAN, PANEL).ok).toBe(true);
  });

  it("rejects self edges", () => {
    expect(acceptEdge("Panel: Building brand-creator trust, with Maya Lee", MAYA, { name: "maya  lee", aliases: [] }, PANEL))
      .toEqual({ ok: false, reason: "self_edge" });
  });

  it("name_missing when a person isn't on the page", () => {
    expect(acceptEdge("Panel: Building brand-creator trust, with Maya Lee", MAYA, { name: "Dev Rao", aliases: [] }, PANEL))
      .toEqual({ ok: false, reason: "name_missing" });
  });

  it("names_far_from_quote when a name is more than 600 characters away", () => {
    const page = "Dev Rao wrote this recap." + pad(800) + " Panel: Building brand-creator trust, with Maya Lee (Glow Recipe).";
    expect(acceptEdge("Panel: Building brand-creator trust, with Maya Lee", MAYA, { name: "Dev Rao", aliases: [] }, page))
      .toEqual({ ok: false, reason: "names_far_from_quote" });
  });

  it("finds a person by handle", () => {
    const page = "Episode 12: Maya Lee joins @jordanpark to talk brand-creator trust and campaign briefs.";
    expect(acceptEdge("Maya Lee joins @jordanpark to talk brand-creator trust", MAYA, { name: "Jordan P", aliases: ["@jordanpark"] }, page).ok).toBe(true);
    expect(findName("Jordan P", ["@jordanpark"], page)).toBeGreaterThan(0);
  });

  it("does not find a person by last name alone (D35)", () => {
    const page = "Lee, who runs creator partnerships at Glow Recipe, booked Park for the spring campaign launch.";
    expect(findName("Maya Lee", [], page)).toBe(-1);
    expect(acceptEdge("Lee, who runs creator partnerships at Glow Recipe, booked Park", MAYA, JORDAN, page))
      .toEqual({ ok: false, reason: "name_missing" });
  });

  it("does not find a person by first name alone", () => {
    expect(findName("Priya Raman", [], "the incredible work Priya and Julie Sweet are working on")).toBe(-1);
  });

  it("finds the initial form and the name without its middle name", () => {
    expect(findName("Maya Lee", [], "Panel chaired by M. Lee of Glow Recipe.")).toBe(16);
    expect(findName("Maya J. Lee", [], "Panel chaired by Maya Lee of Glow Recipe.")).toBe(16);
    expect(findName("Maya Lee", [], "Panel chaired by M Lee of Glow Recipe.")).toBe(-1);
  });

  it("rejects an edge whose quote names only the other person, with the user's surname nearby (live run, Dec 5)", () => {
    const page = "Lisa Chen hosts the show. Dave Ramsey joined us this week to talk about getting out of debt for good.";
    const marcus = { name: "Marcus Chen", aliases: [] };
    const dave = { name: "Dave Ramsey", aliases: [] };
    expect(acceptEdge("Dave Ramsey joined us this week to talk about getting out of debt", marcus, dave, page))
      .toEqual({ ok: false, reason: "name_missing" });
    // The same page naming the user in full near the quote still passes.
    expect(acceptEdge("Dave Ramsey joined us this week to talk about getting out of debt", marcus, dave,
      page.replace("Lisa Chen", "Marcus Chen")).ok).toBe(true);
  });

  it("escapes regex specials in names", () => {
    expect(findName("C.J. (CJ) O'Neil", [], "We met C.J. (CJ) O'Neil at the show.")).toBe(6);
  });
});

describe("orgEvidenceOk", () => {
  const TEAM = "Our team\nPriya Shah, Brand Marketing Lead, Glow Recipe\nSam Ortiz, Retail Lead, Glow Recipe";
  it("accepts a team-page line", () => {
    expect(orgEvidenceOk("Priya Shah, Brand Marketing Lead, Glow Recipe", { name: "Priya Shah", aliases: [] }, "Glow Recipe Inc.", TEAM)).toBe(true);
  });
  it("rejects when the org isn't near the quote", () => {
    const page = "Glow Recipe annual report." + pad(900) + " Priya Shah, Brand Marketing Lead at a beauty company, spoke first.";
    expect(orgEvidenceOk("Priya Shah, Brand Marketing Lead at a beauty company", { name: "Priya Shah", aliases: [] }, "Glow Recipe", page)).toBe(false);
  });
  it("rejects when the person or the quote is missing", () => {
    expect(orgEvidenceOk("Priya Shah, Brand Marketing Lead, Glow Recipe", { name: "Dev Rao", aliases: [] }, "Glow Recipe", TEAM)).toBe(false);
    expect(orgEvidenceOk("Priya Shah, Head of Everything, Glow Recipe", { name: "Priya Shah", aliases: [] }, "Glow Recipe", TEAM)).toBe(false);
  });
});

describe("purity", () => {
  it("imports nothing from the network, database or Next", () => {
    const src = readFileSync(new URL("./verify.ts", import.meta.url), "utf8");
    const imports = [...src.matchAll(/^import .* from "(.+)";$/gm)].map(m => m[1]);
    // handles.ts and linkedin.ts are pure string parsers (D42 reads URL handles and LinkedIn titles).
    expect(imports.every(i => ["./types", "./people", "./handles", "./linkedin"].includes(i))).toBe(true);
  });
});

it("norm folds accents, quotes, dashes and spaces", () => {
  expect(norm("  Zo\u00eb\u00a0O\u2019Brien \u2014 \u201cHi\u201d  ")).toBe(`zoe o'brien - "hi"`);
});

describe("pageNamesOrg (D30)", () => {
  it("needs every org word, as whole words, in the text or title", () => {
    expect(pageNamesOrg({ text: "Rachel Aaron leads creator partnerships at BYOMA." }, "BYOMA")).toBe(true);
    expect(pageNamesOrg({ text: "Maya Lee joined the brand in 2023.", title: "Our team | Glow Recipe" }, "Glow Recipe")).toBe(true);
    expect(pageNamesOrg({ text: "The Glow Talk podcast, episode 20." }, "Glow Recipe")).toBe(false);
    expect(pageNamesOrg({ text: "Rachel Aaron's new fantasy novel is out." }, "BYOMA")).toBe(false);
    expect(pageNamesOrg({ text: "byomaskincare fans" }, "BYOMA")).toBe(false);
  });
  it("ignores legal suffixes and accepts the org's own site", () => {
    expect(pageNamesOrg({ text: "Director at Living Proof." }, "Living Proof, Inc.")).toBe(true);
    expect(pageNamesOrg({ text: "About us", url: "https://www.byoma.com/pages/about" }, "BYOMA")).toBe(true);
    expect(pageNamesOrg({ text: "About us", url: "https://example.com/byoma-review" }, "BYOMA")).toBe(false);
  });
});

// D42, from the live run (Dec 6): Mike Arnone's own LinkedIn result. The snippet is the page
// text (rule 6: never fetched); his name is only in the title and the URL handle.
describe("D42: a first-person quote on the author's own page", () => {
  const MIKE = { name: "Mike Arnone", aliases: [], handles: [], urls: ["https://www.linkedin.com/in/marnone"] };
  const RUWAN = { name: "Ruwan Fernando", aliases: [] };
  const QUOTE = "It is an honour and pleasure welcome my good friend Ruwan Fernando on the podcast this week.";
  const SNIPPET = `Freaking Cool Indies podcast. ${QUOTE} We talk Sri Lanka's game scene and shipping on Steam.`;
  const own = { url: "https://www.linkedin.com/in/marnone", title: "Mike Arnone - Freaking Cool Indies | LinkedIn", text: SNIPPET };

  it("the Ruwan case is accepted on Mike's own profile, with the match recorded", () => {
    const author = pageAuthorMatch(own, MIKE);
    expect(author).toBe("handle");
    expect(acceptEdge(QUOTE, MIKE, RUWAN, SNIPPET)).toEqual({ ok: false, reason: "name_missing" });
    expect(acceptEdge(QUOTE, MIKE, RUWAN, SNIPPET, author)).toMatchObject({ ok: true, authorMatch: "handle" });
  });

  it("a profile title naming the owner in full is a byline match when the handle isn't known", () => {
    expect(pageAuthorMatch(own, { ...MIKE, urls: [] })).toBe("byline");
  });

  it("the same quote on a third-party page is rejected", () => {
    const third = { url: "https://gamesnews.example/ruwan-fernando-interview", title: "Ruwan Fernando on Sri Lanka's indie scene", text: SNIPPET };
    expect(pageAuthorMatch(third, MIKE)).toBeNull();
    expect(acceptEdge(QUOTE, MIKE, RUWAN, SNIPPET, pageAuthorMatch(third, MIKE)).ok).toBe(false);
    // Someone else's LinkedIn: the handle and the title are theirs.
    const other = { url: "https://www.linkedin.com/in/ruwanf", title: "Ruwan Fernando - Founder | LinkedIn", text: SNIPPET };
    expect(pageAuthorMatch(other, MIKE)).toBeNull();
  });

  it("a byline with a namesake surname, or a surname alone, is rejected", () => {
    const blog = (title: string) => ({ url: "https://blog.example/p/podcast-week", title, text: SNIPPET });
    expect(pageAuthorMatch(blog("Podcast week | by Sarah Arnone"), MIKE)).toBeNull();
    expect(pageAuthorMatch(blog("Podcast week | by Arnone"), MIKE)).toBeNull();
    expect(pageAuthorMatch(blog("Podcast week | by Mike Arnone Smith"), MIKE)).toBeNull();
    expect(pageAuthorMatch(blog("Podcast week | by Mike Arnone | Medium"), MIKE)).toBe("byline");
    expect(pageAuthorMatch({ ...blog("Podcast week"), text: `By Mike Arnone\n${SNIPPET}` }, MIKE)).toBe("byline");
  });

  it("never applies on team, about, people or listing pages, even with a byline", () => {
    for (const url of ["https://fci.example/team", "https://fci.example/about-us", "https://fci.example/people.html", "https://medium.com/tag/indie-games"]) {
      expect(pageAuthorMatch({ url, title: "Podcast | by Mike Arnone", text: SNIPPET }, MIKE)).toBeNull();
    }
    expect(isTeamPage({ url: "https://tillerdigital.com/company" })).toBe(true);
    expect(isTeamPage({ url: "https://x.example/blog/post", title: "Meet the team" })).toBe(true);
    expect(isTeamPage({ url: "https://x.example/blog/post", title: "Our team | Glow Recipe" })).toBe(true);
    expect(isTeamPage({ url: "https://www.linkedin.com/posts/emmawesel_x", title: "Emma Wesel on LinkedIn: Thank you to the team at Versed" })).toBe(false);
  });

  it("the other person must be named inside the quote itself, and the quote must be first person", () => {
    const author = pageAuthorMatch(own, MIKE);
    const text = `Ruwan Fernando is a game developer. ${"filler words here ".repeat(5)}It was a pleasure to welcome my good friend on the podcast this week.`;
    expect(acceptEdge("It was a pleasure to welcome my good friend on the podcast this week.", MIKE, RUWAN, text, author).ok).toBe(false);
    const third = "It was a pleasure to welcome Ruwan Fernando on the podcast this week.";
    expect(acceptEdge(third, MIKE, RUWAN, `Freaking Cool Indies. ${third}`, author)).toEqual({ ok: false, reason: "name_missing" });
  });

  it("a quoted speaker's \"I\" is someone else's voice", () => {
    const q = `"I loved working with Ruwan Fernando on our last game," says Jane Doe.`;
    expect(acceptEdge(q, MIKE, RUWAN, `Testimonials. ${q}`, "handle").ok).toBe(false);
  });

  it("the post-slug handle and Medium subdomains are read from the URL", () => {
    expect(urlHandle("https://www.linkedin.com/posts/emmawesel_thank-you-activity-123")).toBe("emmawesel");
    expect(urlHandle("https://anthonylwolf.medium.com/interview-nina-freeman-1")).toBe("anthonylwolf");
    expect(urlHandle("https://x.com/marnone/status/1")).toBe("marnone");
    expect(urlHandle("https://www.linkedin.com/company/fci")).toBeNull();
  });

  it("a LinkedIn slug in someone's urls counts only when it is spelled from their name", () => {
    // Ruwan was mentioned on linkedin.com/in/marnone; that must not make "marnone" his handle.
    const ruwan = { name: "Ruwan Fernando", aliases: [], handles: [], urls: ["https://www.linkedin.com/in/marnone"] };
    expect(pageAuthorMatch({ ...own, title: "" }, ruwan)).toBeNull();
  });

  it("a post result's title names its author", () => {
    const emma = { name: "Emma Wesel", aliases: [], handles: [], urls: [] };
    const page = { url: "https://www.linkedin.com/posts/emmawesel_podcast-activity-1", title: "Emma Wesel on LinkedIn: Thank you to Victoria Giardina", text: "Thank you to Victoria Giardina for having me on the show!" };
    const author = pageAuthorMatch(page, emma);
    expect(author).toBe("byline");
    expect(acceptEdge("Thank you to Victoria Giardina for having me on the show", emma, { name: "Victoria Giardina", aliases: [] }, page.text, author))
      .toMatchObject({ ok: true, authorMatch: "byline" });
  });

  it("without an author match the D35 rule is unchanged", () => {
    const page = "Marcus Chen hosts a weekly show. " + "lorem ipsum ".repeat(80) + "Dave Ramsey joined us this week to talk about getting out of debt.";
    const marcus = { name: "Marcus Chen", aliases: [] }, dave = { name: "Dave Ramsey", aliases: [] };
    expect(acceptEdge("Dave Ramsey joined us this week to talk about getting out of debt", marcus, dave, page)).toEqual({ ok: false, reason: "names_far_from_quote" });
    expect(acceptEdge("Dave Ramsey joined us this week to talk about getting out of debt", marcus, dave, page, null).ok).toBe(false);
  });
});
