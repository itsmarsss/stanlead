import { describe, expect, it } from "vitest";
import { isSearchPage, refusedLink, searchUrl, unwrapSearchLink } from "./agent-guard";

describe("refusedLink (D53)", () => {
  it("refuses links that act instead of read", () => {
    for (const [text, href] of [
      ["Follow", "https://example.com/rachel"],
      ["Connect with Rachel", "https://example.com/rachel"],
      ["Message", "https://example.com/x"],
      ["Like · 12", "https://example.com/p/1"],
      ["Buy now", "https://shop.example.com/p/1"],
      ["Submit", "https://example.com/form"],
      ["Sign in", "https://example.com/"],
      ["Her profile", "https://example.com/login?next=/rachel"],
      ["Continue", "https://accounts.example.com/signin/v2"],
      ["Pay", "https://example.com/checkout/cart"],
      ["Rachel Mills", "https://example.com/rachel/follow"],
      ["Share this", "https://twitter.com/intent/tweet?text=x"],
      ["OAuth", "https://example.com/auth/start"],
      ["Inbox", "https://example.com/messages/new"],
      ["Email her", "mailto:rachel@example.com"],
      ["Run it", "javascript:void(0)"],
    ]) expect(refusedLink(text, href), `${text} ${href}`).not.toBeNull();
  });

  it("lets ordinary reading links through", () => {
    for (const [text, href] of [
      ["Rachel Mills, Head of Casting", "https://rachelmills.com/about"],
      ["Posts by Rachel Mills", "https://example.com/author/rachel-mills"],
      ["Our team", "https://getsubmarine.com/team"],
      ["Episode 12: Building a casting team that scales with the channel", "https://podcast.example.com/ep-12"],
      ["Connecting creators and brands: a panel recap from CreatorCon 2026", "https://blog.example.com/panel"],
      ["Messaging", "https://example.com/blog/positioning"],
    ]) expect(refusedLink(text, href), `${text} ${href}`).toBeNull();
  });
});

describe("search links", () => {
  it("builds the read-only search page and unwraps its result redirects", () => {
    expect(searchUrl(' casting producers "MrBeast" ')).toBe("https://duckduckgo.com/html/?q=casting%20producers%20%22MrBeast%22");
    expect(isSearchPage(searchUrl("x"))).toBe(true);
    expect(isSearchPage("https://example.com/html/")).toBe(false);
    expect(unwrapSearchLink("https://duckduckgo.com/l/?uddg=https%3A%2F%2Frachelmills.com%2Fabout&rut=abc")).toBe("https://rachelmills.com/about");
    expect(unwrapSearchLink("https://rachelmills.com/")).toBe("https://rachelmills.com/");
  });
});
