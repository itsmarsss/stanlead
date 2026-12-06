// The why prompt states each link the right way round (round three: "Ale … was a guest of Glen
// Schofield" when Ale hosted Glen), and the linter catches a why that turns one around.
import { describe, expect, it } from "vitest";
import { whyInverted, whyPronoun } from "../messages.lint";
import { orientLinks, WEAK_ENDINGS, weakEnding, weakestFor, whyPrompt, type WhyPath } from "./why";

// Live run b2: stored ale-gengis-penno -> glen-schofield guest_of for "Ale with Glen Schofield,
// creator of Dead Space." on Ale's own show page.
const b2: WhyPath = {
  pathId: "p_glen-schofield@x_ale-gengis-penno@the-party-is-full", kind: "direct",
  nodes: [
    { name: "You", role: "Solo game developer in Montreal", org: null },
    { name: "Glen Schofield", role: "creator of Dead Space", org: null },
    { name: "Ale \"Gengis\" Penno", role: "podcast host at The Party Is Full", org: "The Party Is Full" },
  ],
  edges: [{ between: ["Ale \"Gengis\" Penno", "Glen Schofield"], relation: "guest_of", verb: "was a guest of", quote: "Ale with Glen Schofield, creator of Dead Space." }],
  orgEvidence: null, sharedContext: null, weakest: "Glen → Ale: guest appearance (thepartyisfull.com)",
};

describe("why: link direction", () => {
  it("phrases the Glen/Ale link as Glen the guest of Ale, the host", () => {
    const [l] = orientLinks(b2);
    expect(l).toMatchObject({ from: "Glen Schofield", relation: "guest_of", to: "Ale \"Gengis\" Penno" });
    expect(l.says).toBe("Glen Schofield was a guest of Ale \"Gengis\" Penno");
    const p = whyPrompt.build([b2]);
    expect(p).toContain('"between":["Glen Schofield","Ale \\"Gengis\\" Penno"],"relation":"guest_of","verb":"was a guest of","says":"Glen Schofield was a guest of Ale \\"Gengis\\" Penno"');
    expect(p).not.toContain("Penno was a guest of Glen");
    expect(p).toContain('"between" is [from, to]');
  });

  it("keeps the stored direction when the roles don't settle it, and states a hosted + guest_of pair once", () => {
    const p: Pick<WhyPath, "nodes" | "edges"> = {
      nodes: [{ name: "Celine Gouvin", role: "Influencer marketing at TULA", org: "TULA" }, { name: "Frank Spadafora", role: "Co-founder", org: null }],
      edges: [
        { between: ["Celine Gouvin", "Frank Spadafora"], relation: "guest_of", quote: "q" },
        { between: ["Frank Spadafora", "Celine Gouvin"], relation: "hosted", quote: "q" },
      ],
    };
    expect(orientLinks(p).map(l => l.says)).toEqual(["Celine Gouvin was a guest of Frank Spadafora"]);
  });

  it("whyInverted flags a sentence that turns a link around, and passes the right one", () => {
    const links = orientLinks(b2);
    expect(whyInverted("You know Glen Schofield, and Ale \"Gengis\" Penno, podcast host at The Party Is Full, was a guest of Glen Schofield, so Glen can introduce you.", links)).not.toBeNull();
    expect(whyInverted("You know Glen Schofield, and Glen hosted Ale on a panel.", links)).not.toBeNull();
    expect(whyInverted("You know Glen Schofield, who was a guest on Ale Penno's The Party Is Full; the thinnest link is that single episode.", links)).toBeNull();
    expect(whyInverted("You know Glen Schofield, and Ale Penno hosted Glen on The Party Is Full.", links)).toBeNull();
  });

  it("round four: no pronoun nothing given uses; the linter names one for step 6", () => {
    expect(whyPrompt.build([b2])).toContain("Never write he, she, his, her, him or hers for anyone unless an evidence quote");
    expect(whyPronoun("You know Glen Schofield, and Ale hosted him on The Party Is Full.", b2)).toContain('"him"');
    expect(whyPronoun("You know Glen Schofield, and Ale hosted Glen on The Party Is Full.", b2)).toBeNull();
  });

  it("round five: the weakest-link clause is one of three phrasings, or none for one hop or a plain company path", () => {
    const p = whyPrompt.build([b2]);
    expect(p).toContain("Never write \"the thinnest link\"");
    expect(WEAK_ENDINGS).toContain(weakEnding(b2));
    expect(p).toContain(`"ending":${JSON.stringify(weakEnding(b2))}`);
    const ids = ["p_a_b", "p_c_d", "p_e_f", "p_g_h", "p_i_j", "p_k_l"].map(pathId => weakEnding({ ...b2, pathId }));
    expect(new Set(ids).size).toBeGreaterThan(1);
    expect(weakEnding({ ...b2, kind: "known", nodes: b2.nodes.slice(0, 2) })).toBeNull();
    expect(weakEnding({ ...b2, kind: "company" })).toBeNull();
    expect(weakEnding({ ...b2, kind: "company", weakOrg: true })).not.toBeNull();
    expect(whyPrompt.build([{ ...b2, kind: "known", nodes: b2.nodes.slice(0, 2) }])).toContain('"ending":"none"');
  });

  it("round five: 'a large organisation' only for an org whose name says it is large", () => {
    const co = (org: string, weakOrg?: true): WhyPath => ({
      ...b2, kind: "company", edges: [], orgEvidence: "q", ...(weakOrg ? { weakOrg } : {}),
      nodes: [b2.nodes[0], { name: "Maria M", role: "CMO", org }, { name: "Maggie Rummel", role: "Director", org }],
      weakest: `Maria and Maggie are both at ${org}, a large organisation`,
    });
    const big = (o: string) => /university/i.test(o);
    expect(weakestFor(co("cocokind", true), big)).toBe("Maria and Maggie are both at cocokind, maybe on different teams");
    expect(weakestFor(co("cocokind"), big)).toBe("Maria and Maggie are both at cocokind");
    expect(weakestFor(co("University of Toronto", true), big)).toBe("Maria and Maggie are both at University of Toronto, a large organisation");
    expect(whyPrompt.build([co("cocokind", true)])).not.toContain("cocokind, a large organisation");
    expect(whyPrompt.build([co("cocokind", true)])).not.toContain('"largeOrg":true');
    expect(whyPrompt.build([co("University of Toronto", true)])).toContain('"largeOrg":true');
  });
});

describe("why: a stale target (round six)", () => {
  it("passes stale to the model with the past-tense rule", () => {
    const p: WhyPath = {
      pathId: "p_arina_dina", kind: "company",
      nodes: [{ name: "You", role: null, org: null }, { name: "Arina Hemati", role: "Creative Director", org: "Province Apothecary" }, { name: "Dina Lipton", role: "Brand Manager", org: "Province Apothecary" }],
      edges: [], orgEvidence: "Arina Hemati - Creative Director at Province Apothecary", sharedContext: null,
      stale: { kind: "left_org", reason: "Held Brand Manager role at Province Apothecary until November 2025" },
    };
    const out = whyPrompt.build([p]);
    expect(out).toContain('A path with "stale" ends at someone whose own latest post says they may have moved on');
    expect(out).toContain('"stale":{"kind":"left_org","reason":"Held Brand Manager role at Province Apothecary until November 2025"}');
  });
});
