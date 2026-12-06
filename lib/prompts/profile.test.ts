import { describe, expect, it } from "vitest";
import { build, schema } from "./profile";

const base = { name: "Kay Brooks", about: "beauty creator", goal: "brand deal", pages: [{ url: "https://kay.example", text: "Kay reviews skincare." }] };

describe("profile prompt", () => {
  it("without a Stan Store: no offers or audience asked, the JSON ends at topics", () => {
    const p = build(base);
    expect(p).not.toMatch(/STAN STORE|"offers"|"audience"/);
    expect(p).toContain('skincare reviews"]\n}\nUse only what the pages');
    expect(p).toContain("Kay reviews skincare.\n\nReturn JSON:");
  });

  it("with a Stan Store: lists the offers code read and asks for missed ones and the audience (D43)", () => {
    const p = build({ ...base, store: { offers: [{ title: "Oily Skin Routine Course", kind: "course", price: "$49" }, { title: "Free Guide", kind: "freebie" }] } });
    expect(p).toContain("OFFERS ALREADY READ FROM THEIR STAN STORE:\n- Oily Skin Routine Course (course, $49)\n- Free Guide (freebie)\n\nReturn JSON:");
    expect(p).toContain(`"offers": [up to 5 products or services on their store that are NOT listed above`);
    expect(p).toContain('"audience": "REQUIRED, always a string: one line');
    expect(p.indexOf('"audience"')).toBeLessThan(p.indexOf('"offers"'));   // order matters (D44)
    expect(build({ ...base, store: { offers: [] } })).toContain("OFFERS ALREADY READ FROM THEIR STAN STORE:\nnone\n");
  });

  it("an older reply without offers still parses; an unexpected kind doesn't fail the reply", () => {
    const reply = { aboutA: "", goal: { intent: "", domain: "", constraints: [] }, aliases: [], orgs: [], isCreator: true, styleSamples: [] };
    expect(schema.safeParse(reply).success).toBe(true);
    expect(schema.safeParse({ ...reply, offers: [{ title: "Course", kind: "ebook bundle", price: null }], audience: "moms" }).success).toBe(true);
  });
});
