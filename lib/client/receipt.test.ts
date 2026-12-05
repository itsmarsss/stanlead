import { describe, expect, it } from "vitest";
import { receiptUrl } from "./receipt";

describe("receiptUrl", () => {
  it("builds a text fragment from the first 8 words", () => {
    expect(receiptUrl("https://a.example/p", "Panel: Building brand creator trust, with Maya Lee and Jordan Park"))
      .toBe("https://a.example/p#:~:text=Panel%3A%20Building%20brand%20creator%20trust%2C%20with%20Maya%20Lee");
  });
  it("escapes '-' as %2D, and ',' and '&'", () => {
    const u = receiptUrl("https://a.example/p", "brand-creator trust, Glow & Co");
    expect(u).toBe("https://a.example/p#:~:text=brand%2Dcreator%20trust%2C%20Glow%20%26%20Co");
    expect(u.split("#:~:text=")[1]).not.toContain("-");
  });
  it("replaces an existing # fragment", () => {
    expect(receiptUrl("https://a.example/p#section-2", "Maya Lee")).toBe("https://a.example/p#:~:text=Maya%20Lee");
  });
  it("collapses whitespace and drops trailing punctuation", () => {
    expect(receiptUrl("https://a.example/", "  Maya\n  Lee  hosted. ")).toBe("https://a.example/#:~:text=Maya%20Lee%20hosted");
  });
});
