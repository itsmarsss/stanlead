import { describe, expect, it } from "vitest";
import { cleanLink, guardSignIn, joinPhone, linksFromFields, loginHref, maskPhone, needsLinksStep, needsSignIn, parseMe, profileErrors, safeNext } from "./auth";

describe("parseMe", () => {
  it("reads /me and /profile bodies", () => {
    expect(parseMe({ signedIn: true, owner: "sms:+15550100123", phone: "+1 •••• 0123", masked: "+1 •••• 0123", links: ["https://github.com/you", 3] }))
      .toEqual({ signedIn: true, owner: "sms:+15550100123", phone: "+1 •••• 0123", masked: "+1 •••• 0123", links: ["https://github.com/you"] });
    expect(parseMe({ owner: "o", phone: "+15550100123", name: "  Ada  " })).toEqual({ signedIn: true, owner: "o", phone: "+15550100123", masked: "+1 •••• 0123", name: "Ada", links: [] });
    expect(parseMe({ owner: "o", phone: "+15550100123", name: " " })?.name).toBeUndefined();
    expect(parseMe({ error: "sign_in" })).toBeNull();
    expect(parseMe(null)).toBeNull();
  });
});

describe("sign-in helpers", () => {
  it("spots the sign_in 401 only", () => {
    expect(needsSignIn(401, { error: "sign_in" })).toBe(true);
    expect(needsSignIn(401, { error: "nope" })).toBe(false);
    expect(needsSignIn(403, { error: "sign_in" })).toBe(false);
    expect(needsSignIn(401, null)).toBe(false);
  });
  it("builds and checks the next path", () => {
    expect(loginHref("/people")).toBe("/login?next=/people");
    expect(safeNext("/people")).toBe("/people");
    expect(safeNext("//evil.example")).toBe("/chat");
    expect(safeNext("https://evil.example")).toBe("/chat");
    expect(safeNext(null)).toBe("/chat");
  });
  it("masks the phone", () => {
    expect(maskPhone("+15550100123")).toBe("+1 •••• 0123");
    expect(maskPhone("+445550100123")).toBe("+44 •••• 0123");
    expect(maskPhone("5550100123")).toBe("•••• 0123");
    expect(maskPhone("+1 •••• 0123")).toBe("+1 •••• 0123");
    expect(joinPhone("1", "(555) 010-0123")).toBe("+15550100123");
  });
  it("asks for links only on an empty profile", () => {
    const me = { signedIn: true as const, owner: "o", phone: "+15550100123", masked: "+1 •••• 0123", links: [] };
    expect(needsLinksStep(me)).toBe(true);
    expect(needsLinksStep({ ...me, name: "Ada" })).toBe(false);
    expect(needsLinksStep({ ...me, links: ["https://github.com/you"] })).toBe(false);
  });
});

describe("profileErrors", () => {
  it("reads the per-link errors", () => {
    expect(profileErrors({ errors: ["a: taken", 2] })).toEqual(["a: taken"]);
    expect(profileErrors({ ok: true })).toEqual([]);
    expect(profileErrors(null)).toEqual([]);
  });
});

describe("guardSignIn", () => {
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  it("redirects on sign_in and passes everything else through", async () => {
    let sent = 0;
    await expect(guardSignIn(res(401, { error: "sign_in" }), () => { sent++; })).rejects.toThrow(/Sign in/);
    expect(sent).toBe(1);
    const other = res(401, { error: "bad token" });
    expect(await guardSignIn(other, () => { sent++; })).toBe(other);
    expect((await guardSignIn(res(200, { ok: true }), () => { sent++; })).status).toBe(200);
    expect(sent).toBe(1);
  });
});

describe("links", () => {
  it("cleans typed links and bare handles", () => {
    expect(cleanLink("you", "github")).toBe("https://github.com/you");
    expect(cleanLink("@you", "github")).toBe("https://github.com/you");
    expect(cleanLink("you-1", "linkedin")).toBe("https://www.linkedin.com/in/you-1");
    expect(cleanLink("github.com/you")).toBe("https://github.com/you");
    expect(cleanLink("https://example.com/me")).toBe("https://example.com/me");
    expect(cleanLink("you")).toBeNull();
    expect(cleanLink("http://localhost")).toBeNull();
    expect(cleanLink("")).toBeNull();
  });
  it("turns the links step into URLs, skipping blanks and naming a bad field", () => {
    expect(linksFromFields({ github: "you", linkedin: "", website: "example.com" })).toEqual({ links: ["https://github.com/you", "https://example.com"] });
    expect(linksFromFields({ github: "", linkedin: "", website: "not a link" }).bad).toBe("website");
    expect(linksFromFields({ github: "", linkedin: "", website: "" })).toEqual({ links: [] });
  });
});
